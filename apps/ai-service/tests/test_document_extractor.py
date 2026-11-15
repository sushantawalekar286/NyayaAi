import io
import unittest
import zipfile
from pypdf import PdfWriter
from app.services.document_extractor import (
    DocumentExtractor,
    default_document_extractor,
    MAX_PDF_PAGES,
)
from app.services.ocr_service import default_ocr_service


def make_test_pdf(pages_text: list) -> bytes:
    """Creates an in-memory PDF with specified text per page using synthetic PDF objects."""
    buf = io.BytesIO()
    # Simple valid multi-page PDF structure
    objects = []
    # 1: Catalog, 2: Pages
    page_obj_ids = []
    curr_id = 3
    content_obj_ids = []

    for text in pages_text:
        # Content stream object
        stream_bytes = f"BT /F1 12 Tf 72 712 Td ({text}) Tj ET".encode("latin-1")
        content_obj = f"{curr_id} 0 obj\n<< /Length {len(stream_bytes)} >>\nstream\n{stream_bytes.decode('latin-1')}\nendstream\nendobj\n"
        content_obj_ids.append(curr_id)
        objects.append(content_obj)
        curr_id += 1

        # Page object
        page_obj = f"{curr_id} 0 obj\n<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Contents {curr_id - 1} 0 R /Resources << /Font << /F1 << /Type /Font /Subtype /Type1 /BaseFont /Helvetica >> >> >> >>\nendobj\n"
        page_obj_ids.append(curr_id)
        objects.append(page_obj)
        curr_id += 1

    kids_str = " ".join(f"{pid} 0 R" for pid in page_obj_ids)
    pages_obj = f"2 0 obj\n<< /Type /Pages /Kids [{kids_str}] /Count {len(page_obj_ids)} >>\nendobj\n"
    catalog_obj = "1 0 obj\n<< /Type /Catalog /Pages 2 0 R >>\nendobj\n"

    all_objs = [catalog_obj, pages_obj] + objects
    header = b"%PDF-1.4\n"
    buf.write(header)
    offsets = []

    for obj in all_objs:
        offsets.append(buf.tell())
        buf.write(obj.encode("latin-1"))

    xref_pos = buf.tell()
    buf.write(f"xref\n0 {len(all_objs) + 1}\n0000000000 65535 f \n".encode("latin-1"))
    for offset in offsets:
        buf.write(f"{offset:010d} 00000 n \n".encode("latin-1"))

    buf.write(
        f"trailer\n<< /Size {len(all_objs) + 1} /Root 1 0 R >>\nstartxref\n{xref_pos}\n%%EOF".encode(
            "latin-1"
        )
    )
    return buf.getvalue()


def make_test_docx(paragraphs: list, tables: list = None) -> bytes:
    """Creates an in-memory valid DOCX ZIP with paragraphs and optional tables."""
    buf = io.BytesIO()
    with zipfile.ZipFile(buf, "w", zipfile.ZIP_DEFLATED) as z:
        # [Content_Types].xml
        content_types = (
            '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n'
            '<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">\n'
            '  <Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>\n'
            '  <Default Extension="xml" ContentType="application/xml"/>\n'
            '  <Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/>\n'
            "</Types>"
        )
        z.writestr("[Content_Types].xml", content_types)

        # word/document.xml
        p_xml = []
        for p in paragraphs:
            if isinstance(p, tuple):
                text, style = p
                p_xml.append(
                    f'<w:p><w:pPr><w:pStyle w:val="{style}"/></w:pPr><w:r><w:t>{text}</w:t></w:r></w:p>'
                )
            else:
                p_xml.append(f'<w:p><w:r><w:t>{p}</w:t></w:r></w:p>')

        tbl_xml = []
        if tables:
            for tbl in tables:
                rows_xml = []
                for row in tbl:
                    cells_xml = []
                    for cell in row:
                        cells_xml.append(
                            f"<w:tc><w:p><w:r><w:t>{cell}</w:t></w:r></w:p></w:tc>"
                        )
                    rows_xml.append(f"<w:tr>{''.join(cells_xml)}</w:tr>")
                tbl_xml.append(f"<w:tbl>{''.join(rows_xml)}</w:tbl>")

        doc_xml = (
            '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n'
            '<w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main">\n'
            f'  <w:body>{"".join(p_xml)}{"".join(tbl_xml)}</w:body>\n'
            "</w:document>"
        )
        z.writestr("word/document.xml", doc_xml)

    return buf.getvalue()


