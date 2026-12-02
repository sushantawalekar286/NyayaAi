import hashlib
import io
import os
import re
import threading
from datetime import datetime, timezone
from typing import Any, Dict, List, Optional, Tuple

from pypdf import PdfReader

from app.services.ocr_service import (
    LocalPDFOCRService,
    OCRService,
    default_local_pdf_ocr_service,
)
from app.services.text_cleaner import clean_page_text

_PDFIUM_LOCK = threading.Lock()


JUDIS_BANNER_RE = re.compile(
    r"^\s*(?:https?://judis\.nic\.in\s+supreme\s+court\s+of\s+india\s+page\s+\d+\s+of\s+\d+|"
    r"digitally\s+signed\s+by.*|"
    r"signature\s+not\s+verified.*|"
    r"reason:\s*i\s+am\s+the\s+author.*)\s*$",
    re.IGNORECASE | re.MULTILINE,
)

SECTION_MARKER_PATTERNS: List[Tuple[str, re.Pattern[str]]] = [
    ("CASE_HEADER", re.compile(r"^\s*(?:REPORTABLE|NON-REPORTABLE|IN THE SUPREME COURT OF INDIA)\b", re.IGNORECASE)),
    ("HEADNOTE", re.compile(r"^\s*(?:HEADNOTE|ACT)\s*:\s*$", re.IGNORECASE)),
    ("FACTS", re.compile(r"^\s*(?:FACTUAL\s+BACKGROUND|BACKGROUND|BRIEF\s+FACTS|FACTS\s+OF\s+THE\s+CASE)\b", re.IGNORECASE)),
    ("ISSUES", re.compile(r"^\s*(?:ISSUES?\s+FOR\s+DETERMINATION|QUESTIONS?\s+OF\s+LAW|POINTS?\s+FOR\s+CONSIDERATION)\b", re.IGNORECASE)),
    ("ARGUMENTS", re.compile(r"^\s*(?:SUBMISSIONS|ARGUMENTS|CONTENTIONS\s+OF)\b", re.IGNORECASE)),
    ("PROVISIONS", re.compile(r"^\s*(?:RELEVANT\s+(?:STATUTORY\s+)?PROVISIONS|STATUTORY\s+FRAMEWORK)\b", re.IGNORECASE)),
    ("ANALYSIS_AND_REASONING", re.compile(r"^\s*(?:J\s*U\s*D\s*G\s*M\s*E\s*N\s*T|JUDGMENT|ANALYSIS|REASONING|COURT'?S\s+OBSERVATIONS|DISCUSSION)\s*:?\s*$", re.IGNORECASE)),
    ("CONCLUSION_AND_ORDER", re.compile(r"^\s*(?:CONCLUSION|ORDER|DIRECTIONS|RELIEF)\s*:?\s*$", re.IGNORECASE)),
]

NEUTRAL_CIT_RE = re.compile(r"\b((?:19|20)\d{2}\s+INSC\s+\d+)\b", re.IGNORECASE)
AIR_CIT_RE = re.compile(r"\b((?:19|20)\d{2}\s+AIR\s+\d+|AIR\s+(?:19|20)\d{2}\s+SC\s+\d+)\b", re.IGNORECASE)
SCC_CIT_RE = re.compile(r"\b(\(?\s*(?:19|20)\d{2}\s*\)?\s*\d*\s*SCC\s*(?:\(\d+\))?\s*\d+)\b", re.IGNORECASE)
DATE_HEADER_RE = re.compile(r"DATE\s+OF\s+JUDGMENT\s*:?\s*(\d{2}/\d{2}/\d{4}|\d{1,2}-\w{3}-\d{4})", re.IGNORECASE)

