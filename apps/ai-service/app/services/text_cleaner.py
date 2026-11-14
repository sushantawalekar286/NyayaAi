import re
from typing import Dict, Any, List


# Standard recurring headers/footers in Indian Gazette & Legislative Dept publications
GAZETTE_HEADER_PATTERNS = [
    r'^\s*vlk/kkj\.k\s+EXTRAORDINARY\s*$',
    r'^\s*Hkkx\s+II\s*—\s*\[k\.M\s+1\s+PART\s+II\s*—\s*Section\s+1\s*$',
    r'^\s*izkf/kdkj\s+ls\s+izdkf\'kr\s+PUBLISHED\s+BY\s+AUTHORITY\s*$',
    r'^\s*lañ\s+\d+\]\s+ubZ\s+fnYyh[^\n]*$',
    r'^\s*No\.\s+\d+\]\s+NEW\s+DELHI[^\n]*$',
    r'^\s*SEC\.\s*1\]\s+THE\s+GAZETTE\s+OF\s+INDIA\s+EXTRAORDINARY\s*\d*\s*$',
    r'^\s*THE\s+GAZETTE\s+OF\s+INDIA\s+EXTRAORDINARY\s*$',
    r'^\s*THE\s+GAZETTE\s+OF\s+INDIA\s+EXTRAORDINARY\s+\[PART\s+II—SEC\.\s*1\]\s*$',
    r'^\s*\[PART\s+II—SEC\.\s*1\]\s+THE\s+GAZETTE\s+OF\s+INDIA\s+EXTRAORDINARY\s*$',
    r'^\s*THE\s+BHARATIYA\s+NYAYA\s+SANHITA,\s*2023\s*$',
    r'^\s*THE\s+BHARATIYA\s+NAGARIK\s+SURAKSHA\s+SANHITA,\s*2023\s*$',
    r'^\s*THE\s+BHARATIYA\s+SAKSHYA\s+ADHINIYAM,\s*2023\s*$',
    r'^\s*THE\s+INDIAN\s+PENAL\s+CODE,\s*1860\s*$',
    r'^\s*THE\s+CODE\s+OF\s+CRIMINAL\s+PROCEDURE,\s*1973\s*$',
    r'^\s*THE\s+CONSUMER\s+PROTECTION\s+ACT,\s*2019\s*$',
    r'^\s*THE\s+CONSTITUTION\s+OF\s+INDIA\s*$',
    r'^\s*भारत\s+का\s+संविधान\s*$',
]

HEADER_REGEXES = [re.compile(p, re.IGNORECASE | re.MULTILINE) for p in GAZETTE_HEADER_PATTERNS]


def clean_page_text(raw_page_text: str, page_number: int) -> str:
    """
    Clean extracted text from a single page without altering legal wording or numbering.
    - Normalizes Unicode spaces and dashes.
    - Removes recurring official gazette headers/footers.
    - Normalizes excessive blank lines.
    - Preserves subsection notation, numbering, and exact wording.
    """
    if not raw_page_text:
        return ""

    text = raw_page_text

    # 1. Normalize Unicode typographic variants to standard equivalents
    text = text.replace("\r\n", "\n").replace("\r", "\n")
    text = text.replace("\u00a0", " ")  # Non-breaking space
    text = text.replace("\u200b", "")   # Zero-width space
    text = text.replace("\u2018", "'").replace("\u2019", "'")  # Smart single quotes
    text = text.replace("\u201c", '"').replace("\u201d", '"')  # Smart double quotes
    text = text.replace("\u2013", "–").replace("\u2014", "—")  # En-dash and Em-dash

    # 2. Remove isolated header/footer lines matching known patterns
    lines = text.split("\n")
    cleaned_lines = []

    for line in lines:
        stripped = line.strip()
        # Skip lone page numbers at start or end of page
        if re.match(r"^\d+$", stripped) and len(stripped) <= 4:
            continue

        # Skip known gazette banners
        is_banner = False
        for pattern in HEADER_REGEXES:
            if pattern.match(stripped):
                is_banner = True
                break
        if is_banner:
            continue

        cleaned_lines.append(line)

    cleaned_text = "\n".join(cleaned_lines)

    # 3. Clean trailing whitespace per line without collapsing indentation
    cleaned_text = re.sub(r"[ \t]+$", "", cleaned_text, flags=re.MULTILINE)

    # 4. Limit consecutive blank lines to at most two
    cleaned_text = re.sub(r"\n{3,}", "\n\n", cleaned_text)

    return cleaned_text.strip()


def clean_document_extracted_data(extracted_data: Dict[str, Any]) -> Dict[str, Any]:
    """
    Clean all pages in an extracted PDF dictionary, preserving page references.
    """
    cleaned_pages: List[Dict[str, Any]] = []
    total_cleaned_chars = 0

    for page in extracted_data.get("pages", []):
        page_num = page.get("page_number", 0)
        raw_text = page.get("text", "")
        cleaned = clean_page_text(raw_text, page_num)
        char_count = len(cleaned)
        total_cleaned_chars += char_count

        cleaned_pages.append({
            "page_number": page_num,
            "char_count": char_count,
            "text": cleaned,
        })

    return {
        "source_id": extracted_data.get("source_id", "unknown"),
        "file_path": extracted_data.get("file_path", ""),
        "sha256": extracted_data.get("sha256", ""),
        "page_count": len(cleaned_pages),
        "total_cleaned_characters": total_cleaned_chars,
        "pages": cleaned_pages,
    }
