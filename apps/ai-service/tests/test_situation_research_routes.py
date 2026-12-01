import unittest
from unittest.mock import patch

from fastapi.testclient import TestClient

from app.core.config import settings
from app.main import app


class SituationResearchRouteTests(unittest.TestCase):
    def setUp(self):
        self.client = TestClient(app)
        self.original_secret = settings.AI_SERVICE_SECRET
        self.secret = "test-situation-research-secret"
        settings.AI_SERVICE_SECRET = self.secret
        self.path = "/api/v1/internal/research/situation"
        self.payload = {
            "situation": "A sufficiently detailed situation for preliminary legal research."
        }

    def tearDown(self):
        settings.AI_SERVICE_SECRET = self.original_secret

    def test_internal_route_rejects_missing_or_invalid_secret(self):
        missing = self.client.post(self.path, json=self.payload)
        invalid = self.client.post(
            self.path,
            json=self.payload,
            headers={"X-AI-Service-Secret": "wrong-secret"},
        )

        self.assertEqual(missing.status_code, 403)
        self.assertEqual(invalid.status_code, 403)

    def test_internal_route_validates_input_and_calls_situation_service(self):
        request_id = "00000000-0000-4000-8000-000000000015"
        invalid = self.client.post(
            self.path,
            json={"situation": "short"},
            headers={"X-AI-Service-Secret": self.secret},
        )
        self.assertEqual(invalid.status_code, 422)

        with patch(
            "app.api.routes.situation_research.default_situation_research_service"
        ) as service:
            service.analyze.return_value = {
                "requestId": request_id,
                "situationSummary": "Test response",
            }
            response = self.client.post(
                self.path,
                json=self.payload,
                headers={
                    "X-AI-Service-Secret": self.secret,
                    "X-Research-Request-Id": request_id,
                },
            )

        self.assertEqual(response.status_code, 200)
        self.assertEqual(response.json()["situationSummary"], "Test response")
        self.assertEqual(response.json()["requestId"], request_id)
        self.assertEqual(service.analyze.call_args.kwargs["request_id"], request_id)


if __name__ == "__main__":
    unittest.main()