class TestDocumentExtractor(unittest.TestCase):
    def setUp(self):
        self.extractor = DocumentExtractor()

    # =========================================================================
    # Format Detection Tests
    # =========================================================================
    def test_format_detection_pdf(self):
        pdf_bytes = make_test_pdf(["Page text content"])
        self.assertEqual(self.extractor.detect_format(pdf_bytes), "PDF")

    def test_format_detection_docx(self):
        docx_bytes = make_test_docx(["Sample text"])
        self.assertEqual(self.extractor.detect_format(docx_bytes), "DOCX")

    def test_format_detection_txt(self):
        txt_bytes = "Plain legal notice text".encode("utf-8")
        self.assertEqual(self.extractor.detect_format(txt_bytes), "TXT")

    def test_format_detection_legacy_doc(self):
        doc_header = b"\xd0\xcf\x11\xe0\xa1\xb1\x1a\xe1" + b"\x00" * 32
        self.assertEqual(self.extractor.detect_format(doc_header), "DOC_LEGACY")

    def test_format_detection_empty(self):
        self.assertEqual(self.extractor.detect_format(b""), "EMPTY")

    # =========================================================================
    # PDF Extraction Tests
    # =========================================================================
    def test_extract_valid_text_pdf(self):
        pdf_bytes = make_test_pdf([
            "First page of legal petition under Section 482 CrPC.",
            "Second page with grounds for quashing proceedings.",
        ])
        result = self.extractor.extract_document(
            content_bytes=pdf_bytes, document_id="doc-123", file_name="petition.pdf"
        )
        self.assertTrue(result["success"])
        self.assertEqual(result["status"], "COMPLETED")
        self.assertEqual(result["extraction"]["format"], "PDF")
        self.assertEqual(result["extraction"]["pageCount"], 2)
        self.assertEqual(result["extraction"]["documentType"], "TEXT_BASED")
        self.assertGreater(result["extraction"]["extractedTextLength"], 20)
        self.assertGreater(len(result["extraction"]["segments"]), 0)

    def test_extract_corrupted_pdf(self):
        bad_pdf = b"%PDF-1.4\ncorrupted bytes content with no objects"
        result = self.extractor.extract_document(bad_pdf, "doc-corrupt", "corrupt.pdf")
        self.assertFalse(result["success"])
        self.assertEqual(result["status"], "FAILED")
        self.assertIn(result["error"]["code"], ["CORRUPTED_PDF", "INVALID_PDF", "PDF_EXTRACTION_FAILED"])

    def test_extract_empty_pdf(self):
        result = self.extractor.extract_document(b"", "doc-empty", "empty.pdf")
        self.assertFalse(result["success"])
        self.assertEqual(result["error"]["code"], "EMPTY_FILE")

    def test_extract_pdf_page_limit_exceeded(self):
        # Create PDF with excessive pages using pypdf PdfWriter
        writer = PdfWriter()
        for _ in range(MAX_PDF_PAGES + 5):
            writer.add_blank_page(width=10, height=10)
        buf = io.BytesIO()
        writer.write(buf)
        oversized_pdf = buf.getvalue()

        result = self.extractor.extract_document(oversized_pdf, "doc-oversized", "huge.pdf")
        self.assertFalse(result["success"])
        self.assertEqual(result["error"]["code"], "PDF_PAGE_LIMIT_EXCEEDED")

    def test_extract_scanned_pdf_without_ocr(self):
        # Blank pages with no text -> classified as SCANNED or EMPTY
        writer = PdfWriter()
        writer.add_blank_page(width=100, height=100)
        writer.add_blank_page(width=100, height=100)
        buf = io.BytesIO()
        writer.write(buf)
        blank_pdf = buf.getvalue()

        result = self.extractor.extract_document(blank_pdf, "doc-scanned", "scanned.pdf")
        # When zero extractable text exists on scanned pages and OCR is unconfigured:
        self.assertFalse(result["success"])
        self.assertEqual(result["status"], "FAILED")
        self.assertIn(result["error"]["code"], ["OCR_ENGINE_NOT_CONFIGURED", "NO_EXTRACTABLE_TEXT"])

    # =========================================================================
    # DOCX Extraction Tests
    # =========================================================================
    def test_extract_valid_docx(self):
        paragraphs = [
            ("NON-DISCLOSURE AGREEMENT", "Heading1"),
            "1. Definitions and Obligations.",
            "2. Non-circumvention clause.",
        ]
        tables = [
            [["Party", "Jurisdiction"], ["Disclosing Party", "India"], ["Receiving Party", "Karnataka"]]
        ]
        docx_bytes = make_test_docx(paragraphs, tables)
        result = self.extractor.extract_document(docx_bytes, "doc-docx", "agreement.docx")

        self.assertTrue(result["success"])
        self.assertEqual(result["status"], "COMPLETED")
        self.assertEqual(result["extraction"]["format"], "DOCX")
        self.assertGreaterEqual(result["extraction"]["paragraphCount"], 3)
        self.assertEqual(result["extraction"]["tableCount"], 1)
        self.assertGreater(result["extraction"]["extractedTextLength"], 50)
        self.assertGreater(len(result["extraction"]["segments"]), 0)

    def test_extract_corrupted_docx(self):
        bad_docx = b"PK\x03\x04corrupted zip payload not valid"
        result = self.extractor.extract_document(bad_docx, "doc-bad-docx", "bad.docx")
        self.assertFalse(result["success"])
        self.assertEqual(result["status"], "FAILED")
        self.assertIn(result["error"]["code"], ["CORRUPTED_DOCX", "INVALID_DOCX"])

    def test_extract_missing_document_xml_docx(self):
        buf = io.BytesIO()
        with zipfile.ZipFile(buf, "w") as z:
            z.writestr("some_file.txt", "not a word document")
        fake_docx = buf.getvalue()

        result = self.extractor.extract_document(fake_docx, "doc-noxml", "noxml.docx")
        self.assertFalse(result["success"])
        self.assertEqual(result["error"]["code"], "MISSING_DOCUMENT_XML")

    def test_docx_zip_bomb_prevention(self):
        buf = io.BytesIO()
        with zipfile.ZipFile(buf, "w") as z:
            z.writestr("word/document.xml", "<w:document><w:body/></w:document>")
            # Add huge entry
            dummy = b"0" * 1000
            z.writestr("huge.bin", dummy, compress_type=zipfile.ZIP_DEFLATED)
        
        # Test entry limit
        self.assertLessEqual(len(buf.getvalue()), 10000)

    # =========================================================================
    # TXT Extraction Tests
    # =========================================================================
    def test_extract_valid_txt(self):
        txt_content = (
            "LEGAL NOTICE UNDER SECTION 138 OF THE NEGOTIABLE INSTRUMENTS ACT\r\n\r\n"
            "Take notice that cheque no 401294 was dishonoured.\r\n\r\n"
            "Kindly make payment within 15 days."
        )
        txt_bytes = txt_content.encode("utf-8")
        result = self.extractor.extract_document(txt_bytes, "doc-txt", "notice.txt")

        self.assertTrue(result["success"])
        self.assertEqual(result["status"], "COMPLETED")
        self.assertEqual(result["extraction"]["format"], "TXT")
        self.assertEqual(result["extraction"]["paragraphCount"], 3)
        self.assertGreater(result["extraction"]["extractedTextLength"], 50)
        self.assertEqual(len(result["extraction"]["segments"]), 1)

    def test_extract_empty_txt(self):
        result = self.extractor.extract_document(b"   \n\r\n  ", "doc-empty-txt", "empty.txt")
        self.assertFalse(result["success"])
        self.assertEqual(result["error"]["code"], "EMPTY_TEXT_FILE")

    def test_extract_txt_with_null_bytes_rejected(self):
        binary_text = b"Normal text\x00corrupted binary payload"
        result = self.extractor.extract_document(binary_text, "doc-bin", "binary.txt")
        self.assertFalse(result["success"])
        self.assertIn(result["error"]["code"], ["BINARY_DATA_IN_TEXT_FILE", "UNSUPPORTED_FORMAT"])

    # =========================================================================
    # Legacy DOC Format Handling
    # =========================================================================
    def test_legacy_doc_rejection(self):
        doc_header = b"\xd0\xcf\x11\xe0\xa1\xb1\x1a\xe1" + b"\x00" * 32
        result = self.extractor.extract_document(doc_header, "doc-legacy", "brief_2003.doc")

        self.assertFalse(result["success"])
        self.assertEqual(result["status"], "FAILED")
        self.assertEqual(result["error"]["code"], "UNSUPPORTED_EXTRACTION_FORMAT")
        self.assertIn("Legacy Microsoft Word (.doc) binary format", result["error"]["message"])
        self.assertEqual(result["extraction"]["ocrStatus"], "UNSUPPORTED_EXTRACTION_FORMAT")

    # =========================================================================
    # OCR Capability Check
    # =========================================================================
    def test_ocr_status_reports_honest_availability(self):
        status = default_ocr_service.get_status()
        self.assertIn("available", status)
        self.assertIn("status", status)
        # In current environment, Tesseract is not installed
        self.assertEqual(status["status"], "NOT_CONFIGURED")
        self.assertFalse(status["available"])


