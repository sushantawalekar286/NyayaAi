import unittest
import os
import json
from unittest.mock import MagicMock, patch

from app.services.judgment_ingestion_service import JudgmentIngestionService
from app.services.embedding_service import (
    EmbeddingService,
    MockVectorIsolationViolation,
    APPROVED_EMBEDDING_MODEL,
    APPROVED_VECTOR_DIMENSION,
)
from app.services.qdrant_service import QdrantService


class TestJudgmentIngestion(unittest.TestCase):
    def setUp(self):
        # Create a test judgment dict
        self.sample_judgment = {
            "caseName": "Justice K.S. Puttaswamy (Retd.) v. Union of India",
            "court": "Supreme Court of India",
            "neutralCitation": "2017 INSC 644",
            "officialCitation": "(2017) 10 SCC 1",
            "caseNumber": "Writ Petition (Civil) No. 494 of 2012",
            "judgmentDate": "2017-08-24",
            "ratioDecidendi": "The right to privacy is protected as an intrinsic part of the right to life and personal liberty under Article 21.",
            "courtReasoning": "Privacy is the constitutional core of human dignity.",
            "statutoryProvisionsCited": ["Constitution of India: Article 21"],
            "precedentClassification": "binding",
            "authoritativeParagraphs": [
                {
                    "paraNumber": 18,
                    "text": "Privacy postulates the reservation of a private space for the individual.",
                },
                {
                    "paraNumber": 42,
                    "text": "The right to privacy is not surrendered when an individual enters a public space.",
                },
            ],
        }

    def test_chunk_creation(self):
        service = JudgmentIngestionService()
        chunks = service.create_chunks_for_judgment(self.sample_judgment)

        # 2 authoritative paragraphs + 1 ratio decidendi + 1 reasoning = 4 chunks
        self.assertEqual(len(chunks), 4)

        # Check authoritative paragraph chunk
        para18 = next(c for c in chunks if c["para_number"] == 18)
        self.assertEqual(para18["chunk_id"], "chunk_2017_insc_644_para_18")
        self.assertIn("reservation of a private space", para18["chunk_text"])
        self.assertEqual(para18["segment_type"], "authoritative_paragraph")
        self.assertEqual(para18["precedent_classification"], "binding")

        # Check ratio chunk
        ratio = next(c for c in chunks if c["segment_type"] == "ratio_decidendi")
        self.assertEqual(ratio["chunk_id"], "chunk_2017_insc_644_ratio")
        self.assertEqual(ratio["para_number"], 0)
        self.assertIn("RATIO DECIDENDI", ratio["chunk_text"])

    def test_mock_vector_isolation_violation_in_production(self):
        mock_embedding = EmbeddingService(mock_mode=True)
        mock_qdrant = QdrantService(mock_mode=True)

        service = JudgmentIngestionService(
            embedding_service=mock_embedding,
            qdrant_service=mock_qdrant,
        )

        with self.assertRaises(MockVectorIsolationViolation):
            service.ingest_judgments(dry_run=False, test_mode=False)

    def test_dry_run_execution(self):
        mock_embedding = EmbeddingService(mock_mode=True)
        mock_qdrant = QdrantService(mock_mode=True)

        service = JudgmentIngestionService(
            embedding_service=mock_embedding,
            qdrant_service=mock_qdrant,
        )

        report = service.ingest_judgments(dry_run=True)
        self.assertEqual(report["status"], "completed")
        self.assertEqual(report["executionMode"], "dry_run")
        self.assertGreater(report["totalChunksProcessed"], 0)
        self.assertEqual(report["pointsInserted"], 0)

    def test_test_mode_ingestion_and_idempotency(self):
        mock_embedding = EmbeddingService(mock_mode=True)
        mock_qdrant = QdrantService(mock_mode=True)

        service = JudgmentIngestionService(
            embedding_service=mock_embedding,
            qdrant_service=mock_qdrant,
        )

        # First ingestion run
        report1 = service.ingest_judgments(test_mode=True)
        self.assertEqual(report1["status"], "completed")
        self.assertGreater(report1["pointsInserted"], 0)
        first_inserted = report1["pointsInserted"]

        # Second ingestion run - MUST BE 100% IDEMPOTENT (0 new points inserted)
        report2 = service.ingest_judgments(test_mode=True)
        self.assertEqual(report2["pointsInserted"], 0)
        self.assertEqual(report2["pointsSkippedUnchanged"], first_inserted)
        self.assertTrue(report2["idempotencyVerified"])


if __name__ == "__main__":
    unittest.main()