SCRIPT_RANGES: List[Tuple[str, Tuple[int, int]]] = [
    ("HIN", (0x0900, 0x097F)),
    ("BEN", (0x0980, 0x09FF)),
    ("PUN", (0x0A00, 0x0A7F)),
    ("GUJ", (0x0A80, 0x0AFF)),
    ("ORI", (0x0B00, 0x0B7F)),
    ("TAM", (0x0B80, 0x0BFF)),
    ("TEL", (0x0C00, 0x0C7F)),
    ("KAN", (0x0C80, 0x0CFF)),
    ("MAL", (0x0D00, 0x0D7F)),
    ("URD", (0x0600, 0x06FF)),
]


def detect_language(text: str, declared_language: Optional[str] = None, filename: str = "") -> str:
    declared = (declared_language or "").strip().upper()
    if declared:
        return declared
    suffix_match = re.search(r"_([A-Z]{3})\.pdf$", filename, re.IGNORECASE)
    if suffix_match:
        return suffix_match.group(1).upper()
    if not text:
        return "UNKNOWN"

    sample = text[:5000]
    counts: Dict[str, int] = {}
    latin_count = 0
    for ch in sample:
        code = ord(ch)
        if 0x0041 <= code <= 0x007A:
            latin_count += 1
            continue
        for lang, (lo, hi) in SCRIPT_RANGES:
            if lo <= code <= hi:
                counts[lang] = counts.get(lang, 0) + 1
                break
    if counts:
        top_lang, top_cnt = max(counts.items(), key=lambda kv: kv[1])
        if top_cnt >= 20 and top_cnt > latin_count * 0.25:
            return top_lang
    if latin_count >= 20:
        return "ENG"
    return "UNKNOWN"


def _has_garbled_font_encoding(text: str) -> bool:
    if not text:
        return False
    total = len(text)
    if total < 30:
        return False
    bad = sum(
        1 for ch in text
        if (ord(ch) < 32 and ch not in ("\n", "\r", "\t")) or ch == "\ufffd"
    )
    return (bad / total) > 0.015


def _clean_sc_page_text(raw_text: str, page_number: int) -> str:
    stripped = JUDIS_BANNER_RE.sub("", raw_text or "")
    return clean_page_text(stripped, page_number)


def _alnum_ratio(text: str) -> float:
    if not text:
        return 0.0
    non_ws = [c for c in text if not c.isspace()]
    if not non_ws:
        return 0.0
    alnum = sum(1 for c in non_ws if c.isalnum())
    return alnum / len(non_ws)


