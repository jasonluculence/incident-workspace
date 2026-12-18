import os, unittest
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
        self.client.post("/api/demo", json={})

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
        self.assertEqual(self.client.post("/api/demo", json={}).json()["added"], 0)
        self.assertEqual(self.client.post("/api/import", json=[{}]).status_code, 400)
