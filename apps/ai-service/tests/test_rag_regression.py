import unittest
from unittest.mock import MagicMock

from app.services.embedding_service import EmbeddingService
from app.services.qdrant_service import QdrantService
from app.services.judgment_retrieval_service import (
    JudgmentRetrievalService,
    DEFAULT_JUDGMENT_SCORE_THRESHOLD,
)
from app.services.rag_service import (
    CitationVerifier,
    RAGService,
    INSUFFICIENT_CONTEXT_MESSAGE,
)
from app.services.vector_ingestion_service import VectorIngestionService


class TestRAGRegressionSuite(unittest.TestCase):
    def test_mock_embedding_returns_2048_dimensions(self):
        emb = EmbeddingService(mock_mode=True)
        vec = emb.embed_query("What is the punishment for murder under BNS?")
        self.assertEqual(len(vec), 2048)

    def test_judgment_retrieval_selects_legal_judgment_chunks_and_preserves_pending_verification(self):
        mock_emb = MagicMock()
        mock_emb.mock_mode = False
        mock_emb.is_live_ready = True
        mock_emb.generate_embedding.return_value = [0.01] * 2048

        mock_qdrant = MagicMock()
        mock_qdrant.mock_mode = False
        mock_qdrant.check_health.return_value = {
            "qdrantReachable": True,
            "modelProvenanceVerified": True,
            "collections": {
                "legal_judgment_chunks": {
                    "exists": True,
                    "compatible": True,
                    "points_count": 27,
                }
            },
        }
        mock_qdrant.search.return_value = [
            {
                "id": "pt-1",
                "score": 0.3088,
                "payload": {
                    "chunk_id": "chunk_1978_insc_12_reasoning",
                    "source_id": "src_maneka",
                    "case_name": "Maneka Gandhi v. Union of India",
                    "court": "Supreme Court of India",
                    "neutral_citation": "1978 INSC 12",
                    "official_citation": "(1978) 1 SCC 248",
                    "judgment_date": "1978-01-25",
                    "para_number": -1,
                    "chunk_text": "Fundamental rights are not separate islands.",
                    "verification_status": "PENDING_VERIFICATION",
                },
            }
        ]

        svc = JudgmentRetrievalService(embedding_service=mock_emb, qdrant_service=mock_qdrant)
        res = svc.search_judgments("What principles of personal liberty were considered in Maneka Gandhi?", limit=3)

        self.assertEqual(res["retrievalMode"], "SEMANTIC_DENSE")
        self.assertEqual(mock_qdrant.search.call_args.kwargs["collection_name"], "legal_judgment_chunks")
        self.assertEqual(mock_qdrant.search.call_args.kwargs["score_threshold"], DEFAULT_JUDGMENT_SCORE_THRESHOLD)
        self.assertEqual(len(res["results"]), 1)
        hit = res["results"][0]
        self.assertEqual(hit["verificationStatus"], "PENDING_VERIFICATION")
        self.assertEqual(hit["sourceId"], "src_maneka")
        self.assertGreater(hit["score"], 0.3088)

    def test_empty_retrieval_produces_no_fabricated_citations(self):
        verification = CitationVerifier.verify("Section 302 IPC applies.", [])
        self.assertEqual(verification["sourcesUsed"], [])
        self.assertEqual(verification["relevantSections"], [])
        self.assertEqual(verification["unsupportedClaims"][0]["status"], "MISSING_CORPUS_CONTEXT")

        rag = RAGService(mock_mode=True)
        out = rag._generate_mock_legal_response("unrelated query", [])
        self.assertEqual(out["sourcesUsed"], [])
        self.assertEqual(out["relevantSections"], [])
        self.assertIn(INSUFFICIENT_CONTEXT_MESSAGE, out["content"])

    def test_qdrant_offline_check_returns_service_unavailable(self):
        offline = QdrantService(url="http://127.0.0.1:59999", mock_mode=False)
        health = offline.check_health()
        self.assertFalse(health["qdrantReachable"])
        self.assertEqual(health["status"], "service_unavailable")

    def test_manual_review_chunks_excluded_from_ingestion(self):
        mock_emb = EmbeddingService(mock_mode=True)
        mock_qdrant = QdrantService(mock_mode=True)
        svc = VectorIngestionService(embedding_service=mock_emb, qdrant_service=mock_qdrant)
        report = svc.ingest_corpus(target_source_ids=["src_bnss_2023"], test_mode=True)
        self.assertEqual(report["totalChunksProcessed"], 198)
        self.assertEqual(report["skippedChunksCount"], 707)
        self.assertEqual(report["collectionCounts"]["legal_statute_chunks"], 198)


if __name__ == "__main__":
    unittest.main()
