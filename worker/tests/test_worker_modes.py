"""Worker mode tests: kind-filtered claiming and the single-run diagnostic pass.

Run from the repository root:

    python -m unittest discover -s worker/tests -v

The tests never touch the network: the API client is replaced with a recorder that answers
claims from a fixed queue, exactly as the backend's kind filter would.
"""

from __future__ import annotations

import os
import sys
import tempfile
import types
import unittest
from pathlib import Path

WORKER_DIR = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(WORKER_DIR))

try:
    import requests  # noqa: F401
except ModuleNotFoundError:  # the worker only needs requests at call time
    stub = types.ModuleType("requests")
    stub.Session = lambda: types.SimpleNamespace(post=None, get=None)
    stub.get = lambda *args, **kwargs: None
    stub.post = lambda *args, **kwargs: None
    sys.modules["requests"] = stub

import samara_worker as worker  # noqa: E402


class FakeApi:
    """Records every request and answers claims from a fixed queue."""

    def __init__(self, jobs=None):
        self.base = "https://example.test"
        self.worker_id = "samara-win-01"
        self.jobs = list(jobs or [])
        self.calls = []

    def post(self, payload, timeout=60):
        self.calls.append(dict(payload))
        action = payload.get("action")
        if action == "claim":
            wanted = payload.get("job_kind")
            for index, job in enumerate(self.jobs):
                if job.get("kind") == wanted:
                    return {"job": self.jobs.pop(index)}
            return {"job": None, "reason": "queue_empty"}
        if action == "heartbeat":
            return {"config": None, "queue_depth": len(self.jobs)}
        if action == "media_url":
            # A diagnostic has no project media rows, so the backend answers with an empty list.
            return {"media": []}
        return {}

    def upload(self, path, job_id, content_type="video/mp4"):
        return "mp/private/test.json"

    def claim_calls(self):
        return [call for call in self.calls if call.get("action") == "claim"]

    def actions(self):
        return [call.get("action") for call in self.calls]


class WorkerTestCase(unittest.TestCase):
    def setUp(self):
        os.environ.setdefault("SAMARA_WORKER_TOKEN", "test-token")
        self.tmp = tempfile.TemporaryDirectory()
        self.addCleanup(self.tmp.cleanup)

    def make_worker(self, jobs=None, **overrides):
        config = {
            "worker_id": "samara-win-01",
            "base_url": "https://example.test",
            "work_dir": str(Path(self.tmp.name) / "work"),
            "log_dir": str(Path(self.tmp.name) / "logs"),
            "ffprobe": "ffprobe",
            "model": {},
            "engine": {},
            "versions": {},
        }
        config.update(overrides)
        instance = worker.Worker(config)
        instance.api = FakeApi(jobs)
        return instance


class ClaimKindTests(WorkerTestCase):
    def test_default_claim_kinds_is_diagnostic_only(self):
        self.assertEqual(self.make_worker().allowed_kinds(), ["diagnostic"])

    def test_unknown_configured_kind_is_rejected(self):
        instance = self.make_worker(claim_kinds=["diagnostic", "cloud_magic"])
        with self.assertRaises(SystemExit):
            instance.allowed_kinds()

    def test_every_claim_request_carries_the_kind(self):
        instance = self.make_worker()
        self.assertIsNone(instance.claim_next())
        calls = instance.api.claim_calls()
        self.assertEqual([call["job_kind"] for call in calls], ["diagnostic"])
        for call in calls:
            self.assertIn("job_kind", call)

    def test_ai_edit_and_final_render_are_never_claimed(self):
        jobs = [
            {"id": "ai", "kind": "ai_edit"},
            {"id": "render", "kind": "final_render"},
        ]
        instance = self.make_worker(jobs)
        self.assertIsNone(instance.claim_next())
        self.assertEqual([call["job_kind"] for call in instance.api.claim_calls()], ["diagnostic"])
        self.assertEqual(sorted(job["kind"] for job in instance.api.jobs), ["ai_edit", "final_render"])

    def test_diagnostic_job_is_claimed(self):
        instance = self.make_worker([{"id": "diag", "kind": "diagnostic"}])
        self.assertEqual(instance.claim_next()["id"], "diag")

    def test_a_claim_that_returns_another_kind_is_refused(self):
        class LyingApi(FakeApi):
            def post(self, payload, timeout=60):
                self.calls.append(dict(payload))
                if payload.get("action") == "claim":
                    return {"job": {"id": "ai", "kind": "ai_edit"}}
                return super().post(payload, timeout)

        instance = self.make_worker()
        instance.api = LyingApi()
        with self.assertRaises(RuntimeError) as caught:
            instance.claim_next()
        self.assertIn("claim_kind_mismatch", str(caught.exception))

    def test_explicitly_enabled_kinds_are_claimed_in_order(self):
        instance = self.make_worker(claim_kinds=["diagnostic", "final_render"], jobs=[{"id": "r", "kind": "final_render"}])
        self.assertEqual(instance.allowed_kinds(), ["diagnostic", "final_render"])
        self.assertEqual(instance.claim_next()["id"], "r")
        self.assertEqual([call["job_kind"] for call in instance.api.claim_calls()], ["diagnostic", "final_render"])


