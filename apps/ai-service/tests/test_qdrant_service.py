import unittest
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
            self.assertEqual(cfg["dimensions"], 768)
            self.assertEqual(cfg["distance"], APPROVED_DISTANCE_METRIC)
            self.assertEqual(cfg["distance"], "Cosine")
            self.assertEqual(cfg["model"], APPROVED_EMBEDDING_MODEL)
            self.assertEqual(cfg["model"], "text-embedding-004")

    def test_unauthorized_collection_rejection(self):
        with self.assertRaises(ValueError):
            self.service.upsert_points("unauthorized_collection", [])

        with self.assertRaises(ValueError):
            self.service.search("unauthorized_collection", [0.1] * 768)

    def test_mock_initialization_and_health_check(self):
        init_res = self.service.initialize_collections()
        self.assertEqual(init_res["status"], "success")

        health = self.service.check_health()
        self.assertTrue(health["qdrantReachable"])
        self.assertEqual(health["vectorDimensions"], 768)
        self.assertIn("legal_statute_chunks", health["collections"])
        self.assertIn("legal_judgment_chunks", health["collections"])
        self.assertIn("case_document_chunks", health["collections"])

    def test_upsert_and_search_idempotency_mock(self):
        points = [
            {
                "id": "chunk_bns_103_1",
                "vector": [0.01] * 768,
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
                "vector": [0.02] * 768,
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
            query_vector=[0.01] * 768,
            filter_dict={"act_short_code": "BNS"},
            limit=5,
            score_threshold=0.5,
        )
        self.assertEqual(len(search_hits), 1)
        self.assertEqual(search_hits[0]["id"], "chunk_bns_103_1")
        self.assertEqual(search_hits[0]["payload"]["section_number"], "103")

    def test_tenant_isolation_in_case_documents(self):
        # Insert documents belonging to User A (Case 1) and User B (Case 2)
        points = [
            {
                "id": "doc_chunk_userA_case1_1",
                "vector": [0.05] * 768,
                "payload": {
                    "owner_user_id": "user_id_A",
                    "case_id": "case_id_1",
                    "chunk_text": "Privileged settlement communication",
                },
            },
            {
                "id": "doc_chunk_userB_case2_1",
                "vector": [0.05] * 768,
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
            query_vector=[0.05] * 768,
            filter_dict={"owner_user_id": "user_id_A", "case_id": "case_id_1"},
            limit=5,
        )
        self.assertEqual(len(userA_hits), 1)
        self.assertEqual(userA_hits[0]["id"], "doc_chunk_userA_case1_1")
        # Ensure no leakage of User B's document
        self.assertNotIn("user_id_B", [h["payload"]["owner_user_id"] for h in userA_hits])


if __name__ == "__main__":
    unittest.main()
