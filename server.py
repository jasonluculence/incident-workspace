"""Per-case event review, optimistic concurrency and evidence-bound handoffs."""

from contextlib import contextmanager
import json, os, sqlite3
from pathlib import Path
from typing import Literal
from fastapi import HTTPException
from pydantic import BaseModel, Field
from base import app, ROOT
from incident import ingest, initialize, triage


@contextmanager
def connect():
    path = Path(os.getenv("APP_DB", "local/relay.db"))
    path.parent.mkdir(parents=True, exist_ok=True)
    db = sqlite3.connect(path, timeout=10)
    try:
        initialize(db)
        db.execute("BEGIN IMMEDIATE")
        with db:
            yield db
    finally:
        db.close()


class Review(BaseModel):
    event: str
    version: int
    analyst: str = Field(max_length=64)
    state: Literal["reviewing", "closed", "open"]
    note: str = Field(max_length=2000)


class Handoff(BaseModel):
    ids: list[str] = Field(min_length=1, max_length=100)


def revision(db, event):
    return db.execute(
        "SELECT coalesce(max(seq),0) FROM history WHERE event=?", (event,)
    ).fetchone()[0]


@app.post("/api/review")
def review(r: Review):
    with connect() as db:
        if revision(db, r.event) != r.version:
            raise HTTPException(
                409, "A newer decision exists. Reload before submitting."
            )
        triage(db, r.event, r.analyst, r.state, r.note)
    return {"saved": True}


@app.post("/api/import")
def upload(rows: list[dict]):
    if not rows:
        raise ValueError("Empty batch")
    try:
        with connect() as db:
            return {"added": ingest(db, rows)}
    except (KeyError, OverflowError) as e:
        raise ValueError("Missing or invalid field: " + str(e)) from e


@app.post("/api/demo")
def demo():
    return upload(
        list(map(json.loads, (ROOT / "sample.jsonl").read_text().splitlines()))
    )


@app.get("/api/events")
def events():
    with connect() as db:
        db.row_factory = sqlite3.Row
        return [
            dict(row)
            for row in db.execute("""
          SELECT e.*,coalesce(h.state,'open') AS state,coalesce(h.seq,0) AS version
          FROM events e LEFT JOIN history h ON h.seq=(SELECT max(seq) FROM history WHERE event=e.id)
          ORDER BY e.ts DESC,e.id DESC""")
        ]


@app.get("/api/history")
def history(event: str):
    with connect() as db:
        db.row_factory = sqlite3.Row
        return [
            dict(r)
            for r in db.execute(
                "SELECT * FROM history WHERE event=? ORDER BY seq DESC", (event,)
            )
        ]


@app.post("/api/handoff")
def handoff(data: Handoff):
    ids = set(data.ids)
    if len(ids) != len(data.ids):
        raise ValueError("Repeated evidence")
    lines = ["Incident handoff | Evidence in UTC", ""]
    with connect() as db:
        for key in data.ids:
            row = db.execute(
                "SELECT ts,actor,asset,kind,level FROM events WHERE id=?", (key,)
            ).fetchone()
            if row is None:
                raise ValueError("Unknown evidence ID")
            latest = db.execute(
                "SELECT state,analyst,note FROM history WHERE event=? ORDER BY seq DESC LIMIT 1",
                (key,),
            ).fetchone()
            lines.append(f"[{key}] " + " | ".join(row))
            lines.append(
                "Review: " + (" | ".join(latest) if latest else "open (unreviewed)")
            )
            lines.append("")
    return {"text": "\n".join(lines)}