def _assess_ocr_quality(
    pages: List[Dict[str, Any]],
    ocr_page_numbers: List[int],
    ocr_errors: List[str],
    expected_page_count: int,
) -> Dict[str, Any]:
    """Evaluates OCR output quality across density, garbling, duplicates, and page ordering."""
    page_nums = [p.get("page_number") for p in pages]
    ordering_valid = page_nums == list(range(1, expected_page_count + 1))

    ocr_pages = [p for p in pages if p.get("page_number") in set(ocr_page_numbers)]
    ocr_texts = [p.get("text", "").strip() for p in ocr_pages]
    total_ocr_chars = sum(len(t) for t in ocr_texts)
    non_empty_ocr = [t for t in ocr_texts if len(t) > 0]
    avg_ocr_chars = total_ocr_chars / max(1, len(ocr_pages))
    combined_ocr_text = "\n".join(non_empty_ocr)
    alnum = _alnum_ratio(combined_ocr_text)
    garbled = _has_garbled_font_encoding(combined_ocr_text)

    normalized_non_empty = [re.sub(r"\s+", " ", t.lower()) for t in non_empty_ocr if len(t) >= 20]
    duplicate_pages = max(0, len(normalized_non_empty) - len(set(normalized_non_empty)))
    duplicate_ratio = duplicate_pages / max(1, len(normalized_non_empty)) if len(normalized_non_empty) >= 2 else 0.0

    indicators: List[str] = []
    if not ordering_valid:
        indicators.append("page_ordering_mismatch")
    if ocr_errors:
        indicators.append(f"ocr_errors:{len(ocr_errors)}")
    if total_ocr_chars == 0:
        indicators.append("empty_ocr_output")
    elif avg_ocr_chars < 80:
        indicators.append("very_low_text_density")
    if combined_ocr_text and alnum < 0.45:
        indicators.append("low_alphanumeric_ratio")
    if garbled:
        indicators.append("garbled_characters")
    if duplicate_ratio > 0.5:
        indicators.append("duplicate_page_content")

    # Compute bounded quality score
    score = 1.0
    if total_ocr_chars == 0:
        score = 0.0
    else:
        if avg_ocr_chars < 80:
            score -= 0.35
        if alnum < 0.45:
            score -= 0.35
        if garbled:
            score -= 0.3
        if duplicate_ratio > 0.5:
            score -= 0.25
        if ocr_errors:
            score -= min(0.4, 0.1 * len(ocr_errors))
        if not ordering_valid:
            score -= 0.3
    score = round(max(0.0, min(1.0, score)), 3)

    if total_ocr_chars == 0 or (len(ocr_errors) == len(ocr_page_numbers) and ocr_page_numbers):
        ocr_status = "ocr_failed"
    elif (
        avg_ocr_chars < 80
        or alnum < 0.45
        or garbled
        or duplicate_ratio > 0.5
        or not ordering_valid
    ):
        ocr_status = "ocr_low_quality"
    else:
        ocr_status = "ocr_completed"

    return {
        "ocrStatus": ocr_status,
        "qualityScore": score,
        "qualityIndicators": indicators,
        "avgCharsPerOcrPage": round(avg_ocr_chars, 2),
        "alphanumericRatio": round(alnum, 3),
        "duplicateOcrPages": duplicate_pages,
        "pageOrderingValid": ordering_valid,
    }


