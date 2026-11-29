import time
import statistics
import unittest
from pathlib import Path
from fastapi.testclient import TestClient

from backend.main import app

ROOT = Path(__file__).resolve().parents[1]
PDF_PATH = ROOT / "data" / "uploads" / "test_bill.pdf"


class PerformanceAndAccuracyTests(unittest.TestCase):
    def setUp(self):
        self.client = TestClient(app)

    def test_health_endpoint(self):
        resp = self.client.get("/api/health")
        self.assertEqual(resp.status_code, 200)
        data = resp.json()
        self.assertEqual(data["status"], "ready")
        self.assertIn("acceleration", data)
        self.assertIn("device_name", data)

    def test_fast_digital_pipeline_speed(self):
        """Verify typical end-to-end digital extraction stays under 2 seconds."""
        pdf_bytes = PDF_PATH.read_bytes()
        durations = []
        server_durations = []
        for _ in range(3):
            t0 = time.perf_counter()
            resp = self.client.post(
                "/api/ingest",
                files=[("files", ("test_bill.pdf", pdf_bytes, "application/pdf"))],
                data={"force_ocr": "false"}
            )
            durations.append(time.perf_counter() - t0)
            self.assertEqual(resp.status_code, 200)
            data = resp.json()
            self.assertEqual(data["status"], "completed")
            self.assertEqual(len(data["documents"]), 1)
            doc = data["documents"][0]
            self.assertEqual(doc["document"]["document"]["page_count"], 4)
            self.assertIn("timing", doc)
            server_durations.append(data["timing_ms"] / 1000)

        median_duration = statistics.median(durations)
        median_server_duration = statistics.median(server_durations)
        print(
            f"\n[BENCHMARK] Digital PDF Fast Path (4 pages, 3 uploads): "
            f"median {median_duration*1000:.1f}ms total "
            f"(server median: {median_server_duration*1000:.1f}ms)"
        )
        self.assertLess(median_duration, 2.0)


if __name__ == "__main__":
    unittest.main()
