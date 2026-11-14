import os
import hashlib
from typing import Dict, Any, List
from pypdf import PdfReader


def validate_pdf_file(file_path: str) -> Dict[str, Any]:
    """
    Validate that a PDF file exists, is readable, and contains a valid PDF header.
    """
    if not os.path.isfile(file_path):
        return {
            "valid": False,
            "error": f"File does not exist: {file_path}",
        }

    try:
        file_size = os.path.getsize(file_path)
        if file_size == 0:
            return {
                "valid": False,
                "error": "File is empty (0 bytes)",
            }

        with open(file_path, "rb") as f:
            header = f.read(5)
            if header != b"%PDF-":
                return {
                    "valid": False,
                    "error": f"Invalid PDF header: {header!r}",
                }
            f.seek(0)
            content = f.read()
            sha256 = hashlib.sha256(content).hexdigest()

        reader = PdfReader(file_path)
        page_count = len(reader.pages)

        return {
            "valid": True,
            "file_path": file_path,
            "file_size": file_size,
            "sha256": sha256,
            "page_count": page_count,
            "is_encrypted": reader.is_encrypted,
        }
    except Exception as e:
        return {
            "valid": False,
            "error": f"PDF validation failed: {str(e)}",
        }


def extract_pdf_content(file_path: str) -> Dict[str, Any]:
    """
    Extract page-by-page text from a PDF, detecting scanned or unextractable pages.
    Preserves exact page numbers (1-indexed).
    """
    val = validate_pdf_file(file_path)
    if not val["valid"]:
        return val

    reader = PdfReader(file_path)
    page_count = len(reader.pages)
    extracted_pages: List[Dict[str, Any]] = []
    total_chars = 0
    empty_pages = 0

    for idx, page in enumerate(reader.pages):
        page_num = idx + 1
        try:
            text = page.extract_text() or ""
        except Exception:
            text = ""

        char_count = len(text.strip())
        total_chars += char_count
        if char_count < 20:
            empty_pages += 1

        extracted_pages.append({
            "page_number": page_num,
            "char_count": char_count,
            "text": text,
        })

    avg_chars_per_page = total_chars / max(1, page_count)
    # If more than 75% of pages are empty or avg chars < 50, mark as scanned
    is_scanned = (empty_pages / max(1, page_count) > 0.75) or (avg_chars_per_page < 50)
    requires_ocr = is_scanned

    return {
        "valid": True,
        "file_path": file_path,
        "file_size": val["file_size"],
        "sha256": val["sha256"],
        "page_count": page_count,
        "total_characters": total_chars,
        "avg_chars_per_page": round(avg_chars_per_page, 2),
        "is_scanned": is_scanned,
        "requires_ocr": requires_ocr,
        "pages": extracted_pages,
    }
