import unittest
from fastapi.testclient import TestClient
from app.main import app
from app.core.config import settings


class TestJudgmentRoutes(unittest.TestCase):
    def setUp(self):
        self.client = TestClient(app)
        self.orig_secret = settings.AI_SERVICE_SECRET
        self.secret = "test-judgment-secret-123"
        settings.AI_SERVICE_SECRET = self.secret
        self.headers = {"X-AI-Service-Secret": self.secret}

    def tearDown(self):
        settings.AI_SERVICE_SECRET = self.orig_secret

    def test_search_judgments_unauthorized(self):
        res = self.client.post(
            "/api/v1/internal/judgments/search",
            json={"query": "right to privacy"},
            headers={"X-AI-Service-Secret": "invalid-secret"},
        )
        self.assertEqual(res.status_code, 403)

    def test_search_judgments_success(self):
        res = self.client.post(
            "/api/v1/internal/judgments/search",
            json={"query": "right to privacy Article 21", "limit": 5},
            headers=self.headers,
        )
        self.assertEqual(res.status_code, 200)
        data = res.json()
        self.assertTrue(data["success"])
        self.assertIn("retrievalMode", data)
        self.assertGreater(data["count"], 0)
        # Check that Puttaswamy or M.P. Sharma is returned
        case_names = [r["caseName"] for r in data["results"]]
        self.assertTrue(any("Puttaswamy" in name or "Sharma" in name for name in case_names))

    def test_precedent_finder_unauthorized(self):
        res = self.client.post(
            "/api/v1/internal/judgments/precedent-finder",
            json={"legalIssue": "bail guidelines"},
            headers={"X-AI-Service-Secret": "invalid-secret"},
        )
        self.assertEqual(res.status_code, 403)

    def test_precedent_finder_success_bail(self):
        res = self.client.post(
            "/api/v1/internal/judgments/precedent-finder",
            json={
                "legalIssue": "bail guidelines arrest notice Section 41A CrPC",
                "maxResults": 3,
            },
            headers=self.headers,
        )
        self.assertEqual(res.status_code, 200)
        data = res.json()
        self.assertTrue(data["success"])
        self.assertGreater(data["totalPrecedentsFound"], 0)
        case_names = [p["caseName"] for p in data["precedents"]]
        self.assertTrue(any("Satender Kumar Antil" in name or "D.K. Basu" in name for name in case_names))

        # Verify precedent structure
        first_precedent = data["precedents"][0]
        self.assertIn("caseName", first_precedent)
        self.assertIn("court", first_precedent)
        self.assertIn("citation", first_precedent)
        self.assertIn("classification", first_precedent)
        self.assertIn("relevanceExplanation", first_precedent)
        self.assertIn("ratioDecidendi", first_precedent)


if __name__ == "__main__":
    unittest.main()