class SingleRunTests(WorkerTestCase):
    def test_once_with_a_diagnostic_job_processes_exactly_one(self):
        instance = self.make_worker([{"id": "diag", "kind": "diagnostic"}])
        processed = []
        instance.run_job = lambda job: processed.append(job["id"])
        self.assertEqual(instance.run_once(), 0)
        self.assertEqual(processed, ["diag"])
        self.assertEqual(len(instance.api.claim_calls()), 1)
        self.assertEqual(instance.api.actions().count("heartbeat"), 2)

    def test_once_with_an_empty_queue_exits_normally(self):
        instance = self.make_worker()
        processed = []
        instance.run_job = lambda job: processed.append(job["id"])
        self.assertEqual(instance.run_once(), 0)
        self.assertEqual(processed, [])
        self.assertEqual([call["job_kind"] for call in instance.api.claim_calls()], ["diagnostic"])

    def test_once_does_not_take_production_work(self):
        instance = self.make_worker([{"id": "ai", "kind": "ai_edit"}])
        processed = []
        instance.run_job = lambda job: processed.append(job["id"])
        self.assertEqual(instance.run_once(), 0)
        self.assertEqual(processed, [])

    def test_once_reports_a_failed_job_with_a_non_zero_exit(self):
        instance = self.make_worker([{"id": "diag", "kind": "diagnostic"}])

        def failing(_job):
            instance.last_job_failed = True

        instance.run_job = failing
        self.assertEqual(instance.run_once(), 1)

    def test_once_stops_when_the_claim_itself_fails(self):
        instance = self.make_worker()

        def explode(_payload, timeout=60):
            raise RuntimeError("network down")

        instance.api.post = explode
        self.assertEqual(instance.run_once(), 1)


class DiagnosticDownloadTests(WorkerTestCase):
    def setUp(self):
        super().setUp()
        self.requested = []
        self._original_requests = worker.requests
        self._original_ffprobe = worker.ffprobe
        worker.requests = types.SimpleNamespace(get=self._get, Session=lambda: types.SimpleNamespace())
        worker.ffprobe = lambda ffprobe_path, path: {}
        self.addCleanup(self._restore)

    def _restore(self):
        worker.requests = self._original_requests
        worker.ffprobe = self._original_ffprobe

    def _get(self, url, stream=True, timeout=0):
        self.requested.append(url)

        class Response:
            def __enter__(self):
                return self

            def __exit__(self, *args):
                return False

            def raise_for_status(self):
                return None

            def iter_content(self, chunk_size=1024):
                yield b"RIFFdata"

        return Response()

    def _job(self, **media):
        return {
            "id": "diag",
            "kind": "diagnostic",
            "payload": {"media": [{"id": "m1", "name": "clip.wav", "kind": "audio", **media}]},
        }

    def test_diagnostic_download_uses_the_payload_url_and_never_refreshes(self):
        instance = self.make_worker()
        work = Path(self.tmp.name) / "diag"
        work.mkdir(parents=True, exist_ok=True)
        sources = instance.download(self._job(url="https://signed.test/clip.wav"), work, allow_refresh=False)
        self.assertEqual(len(sources), 1)
        self.assertEqual(sources[0]["id"], "m1")
        self.assertNotIn("media_url", instance.api.actions())
        self.assertEqual(self.requested, ["https://signed.test/clip.wav"])

    def test_diagnostic_download_without_a_url_fails_instead_of_refreshing(self):
        instance = self.make_worker()
        work = Path(self.tmp.name) / "diag-empty"
        work.mkdir(parents=True, exist_ok=True)
        with self.assertRaises(RuntimeError) as caught:
            instance.download(self._job(), work, allow_refresh=False)
        self.assertIn("media_url_missing", str(caught.exception))
        self.assertNotIn("media_url", instance.api.actions())

    def test_an_empty_media_url_answer_is_not_a_successful_refresh(self):
        instance = self.make_worker()
        work = Path(self.tmp.name) / "diag-refresh"
        work.mkdir(parents=True, exist_ok=True)
        with self.assertRaises(RuntimeError) as caught:
            instance.download(self._job(), work)
        self.assertIn("media_url_missing", str(caught.exception))
        self.assertIn("media_url", instance.api.actions())


class CommandLineTests(unittest.TestCase):
    def test_once_flag(self):
        args = worker.parse_args(["--once"])
        self.assertTrue(args.once)
        self.assertIsNone(args.config)

    def test_config_path_argument_is_preserved(self):
        args = worker.parse_args(["--once", "C:/SamaraStudio/worker/config.json"])
        self.assertTrue(args.once)
        self.assertTrue(str(worker.config_path(args)).endswith("config.json"))

    def test_default_invocation_is_the_continuous_loop(self):
        self.assertFalse(worker.parse_args([]).once)

    def test_safe_default_claim_kinds(self):
        self.assertEqual(worker.DEFAULT_CLAIM_KINDS, ("diagnostic",))
        self.assertIn("ai_edit", worker.JOB_KINDS)
        self.assertIn("final_render", worker.JOB_KINDS)


if __name__ == "__main__":
    unittest.main()