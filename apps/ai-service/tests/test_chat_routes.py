import unittest
from fastapi.testclient import TestClient
from app.main import app
from app.core.config import settings


class TestChatRoutes(unittest.TestCase):
    def setUp(self):
        self.client = TestClient(app)
        self.orig_secret = settings.AI_SERVICE_SECRET
        self.secret = "test-ai-secret-xyz"
        settings.AI_SERVICE_SECRET = self.secret

    def tearDown(self):
        settings.AI_SERVICE_SECRET = self.orig_secret

    def test_internal_chat_generate_unauthorized(self):
        res = self.client.post(
            "/api/v1/internal/chat/generate",
            json={
                "userId": "user_123",
                "userMessage": "What is Section 103 BNS?",
            },
            headers={"X-AI-Service-Secret": "wrong-secret"},
        )
        self.assertEqual(res.status_code, 403)

    def test_internal_chat_generate_success(self):
        res = self.client.post(
            "/api/v1/internal/chat/generate",
            json={
                "userId": "user_123",
                "userMessage": "What is Section 103 BNS?",
            },
            headers={"X-AI-Service-Secret": self.secret},
        )
        self.assertEqual(res.status_code, 200)
        data = res.json()
        self.assertIn("content", data)
        self.assertIn("keyPoints", data)
        self.assertIn("relevantSections", data)
        self.assertIn("sourcesUsed", data)

    def test_internal_legal_search(self):
        res = self.client.post(
            "/api/v1/internal/legal/search",
            json={
                "query": "punishment for murder",
                "actShortCode": "BNS",
                "sectionNumber": "103",
                "limit": 3,
            },
            headers={"X-AI-Service-Secret": self.secret},
        )
        self.assertEqual(res.status_code, 200)
        body = res.json()
        self.assertTrue(body["success"])
        self.assertTrue(len(body["data"]["results"]) > 0)
        self.assertEqual(body["data"]["results"][0]["section_number"], "103")

    def test_internal_qdrant_health(self):
        res = self.client.get(
            "/api/v1/internal/qdrant/health",
            headers={"X-AI-Service-Secret": self.secret},
        )
        self.assertEqual(res.status_code, 200)
        body = res.json()
        self.assertTrue(body["success"])
        self.assertIn("collections", body["data"])


if __name__ == "__main__":
    unittest.main()
