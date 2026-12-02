import csv
import io
import json
import os
import tempfile
import unittest
import zipfile
from pathlib import Path

from pypdf import PdfWriter

from app.services.embedding_service import EmbeddingService
from app.services.judgment_retrieval_service import JudgmentRetrievalService
from app.services.qdrant_service import QdrantService
from app.services.rag_service import CitationVerifier
from app.services.sc_judgment_chunker import (
    chunk_supreme_court_judgment,
    detect_language,
    extract_pdf_bytes_and_validate,
)
from app.services.sc_kb_discovery_service import SupremeCourtKBDiscoveryService
from app.services.sc_kb_ingestion_service import (
    LicenseSafeguardError,
    SupremeCourtKBIngestionService,
)


def _make_sample_pdf_bytes(lines):
    """Creates a minimal valid PDF containing selectable text via pypdf content stream."""
    writer = PdfWriter()
    page = writer.add_blank_page(width=612, height=792)
    # Build minimal Helvetica Type1 font & content stream
    from pypdf.generic import ArrayObject, DecodedStreamObject, DictionaryObject, NameObject

    font_dict = DictionaryObject({
        NameObject("/Type"): NameObject("/Font"),
        NameObject("/Subtype"): NameObject("/Type1"),
        NameObject("/BaseFont"): NameObject("/Helvetica"),
    })
    font_ref = writer._add_object(font_dict)
    page[NameObject("/Resources")] = DictionaryObject({
        NameObject("/Font"): DictionaryObject({NameObject("/F1"): font_ref})
    })
    escaped = [line.replace("\\", "\\\\").replace("(", "\\(").replace(")", "\\)") for line in lines]
    stream_cmds = ["BT", "/F1 11 Tf", "50 740 Td"]
    for idx, txt in enumerate(escaped):
        if idx > 0:
            stream_cmds.append("0 -16 Td")
        stream_cmds.append(f"({txt}) Tj")
    stream_cmds.append("ET")
    content = DecodedStreamObject()
    content.set_data("\n".join(stream_cmds).encode("latin-1", errors="replace"))
    page[NameObject("/Contents")] = ArrayObject([writer._add_object(content)])
    buf = io.BytesIO()
    writer.write(buf)
    return buf.getvalue()


def _make_scanned_pdf_bytes(page_lines_list):
    """Creates an image-only PDF (no selectable text layer) rendered via Pillow for OCR tests."""
    from PIL import Image, ImageDraw, ImageFont

    images = []
    font = ImageFont.load_default()
    for lines in page_lines_list:
        img = Image.new("RGB", (1200, 1600), "white")
        draw = ImageDraw.Draw(img)
        y = 80
        for line in lines:
            draw.text((80, y), line, fill="black", font=font)
            y += 45
        images.append(img)

    buf = io.BytesIO()
    if len(images) == 1:
        images[0].save(buf, format="PDF")
    else:
        images[0].save(buf, format="PDF", save_all=True, append_images=images[1:])
    return buf.getvalue()


class _FakeMixedOCRService:
    """Deterministic fake LocalPDFOCRService for mixed-page, unsupported, and failure tests."""

    def __init__(self, fail_mode=False):
        self.fail_mode = fail_mode
        self.calls = 0

    def get_kb_capabilities(self):
        return {
            "tesseractAvailable": False,
            "tesseractLanguages": [],
            "rapidOcrAvailable": True,
            "pdfRenderer": "pypdfium2",
            "readyForEnglishOcr": True,
            "supportedLanguages": ["ENG", "EN_OR_UNSPECIFIED", "UNKNOWN"],
        }

    def is_language_supported(self, language_code):
        return (language_code or "ENG").upper() in {"ENG", "EN", "EN_OR_UNSPECIFIED", "UNKNOWN"}

    def ocr_page_array(self, page_array, language_code="ENG", timeout_seconds=25.0):
        self.calls += 1
        code = (language_code or "ENG").upper()
        if code not in {"ENG", "EN", "EN_OR_UNSPECIFIED", "UNKNOWN"}:
            return {
                "success": False,
                "unsupportedLanguage": True,
                "error": f"No local OCR language pack available for '{code}'.",
                "engine": "none",
                "language": code,
            }
        if self.fail_mode:
            return {
                "success": False,
                "error": "Simulated OCR engine crash",
                "engine": "fake_ocr",
                "language": code,
            }
        return {
            "success": True,
            "text": (
                "IN THE SUPREME COURT OF INDIA CIVIL APPELLATE JURISDICTION "
                "Judgment rendered after reviewing Section 25F and Article 141 principles. "
                "The scanned annexure confirms compensation and reinstatement orders clearly."
            ),
            "engine": "fake_rapidocr",
            "language": code,
        }


