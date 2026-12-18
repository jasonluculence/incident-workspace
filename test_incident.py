import json
import sqlite3
import unittest
from pathlib import Path
from tempfile import TemporaryDirectory
from incident import ingest, initialize, snapshot, triage


class Timeline(unittest.TestCase):
    def setUp(self):
        self.db = sqlite3.connect(":memory:")
        self.addCleanup(self.db.close)
        initialize(self.db)
        self.data = list(map(json.loads, Path("sample.jsonl").read_text().splitlines()))

    def test_replay(self):
        self.assertEqual(ingest(self.db, self.data), 5)
        self.assertEqual(ingest(self.db, self.data), 0)

    def test_rollback(self):
        with self.assertRaises(ValueError):
            ingest(self.db, self.data + [dict(self.data[0], actor="other")])
        self.assertEqual(
            self.db.execute("SELECT count(*) FROM events").fetchone()[0], 0
        )

    def test_timezone(self):
        ingest(self.db, self.data)
        self.assertEqual(
            ingest(self.db, [dict(self.data[0], ts="2026-06-01T07:00:00-05:00")]), 0
        )
        with self.assertRaises(ValueError):
            ingest(self.db, [dict(self.data[0], ts="2026-06-01T07:00:00")])

    def test_unknown(self):
        with self.assertRaises(ValueError):
            triage(self.db, "missing", "A", "closed", "reviewed")

    def test_render(self):
        ingest(self.db, self.data)
        triage(self.db, "E0", "A", "reviewing", "<script>alert(1)</script>")
        triage(self.db, "E0", "B", "closed", "OK")
        with TemporaryDirectory() as tmp:
            path = Path(tmp) / "out.html"
            snapshot(self.db, path)
            doc = path.read_text(encoding="utf8")
            self.assertIn("&lt;script&gt;", doc)
            self.assertNotIn("<script>alert", doc)
            self.assertIn("<td>closed</td>", doc.split("<h2>")[0])
            self.assertLess(doc.index("E4</td>"), doc.index("E0</td>"))
