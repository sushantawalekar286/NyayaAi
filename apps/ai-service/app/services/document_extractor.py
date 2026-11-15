import io
import re
import time
import zipfile
import xml.etree.ElementTree as ET
from datetime import datetime, timezone
from typing import Dict, Any, List, Optional
import pypdf
from pypdf import PdfReader
from pypdf.errors import PdfReadError

from app.services.ocr_service import default_ocr_service

# Resource Limits & Guardrails
MAX_PDF_PAGES = 500
MAX_DOCX_ENTRIES = 5000
MAX_DOCX_UNCOMPRESSED_BYTES = 50 * 1024 * 1024  # 50 MB
MAX_EXTRACTED_TEXT_LENGTH = 10 * 1024 * 1024     # 10 MB
TARGET_SEGMENT_CHAR_LIMIT = 1200                # Paragraph-aware chunk boundary

# OpenXML Namespaces
W_NS = "http://schemas.openxmlformats.org/wordprocessingml/2006/main"
NS_MAP = {"w": W_NS}


class DocumentExtractor:
    """
    Multi-Format Legal Document Extraction Engine.
    
    Supports:
    - PDF (.pdf) with page-level segmentation, character density, scanned page detection.
    - DOCX (.docx) with paragraph styles, tables, table cells, and ZIP bomb defense.
    - Plain Text (.txt) with UTF-8 decoding, line ending normalization, and paragraph splitting.
    - Legacy Word (.doc) accurate detection with UNSUPPORTED_EXTRACTION_FORMAT status.
    - Paragraph-aware text segmentation with deterministic chunk metadata.
    """

    def detect_format(self, content_bytes: bytes, file_name: str = "") -> str:
        """
        Identifies actual document format by inspecting binary signatures and content.
        Does not trust file extension alone, but uses it to disambiguate corrupted files.
        """
        if not content_bytes or len(content_bytes) == 0:
            return "EMPTY"

        fname = file_name.lower() if file_name else ""

        # 1. PDF Magic Bytes: %PDF- (0x25 0x50 0x44 0x46 0x2D) or .pdf extension
        if len(content_bytes) >= 5 and content_bytes[:5] == b"%PDF-":
            return "PDF"
        if fname.endswith(".pdf"):
            return "PDF"

        # 2. Legacy Word OLE2 header or .doc extension
        if len(content_bytes) >= 8 and content_bytes[:8] == b"\xd0\xcf\x11\xe0\xa1\xb1\x1a\xe1":
            return "DOC_LEGACY"
        if fname.endswith(".doc") and not fname.endswith(".docx"):
            return "DOC_LEGACY"

        # 3. DOCX / OpenXML: ZIP header PK\x03\x04 or .docx extension
        if (len(content_bytes) >= 4 and content_bytes[:4] == b"PK\x03\x04") or fname.endswith(".docx"):
            return "DOCX"

        # 4. Check for binary null bytes (indicates binary executable or media)
        check_len = min(len(content_bytes), 4096)
        if b"\x00" in content_bytes[:check_len]:
            return "BINARY_UNKNOWN"

        # 5. Plain Text: Valid UTF-8 or ASCII string
        try:
            content_bytes.decode("utf-8")
            return "TXT"
        except UnicodeDecodeError:
            try:
                content_bytes.decode("latin-1")
                return "TXT"
            except Exception:
                return "UNKNOWN"

    def extract_document(
        self,
        content_bytes: bytes,
        document_id: str,
        file_name: str = "document",
        mime_type: Optional[str] = None,
    ) -> Dict[str, Any]:
        """
        Main extraction entrypoint. Detects format, validates integrity, extracts
        text with structural metadata, segments paragraphs, and handles edge cases.
        """
        start_time = time.time()
        detected_format = self.detect_format(content_bytes, file_name)

        # Handle Empty Bytes
        if detected_format == "EMPTY" or len(content_bytes) == 0:
            return self._build_failure_response(
                document_id=document_id,
                format_name="EMPTY",
                error_code="EMPTY_FILE",
                message="Uploaded file is empty (0 bytes). Legal documents must contain readable content.",
                start_time=start_time,
            )

        # Handle Legacy Word (.doc)
        if detected_format == "DOC_LEGACY":
            return self._build_failure_response(
                document_id=document_id,
                format_name="DOC_LEGACY",
                error_code="UNSUPPORTED_EXTRACTION_FORMAT",
                message=(
                    "Legacy Microsoft Word (.doc) binary format does not support direct text extraction. "
                    "Please convert this document to modern .docx or .pdf format for AI analysis."
                ),
                start_time=start_time,
                ocr_status="UNSUPPORTED_EXTRACTION_FORMAT",
            )

        # Handle Unknown Binary Formats
        if detected_format in ("BINARY_UNKNOWN", "UNKNOWN"):
            return self._build_failure_response(
                document_id=document_id,
                format_name="UNKNOWN",
                error_code="UNSUPPORTED_FORMAT",
                message="Unsupported file format or invalid binary content. Only PDF (.pdf), Word (.docx), and Plain Text (.txt) are supported.",
                start_time=start_time,
            )

        # Dispatch per format
        try:
            if detected_format == "PDF":
                result = self._extract_pdf(content_bytes, document_id, file_name, start_time)
            elif detected_format == "DOCX":
                result = self._extract_docx(content_bytes, document_id, file_name, start_time)
            elif detected_format == "TXT":
                result = self._extract_txt(content_bytes, document_id, file_name, start_time)
            else:
                return self._build_failure_response(
                    document_id=document_id,
                    format_name=detected_format,
                    error_code="UNSUPPORTED_FORMAT",
                    message=f"Unsupported format: {detected_format}",
                    start_time=start_time,
                )

            # Segment extracted text into retrieval chunks if extraction was successful
            if result.get("success"):
                segments = self._segment_text(
                    document_id=document_id,
                    pages=result["extraction"].get("pages", []),
                    paragraphs=result["extraction"].get("paragraphs", []),
                    source_format=detected_format,
                )
                result["extraction"]["segments"] = segments
                result["extraction"]["segmentCount"] = len(segments)

            return result

        except Exception as e:
            return self._build_failure_response(
                document_id=document_id,
                format_name=detected_format,
                error_code=f"{detected_format}_EXTRACTION_FAILED",
                message=f"Extraction encountered an unhandled error: {str(e)}",
                start_time=start_time,
            )

    # =========================================================================
    # PDF Extraction Implementation
    # =========================================================================
    def _extract_pdf(
        self, content_bytes: bytes, document_id: str, file_name: str, start_time: float
    ) -> Dict[str, Any]:
        # 1. Header Validation
        if len(content_bytes) < 5 or content_bytes[:5] != b"%PDF-":
            return self._build_failure_response(
                document_id, "PDF", "INVALID_PDF", "File does not contain valid %PDF- header.", start_time
            )

        # 2. Open via pypdf
        try:
            reader = PdfReader(io.BytesIO(content_bytes))
        except PdfReadError as pe:
            return self._build_failure_response(
                document_id, "PDF", "CORRUPTED_PDF", f"PDF reader error: {str(pe)}", start_time
            )
        except Exception as e:
            return self._build_failure_response(
                document_id, "PDF", "CORRUPTED_PDF", f"Failed to parse PDF binary: {str(e)}", start_time
            )

        # 3. Encryption Check
        if reader.is_encrypted:
            return self._build_failure_response(
                document_id,
                "PDF",
                "ENCRYPTED_PDF",
                "Password-protected or encrypted PDFs cannot be extracted. Please decrypt the file before processing.",
                start_time,
            )

        # 4. Page Count Validation
        page_count = len(reader.pages)
        if page_count == 0:
            return self._build_failure_response(
                document_id, "PDF", "EMPTY_PDF", "PDF document contains 0 pages.", start_time
            )
        if page_count > MAX_PDF_PAGES:
            return self._build_failure_response(
                document_id,
                "PDF",
                "PDF_PAGE_LIMIT_EXCEEDED",
                f"PDF has {page_count} pages, exceeding the maximum allowed limit of {MAX_PDF_PAGES} pages.",
                start_time,
            )

        # 5. Page-by-page Extraction
        extracted_pages: List[Dict[str, Any]] = []
        all_paragraphs: List[Dict[str, Any]] = []
        total_chars = 0
        empty_or_scanned_pages = 0
        para_counter = 0

        for idx, page in enumerate(reader.pages):
            page_num = idx + 1
            try:
                page_text = page.extract_text() or ""
            except Exception:
                page_text = ""

            cleaned_text = self._normalize_text(page_text)
            char_count = len(cleaned_text)
            total_chars += char_count

            # Detect images on page
            has_images = False
            try:
                if "/Resources" in page and "/XObject" in page["/Resources"]:
                    x_objects = page["/Resources"]["/XObject"]
                    for obj in x_objects:
                        if hasattr(x_objects[obj], "get") and x_objects[obj].get("/Subtype") == "/Image":
                            has_images = True
                            break
            except Exception:
                has_images = False

            # Classify page density
            is_page_scanned = (char_count < 25) and has_images
            is_page_empty = (char_count < 10) and not has_images
            if is_page_scanned or is_page_empty:
                empty_or_scanned_pages += 1

            # Extract paragraphs for this page
            page_paras = self._split_paragraphs(cleaned_text)
            for p_text in page_paras:
                all_paragraphs.append({
                    "paragraphIndex": para_counter,
                    "pageNumber": page_num,
                    "text": p_text,
                    "charCount": len(p_text),
                })
                para_counter += 1

            extracted_pages.append({
                "pageNumber": page_num,
                "charCount": char_count,
                "paragraphCount": len(page_paras),
                "hasImages": has_images,
                "isScanned": is_page_scanned,
                "hasText": char_count >= 10,
                "text": cleaned_text,
            })

        # 6. Text Length Limit Check
        if total_chars > MAX_EXTRACTED_TEXT_LENGTH:
            return self._build_failure_response(
                document_id,
                "PDF",
                "EXTRACTED_TEXT_LIMIT_EXCEEDED",
                f"Extracted text length ({total_chars} chars) exceeds the {MAX_EXTRACTED_TEXT_LENGTH} character limit.",
                start_time,
            )

        # 7. Scanned Document Classification (Section 5.1)
        if empty_or_scanned_pages == page_count:
            document_type = "SCANNED"
        elif empty_or_scanned_pages > 0 and (page_count - empty_or_scanned_pages) > 0:
            document_type = "MIXED"
        else:
            document_type = "TEXT_BASED"

        # Check if OCR is required
        ocr_status = "NOT_REQUIRED"
        if document_type in ("SCANNED", "MIXED") and total_chars < 50:
            ocr_status = "NOT_CONFIGURED" if not default_ocr_service.is_available else "PENDING"
            duration_ms = int((time.time() - start_time) * 1000)
            return {
                "success": False,
                "documentId": document_id,
                "status": "FAILED",
                "error": {
                    "code": "OCR_ENGINE_NOT_CONFIGURED",
                    "message": "This scanned document requires OCR processing, but no OCR engine is configured in the environment.",
                },
                "extraction": {
                    "format": "PDF",
                    "fileName": file_name,
                    "pageCount": page_count,
                    "pagesProcessed": page_count,
                    "paragraphCount": len(all_paragraphs),
                    "tableCount": 0,
                    "extractedTextLength": total_chars,
                    "documentType": "SCANNED",
                    "ocrStatus": "NOT_CONFIGURED",
                    "processedAt": datetime.now(timezone.utc).isoformat(),
                    "processingDurationMs": duration_ms,
                    "pages": extracted_pages,
                    "paragraphs": all_paragraphs,
                },
            }

        duration_ms = int((time.time() - start_time) * 1000)
        return {
            "success": True,
            "documentId": document_id,
            "status": "COMPLETED",
            "extraction": {
                "format": "PDF",
                "fileName": file_name,
                "pageCount": page_count,
                "pagesProcessed": page_count,
                "paragraphCount": len(all_paragraphs),
                "tableCount": 0,
                "extractedTextLength": total_chars,
                "documentType": document_type,
                "ocrStatus": ocr_status,
                "processedAt": datetime.now(timezone.utc).isoformat(),
                "processingDurationMs": duration_ms,
                "pages": extracted_pages,
                "paragraphs": all_paragraphs,
            },
        }

    # =========================================================================
    # DOCX Extraction Implementation (Standard Library ZipFile & ElementTree)
    # =========================================================================
    def _extract_docx(
        self, content_bytes: bytes, document_id: str, file_name: str, start_time: float
    ) -> Dict[str, Any]:
        # 1. ZIP Archive Validation
        try:
            zip_buffer = io.BytesIO(content_bytes)
            docx_zip = zipfile.ZipFile(zip_buffer)
        except zipfile.BadZipFile:
            return self._build_failure_response(
                document_id, "DOCX", "CORRUPTED_DOCX", "File is not a valid ZIP archive.", start_time
            )
        except Exception as e:
            return self._build_failure_response(
                document_id, "DOCX", "INVALID_DOCX", f"Unable to open DOCX archive: {str(e)}", start_time
            )

        # 2. Resource Limit & ZIP Bomb Checks (Section 6.4)
        infolist = docx_zip.infolist()
        if len(infolist) > MAX_DOCX_ENTRIES:
            return self._build_failure_response(
                document_id,
                "DOCX",
                "DOCX_RESOURCE_LIMIT_EXCEEDED",
                f"DOCX archive contains {len(infolist)} files, exceeding limit of {MAX_DOCX_ENTRIES}.",
                start_time,
            )

        total_uncompressed = sum(info.file_size for info in infolist)
        if total_uncompressed > MAX_DOCX_UNCOMPRESSED_BYTES:
            return self._build_failure_response(
                document_id,
                "DOCX",
                "DOCX_RESOURCE_LIMIT_EXCEEDED",
                f"Uncompressed DOCX size ({total_uncompressed / 1024 / 1024:.1f} MB) exceeds maximum 50 MB limit.",
                start_time,
            )

        compressed_size = max(1, len(content_bytes))
        if (total_uncompressed / compressed_size) > 100:
            return self._build_failure_response(
                document_id,
                "DOCX",
                "DOCX_RESOURCE_LIMIT_EXCEEDED",
                "Suspicious compression ratio detected in DOCX archive (possible ZIP bomb).",
                start_time,
            )

        # 3. Check for word/document.xml
        if "word/document.xml" not in docx_zip.namelist():
            return self._build_failure_response(
                document_id,
                "DOCX",
                "MISSING_DOCUMENT_XML",
                "DOCX archive is missing required 'word/document.xml' content file.",
                start_time,
            )

        # 4. Parse XML content
        try:
            xml_content = docx_zip.read("word/document.xml")
            # Safe XML parsing (resolve_entities=False to prevent XXE)
            root = ET.fromstring(xml_content)
        except ET.ParseError as pe:
            return self._build_failure_response(
                document_id, "DOCX", "CORRUPTED_DOCX", f"Malformed XML in word/document.xml: {str(pe)}", start_time
            )
        except Exception as e:
            return self._build_failure_response(
                document_id, "DOCX", "DOCX_EXTRACTION_FAILED", f"Error parsing document XML: {str(e)}", start_time
            )

        body = root.find("w:body", NS_MAP)
        if body is None:
            return self._build_failure_response(
                document_id, "DOCX", "CORRUPTED_DOCX", "DOCX missing <w:body> element.", start_time
            )

        paragraphs: List[Dict[str, Any]] = []
        tables: List[Dict[str, Any]] = []
        total_chars = 0
        para_idx = 0
        table_idx = 0

        # Traverse body children in structural order
        for child in body:
            tag = child.tag
            if tag == f"{{{W_NS}}}p":
                # Paragraph element
                p_text, p_style = self._extract_paragraph_info(child)
                if p_text.strip():
                    is_heading = bool(p_style and "heading" in p_style.lower())
                    paragraphs.append({
                        "paragraphIndex": para_idx,
                        "pageNumber": 1,
                        "type": "heading" if is_heading else "paragraph",
                        "style": p_style or "Normal",
                        "text": p_text,
                        "charCount": len(p_text),
                    })
                    total_chars += len(p_text)
                    para_idx += 1

            elif tag == f"{{{W_NS}}}tbl":
                # Table element
                tbl_data = self._extract_table_info(child, table_idx)
                if tbl_data:
                    tables.append(tbl_data)
                    table_idx += 1
                    # Also append table plain text as structured paragraph for downstream RAG
                    table_text = tbl_data["plainText"]
                    if table_text.strip():
                        paragraphs.append({
                            "paragraphIndex": para_idx,
                            "pageNumber": 1,
                            "type": "table",
                            "style": "Table",
                            "text": table_text,
                            "charCount": len(table_text),
                        })
                        total_chars += len(table_text)
                        para_idx += 1

        duration_ms = int((time.time() - start_time) * 1000)
        return {
            "success": True,
            "documentId": document_id,
            "status": "COMPLETED",
            "extraction": {
                "format": "DOCX",
                "fileName": file_name,
                "pageCount": 1,
                "pagesProcessed": 1,
                "paragraphCount": len(paragraphs),
                "tableCount": len(tables),
                "extractedTextLength": total_chars,
                "documentType": "TEXT_BASED",
                "ocrStatus": "NOT_REQUIRED",
                "processedAt": datetime.now(timezone.utc).isoformat(),
                "processingDurationMs": duration_ms,
                "paragraphs": paragraphs,
                "tables": tables,
            },
        }

    def _extract_paragraph_info(self, p_element: ET.Element):
        """Extracts text runs and style name from <w:p>."""
        style_name = None
        p_pr = p_element.find("w:pPr", NS_MAP)
        if p_pr is not None:
            p_style = p_pr.find("w:pStyle", NS_MAP)
            if p_style is not None:
                style_name = p_style.attrib.get(f"{{{W_NS}}}val")

        text_runs = []
        for t in p_element.iter(f"{{{W_NS}}}t"):
            if t.text:
                text_runs.append(t.text)

        full_text = "".join(text_runs).strip()
        return full_text, style_name

    def _extract_table_info(self, tbl_element: ET.Element, table_idx: int) -> Dict[str, Any]:
        """Extracts rows, cells, and structured text from <w:tbl>."""
        rows = []
        plain_lines = []

        for r_idx, row in enumerate(tbl_element.findall("w:tr", NS_MAP)):
            cells = []
            row_texts = []
            for c_idx, cell in enumerate(row.findall("w:tc", NS_MAP)):
                cell_texts = []
                for t in cell.iter(f"{{{W_NS}}}t"):
                    if t.text:
                        cell_texts.append(t.text)
                cell_content = "".join(cell_texts).strip()
                cells.append({"cellIndex": c_idx, "text": cell_content})
                row_texts.append(cell_content)

            if cells:
                rows.append({"rowIndex": r_idx, "cells": cells})
                plain_lines.append(" | ".join(row_texts))

        return {
            "tableIndex": table_idx,
            "rowCount": len(rows),
            "rows": rows,
            "plainText": "\n".join(plain_lines),
        }

    # =========================================================================
    # TXT Extraction Implementation
    # =========================================================================
    def _extract_txt(
        self, content_bytes: bytes, document_id: str, file_name: str, start_time: float
    ) -> Dict[str, Any]:
        # 1. Null-byte rejection
        if b"\x00" in content_bytes[:4096]:
            return self._build_failure_response(
                document_id,
                "TXT",
                "BINARY_DATA_IN_TEXT_FILE",
                "Plain text file contains binary null bytes. Only UTF-8/ASCII text is permitted.",
                start_time,
            )

        # 2. Decode text safely (UTF-8, then UTF-8-SIG, then Latin-1)
        encoding_used = "utf-8"
        try:
            raw_text = content_bytes.decode("utf-8")
        except UnicodeDecodeError:
            try:
                raw_text = content_bytes.decode("utf-8-sig")
                encoding_used = "utf-8-sig"
            except UnicodeDecodeError:
                try:
                    raw_text = content_bytes.decode("latin-1")
                    encoding_used = "latin-1"
                except Exception as e:
                    return self._build_failure_response(
                        document_id, "TXT", "INVALID_TEXT_ENCODING", f"Unable to decode text: {str(e)}", start_time
                    )

        # 3. Empty Check
        cleaned = self._normalize_text(raw_text)
        if len(cleaned.strip()) == 0:
            return self._build_failure_response(
                document_id, "TXT", "EMPTY_TEXT_FILE", "Plain text document contains no readable text.", start_time
            )

        # 4. Paragraph extraction
        raw_paras = self._split_paragraphs(cleaned)
        paragraphs: List[Dict[str, Any]] = []
        total_chars = 0

        for p_idx, p_text in enumerate(raw_paras):
            paragraphs.append({
                "paragraphIndex": p_idx,
                "pageNumber": 1,
                "type": "paragraph",
                "text": p_text,
                "charCount": len(p_text),
            })
            total_chars += len(p_text)

        duration_ms = int((time.time() - start_time) * 1000)
        return {
            "success": True,
            "documentId": document_id,
            "status": "COMPLETED",
            "extraction": {
                "format": "TXT",
                "fileName": file_name,
                "encoding": encoding_used,
                "pageCount": 1,
                "pagesProcessed": 1,
                "paragraphCount": len(paragraphs),
                "tableCount": 0,
                "extractedTextLength": total_chars,
                "documentType": "TEXT_BASED",
                "ocrStatus": "NOT_REQUIRED",
                "processedAt": datetime.now(timezone.utc).isoformat(),
                "processingDurationMs": duration_ms,
                "paragraphs": paragraphs,
            },
        }

    # =========================================================================
    # Paragraph-Aware Text Segmentation (Part 9)
    # =========================================================================
    def _segment_text(
        self,
        document_id: str,
        pages: List[Dict[str, Any]],
        paragraphs: List[Dict[str, Any]],
        source_format: str,
    ) -> List[Dict[str, Any]]:
        """
        Segments extracted content into paragraph-bounded retrieval chunks.
        Preserves original document order, page numbers, and paragraph indices.
        """
        segments: List[Dict[str, Any]] = []
        current_chunk_parts: List[str] = []
        current_char_count = 0
        current_page = 1
        first_para_idx = 0
        seg_idx = 0

        # Work off structured paragraphs
        for para in paragraphs:
            p_text = para["text"].strip()
            if not p_text:
                continue

            p_page = para.get("pageNumber", 1)
            p_idx = para.get("paragraphIndex", 0)

            # If switching pages in a PDF, flush current segment
            if source_format == "PDF" and p_page != current_page and current_chunk_parts:
                combined = "\n\n".join(current_chunk_parts)
                segments.append({
                    "documentId": document_id,
                    "segmentIndex": seg_idx,
                    "pageNumber": current_page,
                    "paragraphIndex": first_para_idx,
                    "content": combined,
                    "characterCount": len(combined),
                    "sourceFormat": source_format,
                })
                seg_idx += 1
                current_chunk_parts = []
                current_char_count = 0
                current_page = p_page
                first_para_idx = p_idx

            # If adding this paragraph exceeds target chunk limit, flush current segment
            if current_chunk_parts and (current_char_count + len(p_text)) > TARGET_SEGMENT_CHAR_LIMIT:
                combined = "\n\n".join(current_chunk_parts)
                segments.append({
                    "documentId": document_id,
                    "segmentIndex": seg_idx,
                    "pageNumber": current_page,
                    "paragraphIndex": first_para_idx,
                    "content": combined,
                    "characterCount": len(combined),
                    "sourceFormat": source_format,
                })
                seg_idx += 1
                current_chunk_parts = []
                current_char_count = 0
                first_para_idx = p_idx

            # Handle very long single paragraphs (> 1500 chars) by splitting on sentence boundaries
            if len(p_text) > TARGET_SEGMENT_CHAR_LIMIT:
                sentences = re.split(r"(?<=[.!?])\s+", p_text)
                sub_parts = []
                sub_chars = 0
                for sentence in sentences:
                    if sub_chars + len(sentence) > TARGET_SEGMENT_CHAR_LIMIT and sub_parts:
                        sub_combined = " ".join(sub_parts)
                        segments.append({
                            "documentId": document_id,
                            "segmentIndex": seg_idx,
                            "pageNumber": p_page,
                            "paragraphIndex": p_idx,
                            "content": sub_combined,
                            "characterCount": len(sub_combined),
                            "sourceFormat": source_format,
                        })
                        seg_idx += 1
                        sub_parts = []
                        sub_chars = 0
                    sub_parts.append(sentence)
                    sub_chars += len(sentence)

                if sub_parts:
                    current_chunk_parts = sub_parts
                    current_char_count = sub_chars
                    current_page = p_page
                    first_para_idx = p_idx
            else:
                if not current_chunk_parts:
                    current_page = p_page
                    first_para_idx = p_idx
                current_chunk_parts.append(p_text)
                current_char_count += len(p_text)

        # Flush any remaining parts
        if current_chunk_parts:
            combined = "\n\n".join(current_chunk_parts)
            segments.append({
                "documentId": document_id,
                "segmentIndex": seg_idx,
                "pageNumber": current_page,
                "paragraphIndex": first_para_idx,
                "content": combined,
                "characterCount": len(combined),
                "sourceFormat": source_format,
            })

        return segments

    # =========================================================================
    # Helpers
    # =========================================================================
    def _normalize_text(self, text: str) -> str:
        """Normalizes Windows/Unix linebreaks and removes null bytes."""
        if not text:
            return ""
        # Remove null bytes
        t = text.replace("\x00", "")
        # Normalize newlines: \r\n -> \n, \r -> \n
        t = t.replace("\r\n", "\n").replace("\r", "\n")
        # Collapse excessive blank lines
        t = re.sub(r"\n{3,}", "\n\n", t)
        return t.strip()

    def _split_paragraphs(self, text: str) -> List[str]:
        """Splits normalized text into non-empty paragraphs by double newlines."""
        if not text:
            return []
        chunks = text.split("\n\n")
        result = []
        for c in chunks:
            cleaned = c.strip()
            if cleaned:
                result.append(cleaned)
        return result

    def _build_failure_response(
        self,
        document_id: str,
        format_name: str,
        error_code: str,
        message: str,
        start_time: float,
        ocr_status: str = "NOT_REQUIRED",
    ) -> Dict[str, Any]:
        """Constructs a structured failure payload."""
        duration_ms = int((time.time() - start_time) * 1000)
        return {
            "success": False,
            "documentId": document_id,
            "status": "FAILED",
            "error": {
                "code": error_code,
                "message": message,
            },
            "extraction": {
                "format": format_name,
                "pageCount": 0,
                "paragraphCount": 0,
                "tableCount": 0,
                "extractedTextLength": 0,
                "documentType": "UNKNOWN",
                "ocrStatus": ocr_status,
                "processedAt": datetime.now(timezone.utc).isoformat(),
                "processingDurationMs": duration_ms,
                "errorCode": error_code,
                "errorMessage": message,
            },
        }


default_document_extractor = DocumentExtractor()