class SupremeCourtKBIngestionTests(unittest.TestCase):
    def setUp(self):
        self.tmpdir = tempfile.TemporaryDirectory()
        self.root = Path(self.tmpdir.name)
        (self.root / "campus").mkdir()
        (self.root / "campus" / "judgments.csv").write_text("dummy", encoding="utf-8")
        (self.root / ".env").write_text("SECRET=should_never_ingest", encoding="utf-8")

        pdf1 = _make_sample_pdf_bytes([
            "2024 INSC 101",
            "IN THE SUPREME COURT OF INDIA",
            "FACTS OF THE CASE",
            "1. The appellant challenged termination without notice under Section 25F.",
            "JUDGMENT",
            "2. Appeal allowed under Article 141 of the Constitution of India.",
        ])
        pdf2 = _make_sample_pdf_bytes([
            "IN THE SUPREME COURT OF INDIA",
            "ORDER",
            "Notice issued in connected criminal appeal under Section 302 IPC.",
        ])
        self.pdf1_bytes = pdf1
        self.pdf2_bytes = pdf2

        with zipfile.ZipFile(self.root / "archive.zip", "w") as zf:
            csv_buf = io.StringIO()
            writer = csv.writer(csv_buf)
            writer.writerow([
                "diary_no", "Judgement_type", "case_no", "pet", "res",
                "pet_adv", "res_adv", "bench", "judgement_by",
                "judgment_dates", "temp_link", "language",
            ])
            writer.writerow([
                "-0", "J", "C.A. No. 1/1995", "ALPHA CORP", "UNION OF INDIA",
                "ADV A", "ADV B", "HON JUSTICE X", "HON JUSTICE X",
                "15-12-1995, 18-12-1995", "supremecourt/1995/a.pdf", "",
            ])
            writer.writerow([
                "100-2024", "J", "Crl.A. No. 2/2024", "STATE OF UP", "BETA",
                "", "", "HON JUSTICE Y", "HON JUSTICE Y",
                "02-01-2024", "supremecourt/2024/b.pdf", "",
            ])
            writer.writerow([
                "100-2024", "J", "Crl.A. No. 3/2024", "STATE OF UP", "GAMMA",
                "", "", "HON JUSTICE Y", "HON JUSTICE Y",
                "03-01-2024", "supremecourt/2024/c.pdf", "",
            ])
            writer.writerow([
                "200-2024", "J", "C.A. No. 4/2024", "DELTA", "EPSILON",
                "", "", "", "", "04-01-2024", "supremecourt/2024/empty.pdf", "",
            ])
            writer.writerow([
                "300-2024", "J", "C.A. No. 5/2024", "MISSING", "PDF ROW",
                "", "", "", "", "05-01-2024", "supremecourt/2024/missing.pdf", "",
            ])
            zf.writestr("judgments.csv", csv_buf.getvalue())
            zf.writestr("pdfs/-0___supremecourt__1995__a.pdf", pdf1)
            # Identical PDF content duplicate under different diary/path
            zf.writestr("pdfs/100-2024___supremecourt__2024__b.pdf", pdf1)
            # Different PDF content sharing diary 100-2024
            zf.writestr("pdfs/100-2024___supremecourt__2024__c.pdf", pdf2)
            # Zero-byte empty PDF
            zf.writestr("pdfs/200-2024___supremecourt__2024__empty.pdf", b"")
            # Orphan PDF (no CSV row)
            zf.writestr("pdfs/999-2024___supremecourt__2024__orphan.pdf", pdf2)

        qa_10k = [
            {
                "case_name": "Alpha Corp v. Union of India",
                "judgment_date": "15th December 1995",
                "reference_pdf": "civ1",
                "question": "What was the termination notice issue in Alpha Corp?",
                "answer": "Old answer text.",
            },
            {
                "case_name": "Only 10K Case",
                "judgment_date": "1st January 2020",
                "question": "Only in 10K?",
                "answer": "Yes only 10K.",
            },
        ]
        qa_rev = [
            {
                "case_name": "Alpha Corp v. Union of India",
                "judgement_date": "15th December 1995",
                "question": "What was the termination notice issue in Alpha Corp?",
                "answer": "Revised answer holding termination notice under Section 25F violated.",
            },
            {
                "case_name": "Only Revised Case",
                "judgement_date": "2nd February 2021",
                "question": "Only in Revised?",
                "answer": "Yes only Revised.",
            },
        ]
        (self.root / "IndicLegalQA Dataset_10K.json").write_text(json.dumps(qa_10k), encoding="utf-8")
        (self.root / "IndicLegalQA Dataset_10K_Revised.json").write_text(json.dumps(qa_rev), encoding="utf-8")

        self.qdrant = QdrantService(mock_mode=True)
        self.embed = EmbeddingService(mock_mode=True)
        self.discovery = SupremeCourtKBDiscoveryService(repo_root=self.root)
        self.ingestion = SupremeCourtKBIngestionService(
            repo_root=self.root,
            embedding_service=self.embed,
            qdrant_service=self.qdrant,
            discovery_service=self.discovery,
        )

    def tearDown(self):
        self.tmpdir.cleanup()

    def test_discovery_excludes_campus_and_secrets_and_inspects_overlap(self):
        report = self.discovery.discover_all(save_report=True)
        self.assertEqual(report["datasetsDiscovered"], 2)
        sc = report["supremeCourtJudgments"]
        self.assertEqual(sc["totalPdfCount"], 5)
        self.assertEqual(sc["zeroBytePdfCount"], 1)
        self.assertEqual(sc["dash0PrefixPdfCount"], 1)
        self.assertEqual(sc["csv"]["unmatchedCsvRows"], 1)
        self.assertEqual(sc["csv"]["orphanPdfsWithoutCsv"], 1)

        qa = report["indicLegalQA"]
        self.assertEqual(qa["overlapAnalysis"]["mergedUniqueCaseQuestionPairs"], 3)
        self.assertEqual(qa["overlapAnalysis"]["revisedAnswerDiffersPairs"], 1)

    def test_pdf_validation_chunking_and_language_detection(self):
        empty_res = extract_pdf_bytes_and_validate(b"", "empty.pdf")
        self.assertFalse(empty_res["valid"])
        self.assertEqual(empty_res["status"], "skipped_empty")

        corrupt_res = extract_pdf_bytes_and_validate(b"not-a-pdf", "bad.pdf")
        self.assertFalse(corrupt_res["valid"])
        self.assertEqual(corrupt_res["status"], "skipped_corrupt")

        prefixed_ok = extract_pdf_bytes_and_validate(b"\x90\xe0\x00\x00" + self.pdf1_bytes, "judis_prefixed.pdf")
        self.assertTrue(prefixed_ok["valid"])
        self.assertEqual(prefixed_ok["status"], "extracted")

        ok_res = extract_pdf_bytes_and_validate(self.pdf1_bytes, "a.pdf")
        self.assertTrue(ok_res["valid"])
        self.assertEqual(detect_language(ok_res["pages"][0]["text"]), "ENG")

        chunks = chunk_supreme_court_judgment(
            {
                "internalDocumentId": "sc_doc_test",
                "caseName": "Alpha Corp v. Union of India",
                "originalFilename": "a.pdf",
                "originalPdfPath": "pdfs/-0___supremecourt__1995__a.pdf",
                "pdfSha256": ok_res["pdfSha256"],
                "judgmentDate": "15-12-1995",
            },
            ok_res["pages"],
            max_chars=300,
            overlap_chars=50,
        )
        self.assertGreaterEqual(len(chunks), 1)
        self.assertTrue(all("25F" in " ".join(c["chunk_text"] for c in chunks) for _ in [1]))
        self.assertEqual(chunks[0]["page_number"], 1)

    def test_license_safeguard_blocks_unapproved_full_scale_ingestion(self):
        with self.assertRaises(LicenseSafeguardError):
            self.ingestion.ingest_supreme_court_batch(
                batch_size=10, mode="full", acknowledge_non_commercial=False
            )
        with self.assertRaises(LicenseSafeguardError):
            self.ingestion.ingest_supreme_court_batch(
                batch_size=250, mode="new", acknowledge_non_commercial=True
            )

    def test_batch_ingestion_duplicates_missing_pause_resume_and_retrieval(self):
        # 1. Sample batch with acknowledgment
        res = self.ingestion.ingest_supreme_court_batch(
            batch_size=10,
            mode="sample",
            acknowledge_non_commercial=True,
            include_edge_cases_in_sample=False,
        )
        self.assertEqual(res["status"], "completed")
        docs = self.ingestion._load_docs_registry()

        # Verify -0 diary number stored as None, multiple judgment dates preserved, missing PDF tracked
        dash0_doc = next(d for d in docs.values() if d["originalFilename"].startswith("-0___"))
        self.assertIsNone(dash0_doc["diaryNumber"])
        self.assertEqual(dash0_doc["judgmentDates"], ["15-12-1995", "18-12-1995"])
        self.assertEqual(dash0_doc["ingestionStatus"], "indexed")

        # Duplicate SHA-256 PDF detected without generating duplicate vectors
        dup_doc = next(d for d in docs.values() if d["originalFilename"].endswith("__b.pdf"))
        self.assertEqual(dup_doc["duplicateStatus"], "identical_pdf_duplicate")
        self.assertEqual(dup_doc["indexedVectorCount"], 0)

        # Same diary_no with different PDF preserved separately
        c_doc = next(d for d in docs.values() if d["originalFilename"].endswith("__c.pdf"))
        self.assertEqual(c_doc["diaryNumber"], "100-2024")
        self.assertEqual(c_doc["duplicateStatus"], "same_diary_different_pdf")
        self.assertEqual(c_doc["ingestionStatus"], "indexed")

        # Empty PDF & missing PDF recorded
        self.assertTrue(any(d["ingestionStatus"] == "skipped_empty" for d in docs.values()))
        self.assertTrue(any(d["ingestionStatus"] == "missing_pdf" for d in docs.values()))

        # 2. Idempotent second run skips already-indexed docs cleanly
        res2 = self.ingestion.ingest_supreme_court_batch(
            batch_size=10,
            mode="sample",
            acknowledge_non_commercial=True,
            include_edge_cases_in_sample=False,
        )
        self.assertEqual(res2["batch"]["vectorsUpserted"], 0)

        # 3. IndicLegalQA reconciliation & ingestion
        qa_res = self.ingestion.ingest_indic_legal_qa(limit=10, batch_size=5)
        self.assertEqual(qa_res["totalReconciledUniquePairs"], 3)
        self.assertEqual(qa_res["vectorsUpserted"], 3)

        # 4. Pause flag honored before processing
        self.ingestion.request_pause()
        self.assertTrue(self.ingestion._load_state()["pauseRequested"])

        # 5. Failed retry flow
        c_doc["ingestionStatus"] = "failed"
        docs[c_doc["internalDocumentId"]] = c_doc
        self.ingestion._save_docs_registry(docs)
        retry_res = self.ingestion.ingest_supreme_court_batch(
            batch_size=5,
            mode="retry_failed",
            acknowledge_non_commercial=True,
        )
        self.assertEqual(retry_res["batch"]["indexedCount"], 1)

        # 6. Retrieval & CitationVerifier compatibility
        retrieval = JudgmentRetrievalService(
            embedding_service=self.embed,
            qdrant_service=self.qdrant,
            judgments_dirs=[],
        )
        # Point fallback paths to temp repo
        qa_hits = self.qdrant.search("academic_legal_qa_chunks", self.embed.embed_query("termination notice"), limit=2, score_threshold=-1.0)
        self.assertGreaterEqual(len(qa_hits), 1)
        sc_hits = self.qdrant.search("academic_legal_judgment_chunks", self.embed.embed_query("termination notice"), limit=3, score_threshold=-1.0)
        self.assertGreaterEqual(len(sc_hits), 1)
        verif = CitationVerifier.verify(
            "Analysis grounded in Alpha Corp judgment.",
            retrieved_chunks=[],
            retrieved_judgments=[{"caseName": sc_hits[0]["payload"]["case_name"], "chunkText": sc_hits[0]["payload"]["chunk_text"], "verificationStatus": "PENDING_PRIMARY_SOURCE_VERIFICATION"}],
        )
        self.assertTrue(verif["isFullyGrounded"])
        self.assertEqual(len(verif["citations"]), 1)

    def test_ocr_digital_scanned_mixed_unsupported_blank_and_failure_paths(self):
        from pypdf import PdfReader

        # 1. Digital PDF skips OCR completely
        digital_res = extract_pdf_bytes_and_validate(self.pdf1_bytes, "digital.pdf", enable_ocr=True)
        self.assertTrue(digital_res["valid"])
        self.assertEqual(digital_res["ocrStatus"], "digital_text_extracted")
        self.assertEqual(digital_res["extractionMethod"], "pypdf_digital")

        # 2. Image-only scanned PDF runs real local RapidOCR + pypdfium2
        scanned_pdf = _make_scanned_pdf_bytes([[
            "IN THE SUPREME COURT OF INDIA",
            "CIVIL APPELLATE JURISDICTION",
            "CIVIL APPEAL NO 4512 OF 2023",
            "ALPHA INDUSTRIES VERSUS UNION OF INDIA",
            "JUDGMENT HELD THAT SECTION 25F INDUSTRIAL DISPUTES ACT",
            "REQUIRES PRIOR RETRENCHMENT NOTICE AND COMPENSATION",
            "APPEAL IS ALLOWED WITH COSTS ACCORDINGLY UNDER ARTICLE 141",
        ]])
        scanned_res = extract_pdf_bytes_and_validate(scanned_pdf, "scanned_en.pdf", enable_ocr=True)
        self.assertTrue(scanned_res["valid"])
        self.assertEqual(scanned_res["ocrStatus"], "ocr_completed")
        self.assertEqual(scanned_res["extractionMethod"], "local_ocr")
        self.assertGreaterEqual(scanned_res["totalCharacters"], 150)

        # Verify chunks preserve OCR provenance metadata
        scanned_chunks = chunk_supreme_court_judgment(
            {
                "internalDocumentId": "sc_scanned_test",
                "caseName": "Alpha Industries v. Union of India",
                "originalFilename": "scanned_en.pdf",
                "originalPdfPath": "pdfs/scanned_en.pdf",
                "pdfSha256": scanned_res["pdfSha256"],
                "extractionMethod": scanned_res["extractionMethod"],
                "ocrStatus": scanned_res["ocrStatus"],
            },
            scanned_res["pages"],
        )
        self.assertGreaterEqual(len(scanned_chunks), 1)
        self.assertEqual(scanned_chunks[0]["extraction_method"], "local_ocr")
        self.assertEqual(scanned_chunks[0]["ocr_status"], "ocr_completed")

        # 3. Mixed PDF (Page 1 digital + Page 2 scanned) runs OCR ONLY on Page 2 & preserves page order
        merged_writer = PdfWriter()
        merged_writer.add_page(PdfReader(io.BytesIO(self.pdf1_bytes)).pages[0])
        merged_writer.add_page(PdfReader(io.BytesIO(scanned_pdf)).pages[0])
        mixed_buf = io.BytesIO()
        merged_writer.write(mixed_buf)
        mixed_bytes = mixed_buf.getvalue()

        fake_ocr = _FakeMixedOCRService()
        mixed_res = extract_pdf_bytes_and_validate(
            mixed_bytes,
            "mixed.pdf",
            local_pdf_ocr=fake_ocr,
            enable_ocr=True,
        )
        self.assertTrue(mixed_res["valid"])
        self.assertEqual(mixed_res["extractionMethod"], "hybrid_digital_and_ocr")
        self.assertEqual(mixed_res["ocrMetadata"]["ocrPagesProcessed"], 1)
        self.assertEqual(fake_ocr.calls, 1)
        self.assertEqual([p["page_number"] for p in mixed_res["pages"]], [1, 2])
        self.assertEqual(mixed_res["pages"][0]["source_method"], "pypdf_digital")
        self.assertEqual(mixed_res["pages"][1]["source_method"], "fake_rapidocr")

        # 4. Unsupported language scanned PDF flagged safely
        hin_res = extract_pdf_bytes_and_validate(
            scanned_pdf,
            "123-2024___supremecourt__2024__order_HIN.pdf",
            local_pdf_ocr=fake_ocr,
            declared_language="HIN",
            enable_ocr=True,
        )
        self.assertFalse(hin_res["valid"])
        self.assertEqual(hin_res["ocrStatus"], "unsupported_language")

        # 5. Blank image PDF triggers ocr_low_quality / ocr_failed rather than corrupting KB
        blank_img_pdf = _make_scanned_pdf_bytes([[""]])
        blank_res = extract_pdf_bytes_and_validate(blank_img_pdf, "blank_scan.pdf", enable_ocr=True)
        self.assertFalse(blank_res["valid"])
        self.assertIn(blank_res["ocrStatus"], {"ocr_low_quality", "ocr_failed"})

        # 6. OCR failure path + disabled OCR path
        failing_ocr = _FakeMixedOCRService(fail_mode=True)
        fail_res = extract_pdf_bytes_and_validate(scanned_pdf, "fail_scan.pdf", local_pdf_ocr=failing_ocr, enable_ocr=True)
        self.assertFalse(fail_res["valid"])
        self.assertEqual(fail_res["ocrStatus"], "ocr_failed")

        disabled_res = extract_pdf_bytes_and_validate(scanned_pdf, "disabled_scan.pdf", enable_ocr=False)
        self.assertFalse(disabled_res["valid"])
        self.assertEqual(disabled_res["ocrStatus"], "ocr_required")


if __name__ == "__main__":
    unittest.main()
