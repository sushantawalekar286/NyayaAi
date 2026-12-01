import unittest
from fastapi.testclient import TestClient

from app.main import app
from app.core.config import settings


class TestInternalAuthHardening(unittest.TestCase):
    def setUp(self):
        self.client = TestClient(app)
        self.orig_secret = settings.AI_SERVICE_SECRET

    def tearDown(self):
        settings.AI_SERVICE_SECRET = self.orig_secret

    def test_valid_secret_accepted(self):
        settings.AI_SERVICE_SECRET = "test-configured-secret-123"
        res = self.client.get(
            "/api/v1/internal/legal/status",
            headers={"X-AI-Service-Secret": "test-configured-secret-123"},
        )
        self.assertEqual(res.status_code, 200)

    def test_missing_header_rejected(self):
        settings.AI_SERVICE_SECRET = "test-configured-secret-123"
        res = self.client.get("/api/v1/internal/legal/status")
        self.assertEqual(res.status_code, 403)

    def test_invalid_secret_rejected(self):
        settings.AI_SERVICE_SECRET = "test-configured-secret-123"
        res = self.client.get(
            "/api/v1/internal/legal/status",
            headers={"X-AI-Service-Secret": "wrong-secret"},
        )
        self.assertEqual(res.status_code, 403)

    def test_hardcoded_fallback_secret_rejected(self):
        settings.AI_SERVICE_SECRET = "test-configured-secret-123"
        cases = [
            (
                "/api/v1/internal/documents/chat/generate",
                {
                    "ownerUserId": "u1",
                    "sessionId": "s1",
                    "question": "Summarize clause 1",
                    "selectedDocumentIds": ["d1"],
                },
            ),
            (
                "/api/v1/internal/documents/compare",
                {
                    "userId": "u1",
                    "comparisonType": "CONTRACT",
                    "documents": [
                        {"documentId": "d1", "fileName": "a.pdf", "extractedText": "text a"},
                        {"documentId": "d2", "fileName": "b.pdf", "extractedText": "text b"},
                    ],
                },
            ),
            (
                "/api/v1/internal/cases/intelligence/generate",
                {
                    "caseId": "c1",
                    "ownerId": "u1",
                    "title": "Test Case",
                    "documents": [],
                },
            ),
            (
                "/api/v1/internal/documents/contract-analysis",
                {
                    "documentId": "d1",
                    "userId": "u1",
                    "fileName": "contract.pdf",
                    "extractedText": "Agreement text",
                },
            ),
        ]
        for endpoint, payload in cases:
            res = self.client.post(
                endpoint,
                json=payload,
                headers={"X-AI-Service-Secret": "nyaya-ai-local-dev-secret"},
            )
            self.assertEqual(res.status_code, 403, f"Expected 403 for {endpoint}: {res.text}")

    def test_missing_server_secret_fails_closed(self):
        settings.AI_SERVICE_SECRET = ""
        res = self.client.get(
            "/api/v1/internal/legal/status",
            headers={"X-AI-Service-Secret": "nyaya-ai-local-dev-secret"},
        )
        self.assertEqual(res.status_code, 503)

        res_no_hdr = self.client.get("/api/v1/internal/legal/status")
        self.assertEqual(res_no_hdr.status_code, 503)


if __name__ == "__main__":
    unittest.main()
