import unittest
from unittest.mock import patch
from app.services.rag_service import CitationVerifier, RAGService, LEGAL_DISCLAIMER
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

    def test_structured_prompt_requires_all_legal_sections(self):
        rag = RAGService(retrieval_service=self.retrieval_service, mock_mode=True)
        prompt = rag._build_context_prompt(
            "Explain a criminal allegation and identify relevant law",
            [{
                "act_name": "Bharatiya Nyaya Sanhita, 2023",
                "act_short_code": "BNS",
                "section_number": "103",
                "section_heading": "Punishment for murder",
                "chunk_text": "Whoever commits murder shall be punished.",
                "page_number": 47,
            }],
        )
        for heading in (
            "Query Understanding",
            "Detailed Legal Summary",
            "Potentially Applicable Offences",
            "Applicable Acts and Sections",
            "Prosecution / Complainant Perspective",
            "Defence Perspective",
            "Essential Legal Elements",
            "Evidence and Documentation",
            "Judgments and Precedents",
            "Conclusion and Next Steps",
        ):
            self.assertIn(heading, prompt)

    def test_live_generation_unavailable_is_transparent(self):
        service = RAGService(
            retrieval_service=self.retrieval_service,
            mock_mode=False,
            api_key=None,
        )
        answer = service.generate_legal_answer(
            query="Explain Section 103 of Bharatiya Nyaya Sanhita",
            act_short_code="BNS",
            section_number="103",
        )
        self.assertFalse(answer["isLiveGenerated"])
        self.assertEqual(answer["status"], "live_generation_unavailable")
        self.assertIn("Live Legal Analysis Unavailable", answer["content"])
        self.assertNotIn("mock", answer["content"].lower())

    def test_disclaimer_preservation(self):
        answer = self.rag_service.generate_legal_answer(
            query="Explain Section 35 of BNSS regarding arrest notice",
            act_short_code="BNSS",
            section_number="35",
        )
        self.assertIn(LEGAL_DISCLAIMER, answer["content"])
        self.assertEqual(answer["disclaimer"], LEGAL_DISCLAIMER)

    def test_source_metadata_preserves_lexical_and_qdrant_status(self):
        verification = CitationVerifier.verify(
            "Section 103 addresses punishment for murder.",
            [{
                "chunk_id": "bns-103",
                "act_name": "Bharatiya Nyaya Sanhita",
                "act_short_code": "BNS",
                "section_number": "103",
                "section_heading": "Punishment for murder",
                "chunk_text": "Whoever commits murder shall be punished.",
                "page_number": 47,
                "retrieval_type": "lexical_exact_section",
                "is_semantic_vector": False,
                "semantic_search_status": "service_unavailable",
            }],
        )

        source = verification["sourcesUsed"][0]
        self.assertEqual(source["retrievalType"], "lexical_exact_section")
        self.assertFalse(source["isSemanticVector"])
        self.assertEqual(source["semanticSearchStatus"], "service_unavailable")


if __name__ == "__main__":
    unittest.main()
