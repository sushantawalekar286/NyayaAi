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
        status = check_qdrant_status()
        self.assertEqual(status["vectorDimensions"], 768)
        self.assertEqual(status["distanceMetric"], "Cosine")
        self.assertEqual(status["embeddingModel"], "text-embedding-004")
        self.assertEqual(status["status"], "boundary_locked_awaiting_prerequisites")
        # Ensure fake vectors cannot be generated
        with self.assertRaises(RuntimeError) as ctx:
            ensure_qdrant_collections()
        self.assertIn("Vector ingestion blocked", str(ctx.exception))


if __name__ == "__main__":
    unittest.main()
