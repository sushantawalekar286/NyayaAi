import os
import unittest
from app.services.pdf_extractor import validate_pdf_file
from app.services.text_cleaner import clean_page_text, clean_document_extracted_data
from app.services.statute_parser import (
    parse_statute_document,
    extract_punishment_clause,
    extract_subsections_and_clauses,
)
from app.services.chunker import chunk_text_by_subsections, create_corpus_chunks
from app.services.qdrant_service import check_qdrant_status, ensure_qdrant_collections


class TestLegalPipeline(unittest.TestCase):
    def test_pdf_validation_invalid_file(self):
        res = validate_pdf_file("non_existent_file.pdf")
        self.assertFalse(res["valid"])
        self.assertIn("does not exist", res["error"])

    def test_pdf_validation_real_file(self):
        sample_pdf = "data/legal-corpus/raw/current-criminal-laws/BSA_2023.pdf"
        if os.path.exists(sample_pdf):
            res = validate_pdf_file(sample_pdf)
            self.assertTrue(res["valid"])
            self.assertEqual(res["page_count"], 47)
            self.assertEqual(len(res["sha256"]), 64)

    def test_text_cleaning_gazette_headers(self):
        raw_text = """
        vlk/kkj.k EXTRAORDINARY
        Hkkx II — [k.M 1 PART II — Section 1
        103. Punishment for murder.––(1) Whoever commits murder shall be punished with death.
        THE GAZETTE OF INDIA EXTRAORDINARY
        42
        """
        cleaned = clean_page_text(raw_text, 1)
        self.assertNotIn("vlk/kkj.k", cleaned)
        self.assertNotIn("Hkkx II", cleaned)
        self.assertNotIn("THE GAZETTE OF INDIA EXTRAORDINARY", cleaned)
        self.assertIn("103. Punishment for murder", cleaned)
        self.assertIn("punished with death", cleaned)

    def test_punishment_extraction(self):
        text = "Whoever commits murder shall be punished with death, or imprisonment for life, and shall also be liable to fine."
        penalty = extract_punishment_clause(text)
        self.assertIsNotNone(penalty)
        self.assertIn("punished with death", penalty)

    def test_subsection_and_clause_extraction(self):
        text = """
        (1) This Act may be called the Test Sanhita.
        (2) It applies to:
            (a) all citizens;
            (b) all courts.
        """
        subs, clauses = extract_subsections_and_clauses(text)
        self.assertEqual(len(subs), 2)
        self.assertEqual(subs[0]["number"], "1")
        self.assertEqual(subs[1]["number"], "2")
        self.assertEqual(len(clauses), 2)
        self.assertEqual(clauses[0]["label"], "a")
        self.assertEqual(clauses[1]["label"], "b")

    def test_chunking_preserves_section_and_heading(self):
        section_data = {
            "sourceId": "src_test_act",
            "actName": "Test Act, 2024",
            "actShortCode": "TST",
            "sectionNumber": "42",
            "provisionTitle": "Test Provision Heading",
            "provisionText": "(1) A test provision text that should fit inside one chunk.",
            "startPage": 5,
            "chapter": "CHAPTER I: PRELIMINARY",
            "effectiveFrom": "2024-07-01",
            "effectiveTo": None,
            "crossMappedProvision": {"actName": "Old Act", "sectionNumber": "10"},
        }

        chunks = chunk_text_by_subsections(section_data, max_chars=1000)
        self.assertEqual(len(chunks), 1)
        c0 = chunks[0]
        self.assertEqual(c0["chunk_id"], "chunk_tst_42_1")
        self.assertEqual(c0["section_number"], "42")
        self.assertEqual(c0["section_heading"], "Test Provision Heading")
        self.assertEqual(c0["page_number"], 5)
        self.assertEqual(c0["act_short_code"], "TST")
        self.assertIn("Test Provision Heading", c0["chunk_text"])

    def test_qdrant_boundary_guard(self):
        from app.services.qdrant_service import QdrantService

        # Deterministic offline Qdrant simulation independent of whether real Docker Qdrant is running
        offline_qdrant = QdrantService(url="http://127.0.0.1:59999", mock_mode=False)
        status = offline_qdrant.check_health()
        self.assertEqual(status["vectorDimensions"], 2048)
        self.assertEqual(status["distanceMetric"], "Cosine")
        self.assertEqual(status["embeddingModel"], "nvidia/nemotron-3.5-embed-1b")
        self.assertFalse(status["qdrantReachable"])
        self.assertEqual(status["status"], "service_unavailable")
        # Ensure offline Qdrant fails safely on collection initialization without fabricating state
        with self.assertRaises(Exception):
            offline_qdrant.initialize_collections()
        with self.assertRaises(ValueError) as ctx:
            offline_qdrant.initialize_collections(force=True)
        self.assertIn("Destructive collection recreation is disabled", str(ctx.exception))

    def test_cross_mapping_verification_status(self):
        from app.services.statute_parser import CROSS_MAPPINGS
        # BNS <-> IPC must be verified since both PDFs exist
        bns_map = CROSS_MAPPINGS["BNS"]["103"]
        self.assertEqual(bns_map["status"], "verified")
        self.assertTrue(bns_map["verifiedAgainstSource"])

        # BSA <-> IEA must be pending_verification since Indian Evidence Act 1872 PDF is missing
        bsa_map = CROSS_MAPPINGS["BSA"]["63"]
        self.assertEqual(bsa_map["status"], "pending_verification")
        self.assertFalse(bsa_map["verifiedAgainstSource"])
        self.assertIn("Pending verification", bsa_map["note"])

    def test_crpc_and_constitution_chunk_coverage(self):
        import json
        crpc_chunks_file = "data/legal-corpus/processed/chunks/src_crpc_1973_chunks.json"
        coi_chunks_file = "data/legal-corpus/processed/chunks/src_constitution_india_chunks.json"

        if os.path.exists(crpc_chunks_file):
            with open(crpc_chunks_file, "r", encoding="utf-8") as f:
                crpc_data = json.load(f)
            # Must have comprehensive chunk coverage (> 400 chunks)
            self.assertGreater(crpc_data["total_chunks"], 400)
            sections = {c["section_number"] for c in crpc_data["chunks"]}
            self.assertIn("1", sections)
            self.assertIn("2", sections)
            self.assertIn("154", sections)
            self.assertIn("167", sections)
            self.assertIn("438", sections)
            self.assertIn("482", sections)

        if os.path.exists(coi_chunks_file):
            with open(coi_chunks_file, "r", encoding="utf-8") as f:
                coi_data = json.load(f)
            self.assertGreater(coi_data["total_chunks"], 400)
            articles = {c["section_number"] for c in coi_data["chunks"]}
            self.assertIn("1", articles)
            self.assertIn("14", articles)
            self.assertIn("19", articles)
            self.assertIn("21", articles)
            self.assertIn("32", articles)
            self.assertIn("226", articles)



if __name__ == "__main__":
    unittest.main()
