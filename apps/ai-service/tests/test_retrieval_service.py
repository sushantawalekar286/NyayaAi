import unittest
from unittest.mock import MagicMock
from app.services.retrieval_service import (
    RetrievalService,
    extract_legal_entities,
)
from app.services.embedding_service import EmbeddingService
from app.services.qdrant_service import QdrantService


class TestRetrievalService(unittest.TestCase):
    def setUp(self):
        self.embedding_service = EmbeddingService(mock_mode=True)
        self.qdrant_service = QdrantService(mock_mode=True)
        self.retrieval_service = RetrievalService(
            embedding_service=self.embedding_service,
            qdrant_service=self.qdrant_service,
        )

    def test_extract_legal_entities_bns_section(self):
        q = "What is the punishment for murder under Section 103 of Bharatiya Nyaya Sanhita?"
        entities = extract_legal_entities(q)
        self.assertEqual(entities["act_short_code"], "BNS")
        self.assertEqual(entities["section_number"], "103")
        self.assertIn("punishment", entities["keywords"])
        self.assertIn("murder", entities["keywords"])

    def test_extract_legal_entities_constitution_article(self):
        q = "Explain Article 21 of the Constitution of India regarding personal liberty"
        entities = extract_legal_entities(q)
        self.assertEqual(entities["act_short_code"], "COI")
        self.assertEqual(entities["section_number"], "21")
        self.assertIn("liberty", entities["keywords"])

    def test_extract_legal_entities_crpc_reverse_notation(self):
        q = "How is anticipatory bail filed under 438 CrPC?"
        entities = extract_legal_entities(q)
        self.assertEqual(entities["act_short_code"], "CRPC")
        self.assertEqual(entities["section_number"], "438")

    def test_retrieve_local_corpus_exact_match(self):
        results = self.retrieval_service.retrieve(
            query="Section 103 Bharatiya Nyaya Sanhita murder penalty",
            act_short_code="BNS",
            section_number="103",
            limit=3,
        )
        self.assertTrue(len(results) > 0)
        top = results[0]
        self.assertEqual(top["act_short_code"], "BNS")
        self.assertEqual(top["section_number"], "103")
        self.assertEqual(top["retrieval_type"], "lexical_exact_section")
        self.assertGreaterEqual(top["score"], 0.7)

    def test_retrieve_with_qdrant_points(self):
        # Manually seed mock points into Qdrant mock storage
        self.qdrant_service.upsert_points(
            collection_name="legal_statute_chunks",
            points=[
                {
                    "id": "mock-bns-103",
                    "vector": self.embedding_service.embed_document("Whoever commits murder shall be punished with death"),
                    "payload": {
                        "chunk_id": "BNS_SEC_103_P0",
                        "act_name": "Bharatiya Nyaya Sanhita, 2023",
                        "act_short_code": "BNS",
                        "section_number": "103",
                        "section_heading": "Punishment for murder",
                        "chunk_text": "Whoever commits murder shall be punished with death or imprisonment for life.",
                        "page_number": 45,
                        "source_file": "data/legal-corpus/raw/bns.pdf",
                    },
                }
            ],
        )

        results = self.retrieval_service.retrieve(
            query="punishment for murder under Section 103",
            act_short_code="BNS",
            section_number="103",
            limit=2,
        )
        self.assertTrue(len(results) > 0)
        self.assertEqual(results[0]["section_number"], "103")

    def test_retrieve_tenant_isolation(self):
        # Seed case document for user1
        vec = self.embedding_service.embed_query("arbitration terms")
        self.qdrant_service.upsert_points(
            collection_name="case_document_chunks",
            points=[
                {
                    "id": "case-doc-001",
                    "vector": vec,
                    "payload": {
                        "chunk_id": "CASE_DOC_001_P1",
                        "owner_user_id": "usr_tenant_1",
                        "case_id": "case_101",
                        "title": "Commercial Lease Agreement",
                        "chunk_text": "Arbitration shall be held in New Delhi under the Arbitration Act.",
                        "page_number": 3,
                    },
                }
            ],
        )

        # Retrieve as authorized user
        auth_results = self.retrieval_service.retrieve(
            query="arbitration terms",
            case_id="case_101",
            user_id="usr_tenant_1",
            limit=5,
        )
        found_ids = [r["chunk_id"] for r in auth_results]
        self.assertIn("CASE_DOC_001_P1", found_ids)

        # Retrieve as unauthorized user
        unauth_results = self.retrieval_service.retrieve(
            query="arbitration terms",
            case_id="case_101",
            user_id="usr_unauthorized_attacker",
            limit=5,
        )
        unauth_ids = [r["chunk_id"] for r in unauth_results]
        self.assertNotIn("CASE_DOC_001_P1", unauth_ids)


if __name__ == "__main__":
    unittest.main()
