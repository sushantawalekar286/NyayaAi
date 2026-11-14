import unittest
from app.services.rag_service import RAGService, LEGAL_DISCLAIMER
from app.services.retrieval_service import RetrievalService
from app.services.embedding_service import EmbeddingService
from app.services.qdrant_service import QdrantService


class TestRAGService(unittest.TestCase):
    def setUp(self):
        self.embedding_service = EmbeddingService(mock_mode=True)
        self.qdrant_service = QdrantService(mock_mode=True)
        self.retrieval_service = RetrievalService(
            embedding_service=self.embedding_service,
            qdrant_service=self.qdrant_service,
        )
        self.rag_service = RAGService(
            retrieval_service=self.retrieval_service,
            mock_mode=True,
        )

    def test_generate_legal_answer_bns_section_103(self):
        answer = self.rag_service.generate_legal_answer(
            query="What is the punishment for murder under Section 103 of Bharatiya Nyaya Sanhita?",
            act_short_code="BNS",
            section_number="103",
        )
        self.assertIn("content", answer)
        self.assertIn("103", answer["content"])
        self.assertIn("Bharatiya Nyaya Sanhita", answer["content"])
        self.assertIn("keyPoints", answer)
        self.assertTrue(len(answer["keyPoints"]) > 0)
        self.assertIn("relevantSections", answer)
        self.assertTrue(len(answer["relevantSections"]) > 0)
        self.assertEqual(answer["relevantSections"][0]["section"], "Section 103")
        self.assertIn("sourcesUsed", answer)
        self.assertTrue(len(answer["sourcesUsed"]) > 0)
        self.assertTrue(answer["sourcesUsed"][0]["isVerified"])
        self.assertEqual(answer["disclaimer"], LEGAL_DISCLAIMER)

    def test_generate_legal_answer_empty_context_fallback(self):
        # Query with non-matching filter
        answer = self.rag_service.generate_legal_answer(
            query="Arbitrary fictional law in another universe",
            act_short_code="NONEXISTENT_ACT_12345",
        )
        self.assertIn("does not contain sufficient provisions", answer["content"])
        self.assertEqual(len(answer["sourcesUsed"]), 0)
        self.assertEqual(answer["confidenceScore"], 0.2)

    def test_disclaimer_preservation(self):
        answer = self.rag_service.generate_legal_answer(
            query="Explain Section 35 of BNSS regarding arrest notice",
            act_short_code="BNSS",
            section_number="35",
        )
        self.assertIn(LEGAL_DISCLAIMER, answer["content"])
        self.assertEqual(answer["disclaimer"], LEGAL_DISCLAIMER)


if __name__ == "__main__":
    unittest.main()
