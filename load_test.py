"""Profile bulk ingestion separately from file rendering."""

import json
import sqlite3
import time
import platform
from pathlib import Path
from tempfile import TemporaryDirectory
from incident import initialize, ingest, snapshot


def trial(n):
    template = json.loads(Path("sample.jsonl").read_text().splitlines()[0])
    with TemporaryDirectory() as folder:
        db = sqlite3.connect(folder + "/test.db")
        initialize(db)
        rows = [dict(template, id=str(i), actor=f"user-{i % 100}") for i in range(n)]
        start = time.perf_counter()
        inserted = ingest(db, rows)
        split = time.perf_counter()
        out = Path(folder) / "report.html"
        snapshot(db, out)
        end = time.perf_counter()
        db.close()
        return dict(
            events=inserted,
            import_s=split - start,
            export_s=end - split,
            bytes=out.stat().st_size,
        )


if __name__ == "__main__":
    print(
        json.dumps(
            {
                "python": platform.python_version(),
                "os": platform.system(),
                "trials": [trial(n) for n in (1000, 10000, 10000, 1000)],
            },
            indent=2,
        )
    )
