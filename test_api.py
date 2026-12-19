import json, os, unittest
from pathlib import Path
from tempfile import TemporaryDirectory
from unittest.mock import patch
from fastapi.testclient import TestClient
from server import app


class Api(unittest.TestCase):
    def setUp(self):
        tmp = TemporaryDirectory()
        self.addCleanup(tmp.cleanup)
        self.enterContext(patch.dict(os.environ, APP_DB=tmp.name + "/test.db"))
        self.client = TestClient(app)
        self.assertEqual(self.client.get("/api/events").json(), [])
        self.assertEqual(self.client.post("/api/demo", json={}).status_code, 404)
        self.rows = list(map(json.loads, Path("sample.jsonl").read_text().splitlines()))
        self.client.post("/api/import", json=self.rows)

    def test_stale(self):
        r = dict(event="E1", version=0, state="closed", analyst="A", note="Verified")
        self.assertEqual(self.client.post("/api/review", json=r).status_code, 200)
        self.assertEqual(self.client.post("/api/review", json=r).status_code, 409)
        self.assertIn(
            "Verified",
            self.client.post("/api/handoff", json={"ids": ["E1"]}).json()["text"],
        )

    def test_evidence(self):
        for ids in [["X"], ["E1", "E1"]]:
            self.assertEqual(
                self.client.post("/api/handoff", json={"ids": ids}).status_code, 400
            )

    def test_idempotent(self):
        self.assertEqual(self.client.post("/api/import", json=self.rows).json()["added"], 0)
        self.assertEqual(self.client.post("/api/import", json=[{}]).status_code, 400)