def extract_pdf_bytes_and_validate(
    pdf_bytes: bytes,
    source_name: str,
    ocr_service: Optional[OCRService] = None,
    local_pdf_ocr: Optional[LocalPDFOCRService] = None,
    declared_language: Optional[str] = None,
    enable_ocr: bool = True,
) -> Dict[str, Any]:
    """
    Validates raw PDF bytes (1 document at a time), computes SHA-256, extracts digital text per page,
    selectively renders and OCRs only pages needing OCR (when language is supported), validates quality,
    and returns normalized page-ordered content and structured OCR status/metadata.
    """
    now_iso = datetime.now(timezone.utc).isoformat()
    file_size = len(pdf_bytes)
    if file_size == 0:
        return {
            "valid": False,
            "status": "skipped_empty",
            "ocrStatus": "not_applicable",
            "extractionMethod": "none",
            "error": "PDF file is empty (0 bytes).",
            "fileSizeBytes": 0,
            "pdfSha256": hashlib.sha256(b"").hexdigest(),
        }

    sha256 = hashlib.sha256(pdf_bytes).hexdigest()
    header_offset = pdf_bytes[:1024].find(b"%PDF-")
    if header_offset == -1:
        return {
            "valid": False,
            "status": "skipped_corrupt",
            "ocrStatus": "not_applicable",
            "extractionMethod": "none",
            "error": f"Invalid PDF header: %PDF- marker not found in first 1024 bytes ({pdf_bytes[:8]!r})",
            "fileSizeBytes": file_size,
            "pdfSha256": sha256,
        }

    parse_bytes = pdf_bytes[header_offset:] if header_offset > 0 else pdf_bytes

    try:
        reader = PdfReader(io.BytesIO(parse_bytes), strict=False)
        if reader.is_encrypted:
            return {
                "valid": False,
                "status": "skipped_corrupt",
                "ocrStatus": "not_applicable",
                "extractionMethod": "none",
                "error": "PDF is encrypted and cannot be extracted without password.",
                "fileSizeBytes": file_size,
                "pdfSha256": sha256,
                "pageCount": len(reader.pages),
            }

        page_count = len(reader.pages)
        if page_count == 0:
            return {
                "valid": False,
                "status": "skipped_empty",
                "ocrStatus": "not_applicable",
                "extractionMethod": "none",
                "error": "PDF contains 0 pages.",
                "fileSizeBytes": file_size,
                "pdfSha256": sha256,
                "pageCount": 0,
            }

        pages: List[Dict[str, Any]] = []
        total_chars = 0
        empty_pages = 0
        garbled_pages = 0
        pages_needing_ocr: List[int] = []
        for idx, page in enumerate(reader.pages):
            page_num = idx + 1
            try:
                raw_page = page.extract_text() or ""
            except Exception:
                raw_page = ""
            cleaned = _clean_sc_page_text(raw_page, page_num)
            char_count = len(cleaned)
            page_garbled = _has_garbled_font_encoding(raw_page)
            total_chars += char_count
            if char_count < 20:
                empty_pages += 1
            if page_garbled:
                garbled_pages += 1
            if char_count < 40 or page_garbled:
                pages_needing_ocr.append(page_num)
            pages.append({
                "page_number": page_num,
                "char_count": char_count,
                "text": cleaned,
                "source_method": "pypdf_digital",
            })

        avg_chars = total_chars / max(1, page_count)
        is_scanned = (empty_pages / max(1, page_count) > 0.75) or (avg_chars < 50)
        is_garbled = garbled_pages > max(0, page_count // 2)
        needs_full_doc_ocr = is_scanned or is_garbled

        # Determine language before OCR decision
        sample_digital_text = "\n".join(p.get("text", "") for p in pages[:2])
        lang_hint = detect_language(
            "" if is_garbled else sample_digital_text,
            declared_language=declared_language,
            filename=source_name,
        )

        # Pure digital PDF without any pages requiring OCR
        if not pages_needing_ocr or (not needs_full_doc_ocr and total_chars >= 200 and empty_pages == 0):
            ocr_meta = {
                "extractionMethod": "pypdf_digital",
                "ocrEngine": None,
                "ocrPagesProcessed": 0,
                "ocrLanguage": lang_hint,
                "ocrStatus": "digital_text_extracted",
                "qualityScore": 1.0,
                "qualityIndicators": [],
                "errorDetails": None,
                "processedAt": now_iso,
            }
            return {
                "valid": True,
                "status": "extracted",
                "ocrStatus": "digital_text_extracted",
                "extractionMethod": "pypdf_digital",
                "ocrMetadata": ocr_meta,
                "requiresOcr": False,
                "isScanned": False,
                "isGarbledEncoding": False,
                "fileSizeBytes": file_size,
                "pdfSha256": sha256,
                "pageCount": page_count,
                "totalCharacters": total_chars,
                "avgCharsPerPage": round(avg_chars, 2),
                "pages": pages,
            }

        runner = local_pdf_ocr or (LocalPDFOCRService(ocr_service) if ocr_service else default_local_pdf_ocr_service)

        if not enable_ocr:
            ocr_meta = {
                "extractionMethod": "pypdf_digital",
                "ocrEngine": None,
                "ocrPagesProcessed": 0,
                "ocrLanguage": lang_hint,
                "ocrStatus": "ocr_required",
                "qualityScore": 0.0,
                "qualityIndicators": ["ocr_disabled_by_caller"],
                "errorDetails": "OCR required but enable_ocr=False.",
                "processedAt": now_iso,
            }
            return {
                "valid": False,
                "status": "ocr_required",
                "ocrStatus": "ocr_required",
                "extractionMethod": "pypdf_digital",
                "ocrMetadata": ocr_meta,
                "requiresOcr": True,
                "isScanned": is_scanned,
                "isGarbledEncoding": is_garbled,
                "error": "PDF requires OCR.",
                "fileSizeBytes": file_size,
                "pdfSha256": sha256,
                "pageCount": page_count,
                "totalCharacters": total_chars,
                "pages": pages,
            }

        # Check language support before running OCR (never corrupt regional scanned PDFs with English OCR)
        if not runner.is_language_supported(lang_hint):
            err_msg = f"Unsupported OCR language '{lang_hint}'; installed OCR supports {runner.get_kb_capabilities().get('supportedLanguages')}."
            ocr_meta = {
                "extractionMethod": "pypdf_digital",
                "ocrEngine": None,
                "ocrPagesProcessed": 0,
                "ocrLanguage": lang_hint,
                "ocrStatus": "unsupported_language",
                "qualityScore": 0.0,
                "qualityIndicators": ["unsupported_language"],
                "errorDetails": err_msg,
                "processedAt": now_iso,
            }
            return {
                "valid": False,
                "status": "unsupported_language",
                "ocrStatus": "unsupported_language",
                "extractionMethod": "pypdf_digital",
                "ocrMetadata": ocr_meta,
                "requiresOcr": True,
                "isScanned": is_scanned,
                "isGarbledEncoding": is_garbled,
                "error": err_msg,
                "fileSizeBytes": file_size,
                "pdfSha256": sha256,
                "pageCount": page_count,
                "totalCharacters": total_chars,
                "pages": pages,
            }

        # Page-selective OCR: render only pages that need OCR, keeping digital pages intact in order 1..N
        import pypdfium2 as pdfium

        target_pages = list(range(1, page_count + 1)) if needs_full_doc_ocr else list(pages_needing_ocr)
        ocr_errors: List[str] = []
        engines_used = set()
        rendered_pages: List[Tuple[int, Any]] = []
        with _PDFIUM_LOCK:
            pdf_doc = pdfium.PdfDocument(parse_bytes)
            try:
                for pnum in target_pages:
                    try:
                        bitmap = pdf_doc[pnum - 1].render(scale=1.5)
                        rendered_pages.append((pnum, bitmap.to_numpy()))
                    except Exception as render_exc:
                        ocr_errors.append(f"p{pnum}: {type(render_exc).__name__}: {render_exc}")
                        pages[pnum - 1]["text"] = ""
                        pages[pnum - 1]["char_count"] = 0
                        pages[pnum - 1]["source_method"] = "ocr_failed"
            finally:
                pdf_doc.close()

        for pnum, arr in rendered_pages:
            try:
                ocr_res = runner.ocr_page_array(arr, language_code=lang_hint)
                if ocr_res.get("engine"):
                    engines_used.add(ocr_res["engine"])
                if ocr_res.get("unsupportedLanguage"):
                    return {
                        "valid": False,
                        "status": "unsupported_language",
                        "ocrStatus": "unsupported_language",
                        "extractionMethod": "none",
                        "ocrMetadata": {
                            "extractionMethod": "none",
                            "ocrEngine": ocr_res.get("engine"),
                            "ocrPagesProcessed": 0,
                            "ocrLanguage": lang_hint,
                            "ocrStatus": "unsupported_language",
                            "qualityScore": 0.0,
                            "qualityIndicators": ["unsupported_language"],
                            "errorDetails": ocr_res.get("error"),
                            "processedAt": now_iso,
                        },
                        "requiresOcr": True,
                        "isScanned": is_scanned,
                        "isGarbledEncoding": is_garbled,
                        "error": ocr_res.get("error"),
                        "fileSizeBytes": file_size,
                        "pdfSha256": sha256,
                        "pageCount": page_count,
                        "totalCharacters": total_chars,
                        "pages": pages,
                    }
                if not ocr_res.get("success"):
                    ocr_errors.append(f"p{pnum}: {ocr_res.get('error')}")
                    pages[pnum - 1]["text"] = ""
                    pages[pnum - 1]["char_count"] = 0
                    pages[pnum - 1]["source_method"] = "ocr_failed"
                else:
                    cleaned_ocr = _clean_sc_page_text(ocr_res.get("text", ""), pnum)
                    pages[pnum - 1]["text"] = cleaned_ocr
                    pages[pnum - 1]["char_count"] = len(cleaned_ocr)
                    pages[pnum - 1]["source_method"] = ocr_res.get("engine", "local_ocr")
            except Exception as page_exc:
                ocr_errors.append(f"p{pnum}: {type(page_exc).__name__}: {page_exc}")
                pages[pnum - 1]["text"] = ""
                pages[pnum - 1]["char_count"] = 0
                pages[pnum - 1]["source_method"] = "ocr_failed"

        quality = _assess_ocr_quality(pages, target_pages, ocr_errors, page_count)
        new_total_chars = sum(p.get("char_count", 0) for p in pages)
        has_digital_pages = any(p.get("source_method") == "pypdf_digital" and p.get("char_count", 0) >= 40 for p in pages)
        extraction_method = "hybrid_digital_and_ocr" if has_digital_pages else "local_ocr"
        ocr_status = quality["ocrStatus"]

        ocr_meta = {
            "extractionMethod": extraction_method,
            "ocrEngine": ", ".join(sorted(engines_used)) if engines_used else None,
            "ocrPagesProcessed": len(target_pages),
            "ocrLanguage": lang_hint,
            "ocrStatus": ocr_status,
            "qualityScore": quality["qualityScore"],
            "qualityIndicators": quality["qualityIndicators"],
            "errorDetails": "; ".join(ocr_errors[:5]) if ocr_errors else None,
            "processedAt": now_iso,
        }

        if ocr_status == "ocr_completed" or (has_digital_pages and new_total_chars >= 200 and ocr_status != "ocr_failed"):
            # Hybrid PDF where digital pages + OCR pages combine cleanly
            final_ocr_status = "ocr_completed" if ocr_status == "ocr_completed" else "ocr_low_quality"
            if final_ocr_status == "ocr_completed" or (has_digital_pages and new_total_chars >= 200):
                return {
                    "valid": True,
                    "status": "extracted",
                    "ocrStatus": final_ocr_status,
                    "extractionMethod": extraction_method,
                    "ocrMetadata": ocr_meta,
                    "requiresOcr": True,
                    "isScanned": is_scanned,
                    "isGarbledEncoding": is_garbled,
                    "fileSizeBytes": file_size,
                    "pdfSha256": sha256,
                    "pageCount": page_count,
                    "totalCharacters": new_total_chars,
                    "avgCharsPerPage": round(new_total_chars / max(1, page_count), 2),
                    "pages": pages,
                }

        return {
            "valid": False,
            "status": ocr_status,
            "ocrStatus": ocr_status,
            "extractionMethod": extraction_method,
            "ocrMetadata": ocr_meta,
            "requiresOcr": True,
            "isScanned": is_scanned,
            "isGarbledEncoding": is_garbled,
            "error": ocr_meta["errorDetails"] or f"OCR finished with status '{ocr_status}' (indicators={quality['qualityIndicators']}).",
            "fileSizeBytes": file_size,
            "pdfSha256": sha256,
            "pageCount": page_count,
            "totalCharacters": new_total_chars,
            "pages": pages,
        }
    except Exception as exc:
        return {
            "valid": False,
            "status": "skipped_corrupt",
            "ocrStatus": "not_applicable",
            "extractionMethod": "none",
            "error": f"PDF parse failure for {source_name}: {type(exc).__name__}: {exc}",
            "fileSizeBytes": file_size,
            "pdfSha256": sha256,
        }


def extract_fallback_header_metadata(pages: List[Dict[str, Any]], filename: str = "") -> Dict[str, Any]:
    """Extracts neutral citation, AIR/SCC citations, and fallback date/parties from page 1-2."""
    first_pages = "\n".join(p.get("text", "") for p in pages[:2])
    neutral_match = NEUTRAL_CIT_RE.search(first_pages)
    air_match = AIR_CIT_RE.search(first_pages)
    scc_match = SCC_CIT_RE.search(first_pages)
    date_match = DATE_HEADER_RE.search(first_pages)

    filename_date = None
    fn_date_m = re.search(r"_Judgement_(\d{1,2}-[A-Za-z]{3}-\d{4})", filename, re.IGNORECASE)
    if fn_date_m:
        filename_date = fn_date_m.group(1)

    is_reportable = bool(re.search(r"\bREPORTABLE\b", first_pages)) and not bool(
        re.search(r"\bNON-REPORTABLE\b", first_pages)
    )

    return {
        "neutralCitation": neutral_match.group(1).upper() if neutral_match else None,
        "officialCitation": (air_match.group(1) if air_match else (scc_match.group(1) if scc_match else None)),
        "extractedJudgmentDate": (date_match.group(1) if date_match else filename_date),
        "isReportable": is_reportable,
    }


def _detect_heading(line: str) -> Optional[str]:
    stripped = line.strip()
    if not stripped or len(stripped) > 100:
        return None
    for heading, pat in SECTION_MARKER_PATTERNS:
        if pat.search(stripped):
            return heading
    return None


def _split_segment_with_overlap(text: str, max_chars: int, overlap_chars: int) -> List[str]:
    cleaned = text.strip()
    if not cleaned:
        return []
    if len(cleaned) <= max_chars:
        return [cleaned]

    # Split on numbered paragraphs or double newlines first, keeping legal paragraphs whole where possible
    units = [u.strip() for u in re.split(r"\n{2,}|(?=\n\d+\.\s+)", cleaned) if u.strip()]
    chunks: List[str] = []
    current = ""

    for unit in units:
        if len(unit) > max_chars:
            if current:
                chunks.append(current.strip())
                current = ""
            sentences = [s.strip() for s in re.split(r"(?<=[.?;])\s+", unit) if s.strip()]
            sent_buf = ""
            for sent in sentences:
                if len(sent) > max_chars:
                    if sent_buf:
                        chunks.append(sent_buf.strip())
                        sent_buf = ""
                    step = max(200, max_chars - overlap_chars)
                    for start in range(0, len(sent), step):
                        chunks.append(sent[start : start + max_chars].strip())
                elif len(sent_buf) + len(sent) + 1 <= max_chars:
                    sent_buf = f"{sent_buf} {sent}".strip()
                else:
                    if sent_buf:
                        chunks.append(sent_buf.strip())
                    tail = sent_buf[-overlap_chars:].strip() if overlap_chars > 0 else ""
                    sent_buf = f"{tail} {sent}".strip() if tail and len(tail) + len(sent) + 1 <= max_chars else sent
            if sent_buf:
                chunks.append(sent_buf.strip())
            continue

        if len(current) + len(unit) + 2 <= max_chars:
            current = f"{current}\n\n{unit}".strip() if current else unit
        else:
            chunks.append(current.strip())
            tail = current[-overlap_chars:].strip() if overlap_chars > 0 else ""
            if tail and len(tail) + len(unit) + 2 <= max_chars:
                current = f"{tail}\n\n{unit}".strip()
            else:
                current = unit

    if current.strip():
        chunks.append(current.strip())
    return chunks


def chunk_supreme_court_judgment(
    doc_record: Dict[str, Any],
    pages: List[Dict[str, Any]],
    max_chars: int = 1500,
    overlap_chars: int = 180,
) -> List[Dict[str, Any]]:
    """
    Legal-aware chunker for Indian Supreme Court judgment PDFs.
    Detects logical judgment sections, preserves citations/provisions/page numbers,
    and respects NVIDIA nemotron-3.5-embed-1b token limits (~350-450 tokens per chunk).
    """
    segments: List[Dict[str, Any]] = []
    current_heading = "CASE_HEADER"
    current_lines: List[str] = []
    start_page: Optional[int] = None
    end_page: Optional[int] = None

    for page in pages:
        pnum = int(page.get("page_number") or 1)
        text = page.get("text") or ""
        if not text.strip():
            continue
        for line in text.split("\n"):
            detected = _detect_heading(line)
            if detected and detected != current_heading and current_lines:
                segments.append({
                    "sectionHeading": current_heading,
                    "startPage": start_page or pnum,
                    "endPage": end_page or pnum,
                    "text": "\n".join(current_lines).strip(),
                })
                current_heading = detected
                current_lines = [line]
                start_page = pnum
                end_page = pnum
            else:
                if detected:
                    current_heading = detected
                if start_page is None:
                    start_page = pnum
                end_page = pnum
                current_lines.append(line)

    if current_lines:
        segments.append({
            "sectionHeading": current_heading,
            "startPage": start_page or 1,
            "endPage": end_page or (start_page or 1),
            "text": "\n".join(current_lines).strip(),
        })

    case_name = doc_record.get("caseName") or doc_record.get("originalFilename") or "Supreme Court Judgment"
    case_number = doc_record.get("caseNumber") or ""
    cit = doc_record.get("neutralCitation") or doc_record.get("officialCitation") or case_number
    jdate = doc_record.get("judgmentDate") or ""
    doc_id = doc_record["internalDocumentId"]
    header_budget = 220
    body_max = max(600, max_chars - header_budget)

    chunks: List[Dict[str, Any]] = []
    seq = 0
    for seg in segments:
        seg_heading = seg["sectionHeading"]
        p_start = seg["startPage"]
        p_end = seg["endPage"]
        page_range = f"{p_start}" if p_start == p_end else f"{p_start}-{p_end}"
        pieces = _split_segment_with_overlap(seg["text"], max_chars=body_max, overlap_chars=overlap_chars)
        for piece in pieces:
            seq += 1
            header = f"[SC | {case_name[:110]} | {cit or 'Unnumbered'} | {jdate or 'Date N/A'} | {seg_heading} | pp. {page_range}]"
            chunk_text = f"{header}\n{piece}".strip()
            chunk_id = f"{doc_id}_c{seq:04d}"
            chunks.append({
                "chunk_id": chunk_id,
                "internal_document_id": doc_id,
                "source_id": doc_record["internalDocumentId"],
                "source_dataset": doc_record.get("sourceDataset", "kaggle_sc_judgments"),
                "source_license": doc_record.get("licenseId", "CC BY-NC-SA 4.0"),
                "original_filename": doc_record.get("originalFilename"),
                "original_pdf_path": doc_record.get("originalPdfPath"),
                "pdf_sha256": doc_record.get("pdfSha256"),
                "case_name": case_name,
                "case_number": case_number or None,
                "diary_number": doc_record.get("diaryNumber"),
                "neutral_citation": doc_record.get("neutralCitation"),
                "official_citation": doc_record.get("officialCitation"),
                "court": doc_record.get("court", "Supreme Court of India"),
                "judgment_date": jdate or None,
                "judgment_dates": doc_record.get("judgmentDates", []),
                "bench_members": doc_record.get("benchMembers", []),
                "judges": doc_record.get("judges", []),
                "language": doc_record.get("detectedLanguage") or doc_record.get("language") or "ENG",
                "section_heading": seg_heading,
                "page_number": p_start,
                "page_range": page_range,
                "para_number": seq,
                "segment_type": seg_heading.lower(),
                "extraction_method": doc_record.get("extractionMethod", "pypdf_digital"),
                "ocr_status": doc_record.get("ocrStatus", "digital_text_extracted"),
                "precedent_classification": "binding",
                "verification_status": "PENDING_PRIMARY_SOURCE_VERIFICATION",
                "chunk_text": chunk_text,
            })

    return chunks
