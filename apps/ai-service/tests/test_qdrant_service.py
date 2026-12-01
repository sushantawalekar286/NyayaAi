import unittest
from unittest.mock import MagicMock, patch
from app.services.qdrant_service import (
    QdrantService,
    COLLECTION_CONFIGS,
    APPROVED_VECTOR_DIMENSION,
    APPROVED_DISTANCE_METRIC,
    APPROVED_EMBEDDING_MODEL,
)


class TestQdrantService(unittest.TestCase):
    def setUp(self):
        self.service = QdrantService(mock_mode=True)

    def test_approved_collection_specifications(self):
        expected_collections = {
            "legal_statute_chunks",
            "legal_judgment_chunks",
            "case_document_chunks",
        }
        self.assertEqual(set(COLLECTION_CONFIGS.keys()), expected_collections)

        for col_name, cfg in COLLECTION_CONFIGS.items():
            self.assertEqual(cfg["dimensions"], APPROVED_VECTOR_DIMENSION)
            self.assertEqual(cfg["dimensions"], 2048)
            self.assertEqual(cfg["distance"], APPROVED_DISTANCE_METRIC)
            self.assertEqual(cfg["distance"], "Cosine")
            self.assertEqual(cfg["model"], APPROVED_EMBEDDING_MODEL)
            self.assertEqual(cfg["model"], "nvidia/nemotron-3.5-embed-1b")

    def test_unauthorized_collection_rejection(self):
        with self.assertRaises(ValueError):
            self.service.upsert_points("unauthorized_collection", [])

        with self.assertRaises(ValueError):
            self.service.search("unauthorized_collection", [0.1] * 2048)

    def test_mock_initialization_and_health_check(self):
        init_res = self.service.initialize_collections()
        self.assertEqual(init_res["status"], "success")

        health = self.service.check_health()
        self.assertTrue(health["qdrantReachable"])
        self.assertEqual(health["vectorDimensions"], 2048)
        self.assertIn("legal_statute_chunks", health["collections"])
        self.assertIn("legal_judgment_chunks", health["collections"])
        self.assertIn("case_document_chunks", health["collections"])
        self.assertEqual(health["semanticSearchStatus"], "not_available_mock_vectors")

    def test_destructive_collection_recreation_is_disabled(self):
        with self.assertRaisesRegex(ValueError, "reviewed migration plan"):
            self.service.initialize_collections(force=True)

    @patch("app.services.qdrant_service.socket.create_connection")
    def test_inspection_does_not_claim_offline_collection_is_missing(self, create_connection):
        create_connection.side_effect = ConnectionRefusedError()
        service = QdrantService(url="http://qdrant.invalid:6333")

        result = service.inspect_collection("legal_statute_chunks")

        self.assertIsNone(result["exists"])
        self.assertIsNone(result["pointsCount"])
        self.assertEqual(result["status"], "service_unavailable")

    @patch("app.services.qdrant_service.socket.create_connection")
    @patch("app.services.qdrant_service.QdrantClient")
    def test_https_qdrant_cloud_uses_default_tls_port(self, client_class, create_connection):
        create_connection.return_value.__enter__.return_value = None
        client_class.return_value.get_collections.return_value.collections = []
        service = QdrantService(url="https://example.qdrant.cloud")

        service.check_health()

        create_connection.assert_called_once_with(("example.qdrant.cloud", 443), timeout=0.5)

    @patch("app.services.qdrant_service.socket.create_connection")
    def test_health_marks_unreachable_collections_uninspected(self, create_connection):
        create_connection.side_effect = ConnectionRefusedError()
        service = QdrantService(url="http://qdrant.invalid:6333")

        health = service.check_health()

        self.assertEqual(health["status"], "service_unavailable")
        self.assertFalse(health["qdrantReachable"])
        self.assertIsNone(health["collections"]["legal_statute_chunks"]["exists"])
        self.assertEqual(health["collections"]["legal_statute_chunks"]["status"], "not_inspected")
        migration_status = service.get_migration_status()
        self.assertFalse(migration_status["allCompatible"])
        self.assertFalse(migration_status["modelProvenanceVerified"])

    @patch("app.services.qdrant_service.socket.create_connection")
    @patch("app.services.qdrant_service.QdrantClient")
    def test_health_reports_authentication_failure(self, client_class, create_connection):
        create_connection.return_value.__enter__.return_value = None
        error = RuntimeError("Unauthorized")
        error.status_code = 401
        client_class.return_value.get_collections.side_effect = error
        service = QdrantService(url="http://qdrant.invalid:6333")

        health = service.check_health()

        self.assertEqual(health["status"], "authentication_failed")
        self.assertTrue(health["qdrantReachable"])

    @patch("app.services.qdrant_service.socket.create_connection")
    @patch("app.services.qdrant_service.QdrantClient")
    def test_health_blocks_populated_collection_with_unknown_model_provenance(
        self, client_class, create_connection
    ):
        from app.core.config import settings
        create_connection.return_value.__enter__.return_value = None
        client = client_class.return_value
        existing_collection = MagicMock()
        existing_collection.name = "legal_statute_chunks"
        client.get_collections.return_value.collections = [existing_collection]
        details = MagicMock()
        details.config.params.vectors.size = 2048
        details.config.params.vectors.distance = "Cosine"
        details.points_count = 1
        client.get_collection.return_value = details
        service = QdrantService(url="http://qdrant.invalid:6333")

        with patch.object(settings, "NVIDIA_API_KEY", "nvapi-test-key-1234567890"):
            health = service.check_health()

        self.assertTrue(health["qdrantReachable"])
        self.assertEqual(health["status"], "embedding_model_provenance_unverified")
        self.assertEqual(
            health["semanticSearchStatus"],
            "embedding_model_provenance_unverified",
        )
        self.assertFalse(health["modelProvenanceVerified"])

    def test_upsert_and_search_idempotency_mock(self):
        points = [
            {
                "id": "chunk_bns_103_1",
                "vector": [0.01] * 2048,
                "payload": {
                    "source_id": "src_bns_2023",
                    "act_short_code": "BNS",
                    "section_number": "103",
                    "heading": "Punishment for murder",
                    "validation_status": "VALIDATED",
                },
            },
            {
                "id": "chunk_bnss_35_1",
                "vector": [0.02] * 2048,
                "payload": {
                    "source_id": "src_bnss_2023",
                    "act_short_code": "BNSS",
                    "section_number": "35",
                    "heading": "Notice of appearance before police officer",
                    "validation_status": "VALIDATED",
                },
            },
        ]

        # First upsert
        res1 = self.service.upsert_points("legal_statute_chunks", points)
        self.assertEqual(res1["upserted"], 2)

        # Repeated upsert (must replace by ID, not duplicate)
        res2 = self.service.upsert_points("legal_statute_chunks", points)
        self.assertEqual(res2["upserted"], 2)

        # Check total count in collection is still 2
        health = self.service.check_health()
        self.assertEqual(health["collections"]["legal_statute_chunks"]["points_count"], 2)

        # Search with matching query vector
        search_hits = self.service.search(
            collection_name="legal_statute_chunks",
            query_vector=[0.01] * 2048,
            filter_dict={"act_short_code": "BNS"},
            limit=5,
            score_threshold=0.5,
        )
        self.assertEqual(len(search_hits), 1)
        self.assertEqual(search_hits[0]["id"], "chunk_bns_103_1")
        self.assertEqual(search_hits[0]["payload"]["section_number"], "103")

    def test_live_search_uses_query_points_api(self):
        service = QdrantService(mock_mode=False)
        client = MagicMock()
        client.query_points.return_value.points = [
            MagicMock(
                id="chunk_bns_103_1",
                score=0.91,
                payload={"act_short_code": "BNS", "section_number": "103"},
            )
        ]
        service._client = client
        query_vector = [0.01] * 2048

        results = service.search(
            collection_name="legal_statute_chunks",
            query_vector=query_vector,
            filter_dict={"act_short_code": "BNS"},
            limit=3,
            score_threshold=0.4,
        )

        self.assertEqual(results, [{
            "id": "chunk_bns_103_1",
            "score": 0.91,
            "payload": {"act_short_code": "BNS", "section_number": "103"},
        }])
        kwargs = client.query_points.call_args.kwargs
        self.assertEqual(kwargs["collection_name"], "legal_statute_chunks")
        self.assertEqual(kwargs["query"], query_vector)
        self.assertEqual(kwargs["limit"], 3)
        self.assertEqual(kwargs["score_threshold"], 0.4)
        self.assertEqual(kwargs["query_filter"].must[0].key, "act_short_code")
        self.assertEqual(kwargs["query_filter"].must[0].match.value, "BNS")

    def test_tenant_isolation_in_case_documents(self):
        # Insert documents belonging to User A (Case 1) and User B (Case 2)
        points = [
            {
                "id": "doc_chunk_userA_case1_1",
                "vector": [0.05] * 2048,
                "payload": {
                    "owner_user_id": "user_id_A",
                    "case_id": "case_id_1",
                    "chunk_text": "Privileged settlement communication",
                },
            },
            {
                "id": "doc_chunk_userB_case2_1",
                "vector": [0.05] * 2048,
                "payload": {
                    "owner_user_id": "user_id_B",
                    "case_id": "case_id_2",
                    "chunk_text": "Confidential financial statement",
                },
            },
        ]
        self.service.upsert_points("case_document_chunks", points)

        # Query with strict tenant filter for User A
        userA_hits = self.service.search(
            collection_name="case_document_chunks",
            query_vector=[0.05] * 2048,
            filter_dict={"owner_user_id": "user_id_A", "case_id": "case_id_1"},
            limit=5,
        )
        self.assertEqual(len(userA_hits), 1)
        self.assertEqual(userA_hits[0]["id"], "doc_chunk_userA_case1_1")
        # Ensure no leakage of User B's document
        self.assertNotIn("user_id_B", [h["payload"]["owner_user_id"] for h in userA_hits])


if __name__ == "__main__":
    unittest.main()
