import re
import datetime
from typing import Optional, Dict, Any, List, Tuple


MONTH_MAP = {
    "january": 1, "jan": 1,
    "february": 2, "feb": 2,
    "march": 3, "mar": 3,
    "april": 4, "apr": 4,
    "may": 5,
    "june": 6, "jun": 6,
    "july": 7, "jul": 7,
    "august": 8, "aug": 8,
    "september": 9, "sep": 9, "sept": 9,
    "october": 10, "oct": 10,
    "november": 11, "nov": 11,
    "december": 12, "dec": 12,
}


def clean_text(text: Optional[str]) -> str:
    """Normalize and clean raw extracted text strings."""
    if not text:
        return ""
    # Collapse multiple whitespace/newlines
    cleaned = re.sub(r"\s+", " ", text).strip()
    # Strip leading/trailing trailing punctuation common in label extraction
    cleaned = re.sub(r"^[\s:;,-]+|[\s:;,-]+$", "", cleaned).strip()
    return cleaned


def normalize_date(raw_date_str: str) -> Tuple[Optional[str], str]:
    """
    Parse common Indian legal date formats into (ISO_DATE_STRING, RAW_STRING).
    Supports:
      - '15.08.2023', '15/08/2023', '15-08-2023' (DD-MM-YYYY)
      - '2023-08-15' (YYYY-MM-DD)
      - '15th August, 2023', '15th day of August, 2023', 'August 15, 2023'
    """
    if not raw_date_str:
        return None, ""

    raw = clean_text(raw_date_str)

    # 1. ISO format: YYYY-MM-DD
    iso_match = re.search(r"\b(19\d{2}|20\d{2})-(0[1-9]|1[0-2])-(0[1-9]|[12]\d|3[01])\b", raw)
    if iso_match:
        try:
            d = datetime.date(int(iso_match.group(1)), int(iso_match.group(2)), int(iso_match.group(3)))
            return d.isoformat(), raw
        except ValueError:
            pass

    # 2. DD/MM/YYYY or DD-MM-YYYY or DD.MM.YYYY
    dmy_match = re.search(r"\b(0?[1-9]|[12]\d|3[01])[/.-](0?[1-9]|1[0-2])[/.-](19\d{2}|20\d{2})\b", raw)
    if dmy_match:
        try:
            day = int(dmy_match.group(1))
            month = int(dmy_match.group(2))
            year = int(dmy_match.group(3))
            d = datetime.date(year, month, day)
            return d.isoformat(), raw
        except ValueError:
            pass

    # 3. '15th August 2023' or '15th day of August, 2023'
    textual_match = re.search(
        r"\b(0?[1-9]|[12]\d|3[01])(?:st|nd|rd|th)?(?:\s+day\s+of)?\s+([A-Za-z]+),?\s+(19\d{2}|20\d{2})\b",
        raw,
        re.IGNORECASE,
    )
    if textual_match:
        day_str, month_str, year_str = textual_match.groups()
        m_key = month_str.lower()
        if m_key in MONTH_MAP:
            try:
                d = datetime.date(int(year_str), MONTH_MAP[m_key], int(day_str))
                return d.isoformat(), raw
            except ValueError:
                pass

    # 4. 'August 15, 2023'
    textual_match2 = re.search(
        r"\b([A-Za-z]+)\s+(0?[1-9]|[12]\d|3[01])(?:st|nd|rd|th)?,?\s+(19\d{2}|20\d{2})\b",
        raw,
        re.IGNORECASE,
    )
    if textual_match2:
        month_str, day_str, year_str = textual_match2.groups()
        m_key = month_str.lower()
        if m_key in MONTH_MAP:
            try:
                d = datetime.date(int(year_str), MONTH_MAP[m_key], int(day_str))
                return d.isoformat(), raw
            except ValueError:
                pass

    return None, raw


def parse_monetary_amount(text: str) -> Optional[float]:
    """Extract numeric amount from Indian rupee expressions (e.g. 'Rs. 5,00,000/-', '₹ 12,500.00')."""
    if not text:
        return None
    match = re.search(r"(?:Rs\.?|INR|₹)\s*([\d,]+(?:\.\d{1,2})?)", text, re.IGNORECASE)
    if match:
        num_str = match.group(1).replace(",", "")
        try:
            return float(num_str)
        except ValueError:
            return None
    return None


def verify_provenance_evidence(
    evidence: Optional[str],
    paragraphs: List[Dict[str, Any]],
    page_number: Optional[int] = None,
    paragraph_index: Optional[int] = None,
) -> bool:
    """
    Check if the evidence excerpt exists verbatim in the corresponding
    paragraph or page, or in the overall document.
    """
    if not evidence:
        return False

    norm_evidence = clean_text(evidence).lower()
    if not norm_evidence or len(norm_evidence) < 3:
        return False

    # Check designated paragraph if specified
    if paragraph_index is not None and 0 <= paragraph_index < len(paragraphs):
        p_text = clean_text(paragraphs[paragraph_index].get("text", "")).lower()
        if norm_evidence in p_text or p_text in norm_evidence:
            return True

    # Check designated page
    if page_number is not None:
        for p in paragraphs:
            if p.get("pageNumber") == page_number:
                p_text = clean_text(p.get("text", "")).lower()
                if norm_evidence in p_text:
                    return True

    # Search anywhere in paragraphs
    for p in paragraphs:
        p_text = clean_text(p.get("text", "")).lower()
        if norm_evidence in p_text:
            return True

    return False


def build_field_item(
    value: Any,
    confidence: float,
    evidence: Optional[str],
    page_number: Optional[int],
    paragraph_index: Optional[int],
    extraction_method: str = "RULE_BASED",
    paragraphs: Optional[List[Dict[str, Any]]] = None,
) -> Dict[str, Any]:
    """Helper to construct a validated metadata field dictionary matching MetadataFieldItem."""
    # Provenance verification check
    if paragraphs and evidence:
        is_verified = verify_provenance_evidence(
            evidence, paragraphs, page_number, paragraph_index
        )
        if not is_verified:
            # If evidence is not verbatim found in document paragraphs, reduce confidence
            confidence = max(0.1, confidence - 0.25)

    source_obj = None
    if evidence or page_number is not None or paragraph_index is not None:
        source_obj = {
            "pageNumber": page_number,
            "paragraphIndex": paragraph_index,
            "evidence": clean_text(evidence) if evidence else None,
        }

    return {
        "value": value,
        "confidence": round(confidence, 2),
        "source": source_obj,
        "extractionMethod": extraction_method,
    }