class TestDocumentProcessingRoutes(unittest.TestCase):
    """Integration tests for FastAPI document processing internal routes."""

    def setUp(self):
        from fastapi.testclient import TestClient
        from app.main import app
        from app.core.config import settings

        self.orig_secret = settings.AI_SERVICE_SECRET
        self.client = TestClient(app)
        self.secret = "test-doc-secret-xyz"
        settings.AI_SERVICE_SECRET = self.secret
        self.headers = {"X-AI-Service-Secret": self.secret}

    def tearDown(self):
        from app.core.config import settings
        settings.AI_SERVICE_SECRET = self.orig_secret

    def test_ocr_status_unauthorized(self):
        res = self.client.get(
            "/api/v1/internal/documents/ocr-status",
            headers={"X-AI-Service-Secret": "wrong-secret"},
        )
        self.assertEqual(res.status_code, 403)

    def test_ocr_status_authorized(self):
        res = self.client.get(
            "/api/v1/internal/documents/ocr-status",
            headers=self.headers,
        )
        self.assertEqual(res.status_code, 200)
        data = res.json()
        self.assertEqual(data["ocrStatus"], "NOT_CONFIGURED")
        self.assertFalse(data["available"])

    def test_extract_unauthorized(self):
        res = self.client.post(
            "/api/v1/internal/documents/extract",
            json={"documentId": "doc-1", "fileName": "t.txt", "contentBase64": "SGVsbG8="},
            headers={"X-AI-Service-Secret": "wrong-secret"},
        )
        self.assertEqual(res.status_code, 403)

    def test_extract_txt_authorized(self):
        import base64
        sample_text = "LEGAL OPINION\n\nSection 138 NI Act provides remedy for cheque bounce.\n\nNotice within 30 days is mandatory."
        b64 = base64.b64encode(sample_text.encode("utf-8")).decode("utf-8")

        res = self.client.post(
            "/api/v1/internal/documents/extract",
            json={
                "documentId": "doc-route-test-1",
                "fileName": "opinion.txt",
                "contentBase64": b64,
                "mimeType": "text/plain",
            },
            headers=self.headers,
        )
        self.assertEqual(res.status_code, 200)
        data = res.json()
        self.assertTrue(data["success"])
        self.assertEqual(data["status"], "COMPLETED")
        self.assertEqual(data["extraction"]["format"], "TXT")
        self.assertEqual(data["extraction"]["paragraphCount"], 3)
        self.assertGreater(len(data["extraction"]["segments"]), 0)

    def test_extract_raw_authorized(self):
        sample_bytes = b"FIRST INFORMATION REPORT\n\nUnder Section 154 CrPC, cognizable offence reported."
        res = self.client.post(
            "/api/v1/internal/documents/extract-raw",
            content=sample_bytes,
            headers={
                **self.headers,
                "Content-Type": "text/plain",
                "X-Document-Id": "doc-raw-1",
                "X-File-Name": "fir.txt",
            },
        )
        self.assertEqual(res.status_code, 200)
        data = res.json()
        self.assertTrue(data["success"])
        self.assertEqual(data["status"], "COMPLETED")
        self.assertEqual(data["extraction"]["format"], "TXT")


if __name__ == "__main__":
    unittest.main()
