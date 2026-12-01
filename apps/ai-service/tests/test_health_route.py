import unittest
from unittest.mock import patch

from fastapi.testclient import TestClient

from app.main import app


class TestAIHealthRoute(unittest.TestCase):
    def setUp(self):
        self.client = TestClient(app)

    @patch("app.api.routes.health.default_qdrant_service.check_health")
    @patch("app.api.routes.health.settings.NVIDIA_API_KEY", "")
    def test_health_reports_degraded_when_dependencies_are_unavailable(self, check_health):
        check_health.return_value = {
            "qdrantReachable": False,
            "status": "service_unavailable",
            "embeddingProviderStatus": "unavailable_missing_credentials",
            "semanticSearchStatus": "service_unavailable",
            "collections": {},
        }

        response = self.client.get("/api/v1/health")

        self.assertEqual(response.status_code, 200)
        body = response.json()
        self.assertEqual(body["status"], "degraded")
        self.assertFalse(body["dependencies"]["nvidia"]["configured"])
        self.assertFalse(body["dependencies"]["qdrant"]["reachable"])
        self.assertEqual(
            body["dependencies"]["nvidia"]["generationStatus"],
            "unavailable_missing_credentials",
        )

    @patch("app.api.routes.health.default_qdrant_service.check_health")
    @patch("app.api.routes.health.settings.NVIDIA_API_KEY", "nvapi-configured-key-value-12345")
    def test_health_does_not_equate_configured_dependencies_with_verified_operations(self, check_health):
        check_health.return_value = {
            "qdrantReachable": True,
            "status": "ready_for_semantic_search",
            "embeddingProviderStatus": "configured_not_probed",
            "semanticSearchStatus": "not_verified_provider_probe_required",
            "collections": {},
        }

        response = self.client.get("/api/v1/health")

        self.assertEqual(response.status_code, 200)
        body = response.json()
        self.assertEqual(body["status"], "degraded")
        self.assertTrue(body["dependencies"]["nvidia"]["configured"])
        self.assertTrue(body["dependencies"]["qdrant"]["reachable"])
        self.assertEqual(
            body["dependencies"]["nvidia"]["generationStatus"],
            "configured_not_probed",
        )
        self.assertEqual(
            body["dependencies"]["qdrant"]["semanticSearchStatus"],
            "not_verified_provider_probe_required",
        )


if __name__ == "__main__":
    unittest.main()
