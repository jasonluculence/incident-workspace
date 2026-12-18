"""Build a portable, offline investigation snapshot from JSONL events."""

import argparse
import html
import json
import sqlite3
from datetime import datetime, timezone
from pathlib import Path


def initialize(db):
    db.executescript("""
      CREATE TABLE IF NOT EXISTS events(
        id TEXT PRIMARY KEY, ts TEXT, actor TEXT, asset TEXT, kind TEXT, level TEXT);
      CREATE INDEX IF NOT EXISTS timeline ON events(ts,id);
      CREATE INDEX IF NOT EXISTS actors ON events(actor,ts);
      CREATE TABLE IF NOT EXISTS history(
        seq INTEGER PRIMARY KEY, event TEXT, analyst TEXT, state TEXT, note TEXT);
      CREATE INDEX IF NOT EXISTS latest ON history(event,seq);
    """)


def ingest(db, rows):
    count = 0
    with db:
        for item in rows:
            fields = [item[k] for k in ("id", "ts", "actor", "asset", "kind", "level")]
            if not all(isinstance(x, str) and x.strip() for x in fields):
                raise ValueError("Expected nonempty strings")
            when = datetime.fromisoformat(fields[1])
            if when.tzinfo is None or fields[-1] not in ("high", "medium", "low"):
                raise ValueError("Require timezone and valid severity")
            fields[1] = when.astimezone(timezone.utc).isoformat(timespec="microseconds")
            cur = db.execute("INSERT OR IGNORE INTO events VALUES(?,?,?,?,?,?)", fields)
            if not cur.rowcount:
                old = db.execute(
                    "SELECT * FROM events WHERE id=?", (fields[0],)
                ).fetchone()
                if tuple(old) != tuple(fields):
                    raise ValueError(f"Conflicting event {fields[0]}")
            count += cur.rowcount
    return count


def triage(db, event, analyst, state, note):
    if (
        state not in ("open", "reviewing", "closed")
        or not analyst.strip()
        or not note.strip()
    ):
        raise ValueError("Invalid triage")
    with db:
        if not db.execute("SELECT 1 FROM events WHERE id=?", (event,)).fetchone():
            raise ValueError("Unknown event")
        db.execute(
            "INSERT INTO history(event,analyst,state,note) VALUES (?,?,?,?)",
            (event, analyst, state, note),
        )


def snapshot(db, destination):
    events = db.execute("""
      SELECT e.ts,e.id,e.actor,e.asset,e.kind,e.level,coalesce(h.state,'open')
      FROM events e LEFT JOIN history h ON h.seq=(
        SELECT max(seq) FROM history WHERE event=e.id)
      ORDER BY e.ts DESC,e.id DESC
    """)

    def rows(cursor):
        return "".join(
            "<tr>" + "".join(f"<td>{html.escape(str(x))}</td>" for x in row) + "</tr>"
            for row in cursor
        )

    template = Path(__file__).with_name("view.html").read_text(encoding="utf8")
    history = db.execute(
        "SELECT seq,event,analyst,state,note FROM history ORDER BY seq DESC"
    )
    first, rest = template.split("<!--events-->")
    middle, last = rest.split("<!--history-->")
    destination.write_text(
        first + rows(events) + middle + rows(history) + last, encoding="utf8"
    )


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--db", default="events.db")
    parser.add_argument("--import-file", type=Path)
    parser.add_argument("--review", nargs=4, metavar=("ID", "ANALYST", "STATE", "NOTE"))
    parser.add_argument("--out", type=Path, default=Path("timeline.html"))
    args = parser.parse_args()
    conn = sqlite3.connect(args.db)
    initialize(conn)
    if args.import_file:
        with args.import_file.open(encoding="utf8") as source:
            print(ingest(conn, map(json.loads, source)), "new events")
    if args.review:
        triage(conn, *args.review)
    with conn:
        conn.execute("BEGIN")
        snapshot(conn, args.out)
    conn.close()
