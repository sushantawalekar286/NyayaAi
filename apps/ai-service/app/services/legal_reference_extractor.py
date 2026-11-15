import re
from typing import List, Dict, Any, Optional

# Canonical metadata for prominent Indian Acts
ACT_METADATA = {
    "IPC": {
        "canonical_name": "Indian Penal Code, 1860",
        "short_code": "IPC",
        "is_historical": True,
        "repealed_by": "Bharatiya Nyaya Sanhita, 2023",
    },
    "BNS": {
        "canonical_name": "Bharatiya Nyaya Sanhita, 2023",
        "short_code": "BNS",
        "is_historical": False,
        "successor_to": "Indian Penal Code, 1860",
    },
    "CRPC": {
        "canonical_name": "Code of Criminal Procedure, 1973",
        "short_code": "CRPC",
        "is_historical": True,
        "repealed_by": "Bharatiya Nagarik Suraksha Sanhita, 2023",
    },
    "BNSS": {
        "canonical_name": "Bharatiya Nagarik Suraksha Sanhita, 2023",
        "short_code": "BNSS",
        "is_historical": False,
        "successor_to": "Code of Criminal Procedure, 1973",
    },
    "IEA": {
        "canonical_name": "Indian Evidence Act, 1872",
        "short_code": "IEA",
        "is_historical": True,
        "repealed_by": "Bharatiya Sakshya Adhiniyam, 2023",
    },
    "BSA": {
        "canonical_name": "Bharatiya Sakshya Adhiniyam, 2023",
        "short_code": "BSA",
        "is_historical": False,
        "successor_to": "Indian Evidence Act, 1872",
    },
    "CONSTITUTION": {
        "canonical_name": "Constitution of India, 1950",
        "short_code": "CONSTITUTION",
        "is_historical": False,
    },
    "NI_ACT": {
        "canonical_name": "Negotiable Instruments Act, 1881",
        "short_code": "NI_ACT",
        "is_historical": False,
    },
    "CPC": {
        "canonical_name": "Code of Civil Procedure, 1908",
        "short_code": "CPC",
        "is_historical": False,
    },
}

# Compiled regex patterns for structured reference matching
PATTERNS = [
    # 1. Constitution of India: Article 21, Article 19(1)(a), etc.
    {
        "regex": re.compile(
            r"\b(?:Article|Art\.?)\s*(\d+[A-Z]?)(?:\s*\(([0-9a-zA-Z]+)\))?(?:\s*\(([0-9a-zA-Z]+)\))?"
            r"(?:\s*(?:of\s+(?:the\s+)?Constitution(?:\s+of\s+India)?)|(?:\s*,?\s*Constitution(?:\s+of\s+India)?))\b",
            re.IGNORECASE,
        ),
        "act_key": "CONSTITUTION",
        "type": "ARTICLE",
    },
    # 2. Bharatiya Nyaya Sanhita (BNS, 2023)
    {
        "regex": re.compile(
            r"\b(?:Section|Sec\.?|S\.)\s*(\d+[A-Z]?)(?:\s*\(([0-9a-zA-Z]+)\))?"
            r"(?:\s*(?:of\s+(?:the\s+)?(?:Bharatiya\s+Nyaya\s+Sanhita|BNS)(?:,\s*2023)?)|(?:\s*,?\s*BNS\b))\b",
            re.IGNORECASE,
        ),
        "act_key": "BNS",
        "type": "SECTION",
    },
    # 3. Indian Penal Code (IPC, 1860)
    {
        "regex": re.compile(
            r"\b(?:Section|Sec\.?|S\.)\s*(\d+[A-Z]?)(?:\s*\(([0-9a-zA-Z]+)\))?"
            r"(?:\s*(?:of\s+(?:the\s+)?(?:Indian\s+Penal\s+Code|IPC)(?:,\s*1860)?)|(?:\s*,?\s*IPC\b))\b",
            re.IGNORECASE,
        ),
        "act_key": "IPC",
        "type": "SECTION",
    },
    # 4. Bharatiya Nagarik Suraksha Sanhita (BNSS, 2023)
    {
        "regex": re.compile(
            r"\b(?:Section|Sec\.?|S\.)\s*(\d+[A-Z]?)(?:\s*\(([0-9a-zA-Z]+)\))?"
            r"(?:\s*(?:of\s+(?:the\s+)?(?:Bharatiya\s+Nagarik\s+Suraksha\s+Sanhita|BNSS)(?:,\s*2023)?)|(?:\s*,?\s*BNSS\b))\b",
            re.IGNORECASE,
        ),
        "act_key": "BNSS",
        "type": "SECTION",
    },
    # 5. Code of Criminal Procedure (CrPC, 1973)
    {
        "regex": re.compile(
            r"\b(?:Section|Sec\.?|S\.)\s*(\d+[A-Z]?)(?:\s*\(([0-9a-zA-Z]+)\))?"
            r"(?:\s*(?:of\s+(?:the\s+)?(?:Code\s+of\s+Criminal\s+Procedure|CrPC|Cr\.?P\.?C\.?)(?:,\s*1973)?)|(?:\s*,?\s*CrPC\b))\b",
            re.IGNORECASE,
        ),
        "act_key": "CRPC",
        "type": "SECTION",
    },
    # 6. Bharatiya Sakshya Adhiniyam (BSA, 2023)
    {
        "regex": re.compile(
            r"\b(?:Section|Sec\.?|S\.)\s*(\d+[A-Z]?)(?:\s*\(([0-9a-zA-Z]+)\))?"
            r"(?:\s*(?:of\s+(?:the\s+)?(?:Bharatiya\s+Sakshya\s+Adhiniyam|BSA)(?:,\s*2023)?)|(?:\s*,?\s*BSA\b))\b",
            re.IGNORECASE,
        ),
        "act_key": "BSA",
        "type": "SECTION",
    },
    # 7. Indian Evidence Act (IEA, 1872)
    {
        "regex": re.compile(
            r"\b(?:Section|Sec\.?|S\.)\s*(\d+[A-Z]?)(?:\s*\(([0-9a-zA-Z]+)\))?"
            r"(?:\s*(?:of\s+(?:the\s+)?(?:Indian\s+Evidence\s+Act|IEA)(?:,\s*1872)?)|(?:\s*,?\s*IEA\b))\b",
            re.IGNORECASE,
        ),
        "act_key": "IEA",
        "type": "SECTION",
    },
    # 8. Negotiable Instruments Act (NI Act, 1881)
    {
        "regex": re.compile(
            r"\b(?:Section|Sec\.?|S\.)\s*(138|139|140|141|142|143[A-Z]?)(?:\s*\(([0-9a-zA-Z]+)\))?"
            r"(?:\s*(?:of\s+(?:the\s+)?(?:Negotiable\s+Instruments\s+Act|NI\s+Act|N\.I\.\s*Act)(?:,\s*1881)?)|(?:\s*,?\s*(?:NI\s+Act|N\.I\.\s*Act)\b))\b",
            re.IGNORECASE,
        ),
        "act_key": "NI_ACT",
        "type": "SECTION",
    },
    # 9. Code of Civil Procedure (CPC, 1908): Order VII Rule 11, Section 151, etc.
    {
        "regex": re.compile(
            r"\b(?:Order|O\.)\s*([IVXLCDM]+|[0-9]+)\s*,?\s*(?:Rule|R\.)\s*(\d+[A-Z]?)"
            r"(?:\s*(?:of\s+(?:the\s+)?(?:Code\s+of\s+Civil\s+Procedure|CPC|C\.?P\.?C\.?)(?:,\s*1908)?)|(?:\s*,?\s*CPC\b))?\b",
            re.IGNORECASE,
        ),
        "act_key": "CPC",
        "type": "ORDER_RULE",
    },
]

# Multiple sections pattern: e.g., "Sections 302, 307 and 34 of IPC" or "Sections 103, 109 and 3(5) of BNS"
MULTIPLE_SECTIONS_PATTERN = re.compile(
    r"\b(?:Sections|Secs\.?|Ss\.)\s*([0-9A-Za-z,\s/and&()]+?)\s+of\s+(?:the\s+)?([A-Za-z0-9\s,\(\)]+?(?:Act|Code|Sanhita|Adhiniyam|IPC|CrPC|BNS|BNSS|BSA))\b",
    re.IGNORECASE,
)

# Generic Section of Act pattern: e.g. "Section 9 of the Arbitration and Conciliation Act, 1996"
GENERIC_SECTION_PATTERN = re.compile(
    r"\b(?:Section|Sec\.?|S\.)\s*(\d+[A-Z]?)(?:\s*\(([0-9a-zA-Z]+)\))?\s+of\s+(?:the\s+)?([A-Z][A-Za-z0-9\s,\(\)]+?(?:Act|Code|Sanhita|Adhiniyam))(?:,\s*(\d{4}))?\b"
)


class LegalReferenceExtractor:
    """
    Deterministic extractor for Indian statutory and constitutional references.
    Preserves exact statutory distinction (e.g. IPC vs BNS, CrPC vs BNSS).
    Never silently maps colonial statutes into new statutory codes.
    """

    def extract_references_from_text(
        self,
        text: str,
        page_number: Optional[int] = 1,
        paragraph_index: Optional[int] = 0,
    ) -> List[Dict[str, Any]]:
        if not text or not isinstance(text, str):
            return []

        results: List[Dict[str, Any]] = []
        seen_keys = set()

        # 1. Evaluate explicit Act patterns
        for item in PATTERNS:
            pattern = item["regex"]
            act_info = ACT_METADATA.get(item["act_key"], {})

            for match in pattern.finditer(text):
                ref_text = match.group(0).strip()
                if item["type"] == "ORDER_RULE":
                    order_val = match.group(1).strip()
                    rule_val = match.group(2).strip()
                    section_num = f"Order {order_val} Rule {rule_val}"
                    sub_sec = None
                else:
                    section_num = match.group(1).strip()
                    sub_sec = match.group(2).strip() if (match.lastindex and match.lastindex >= 2 and match.group(2)) else None
                    if match.lastindex and match.lastindex >= 3 and match.group(3):
                        sub_sec = f"({sub_sec})({match.group(3).strip()})"
                    elif sub_sec:
                        sub_sec = f"({sub_sec})"

                key = (act_info.get("short_code"), section_num, sub_sec)
                if key not in seen_keys:
                    seen_keys.add(key)
                    results.append({
                        "referenceText": ref_text,
                        "actName": act_info.get("canonical_name", item["act_key"]),
                        "actShortCode": act_info.get("short_code", item["act_key"]),
                        "sectionNumber": section_num,
                        "subSection": sub_sec,
                        "isHistorical": act_info.get("is_historical", False),
                        "pageNumber": page_number,
                        "paragraphIndex": paragraph_index,
                        "confidence": 0.96,
                    })

        # 2. Evaluate compound references: e.g. "Sections 420, 467, 468 of IPC"
        for match in MULTIPLE_SECTIONS_PATTERN.finditer(text):
            raw_sections = match.group(1).strip()
            raw_act = match.group(2).strip()
            full_ref = match.group(0).strip()

            # Identify target Act
            act_key = None
            raw_act_upper = raw_act.upper()
            if "BNS" in raw_act_upper or "BHARATIYA NYAYA" in raw_act_upper:
                act_key = "BNS"
            elif "IPC" in raw_act_upper or "PENAL CODE" in raw_act_upper:
                act_key = "IPC"
            elif "BNSS" in raw_act_upper or "NAGARIK" in raw_act_upper:
                act_key = "BNSS"
            elif "CRPC" in raw_act_upper or "CRIMINAL PROCEDURE" in raw_act_upper:
                act_key = "CRPC"
            elif "BSA" in raw_act_upper or "SAKSHYA" in raw_act_upper:
                act_key = "BSA"
            elif "EVIDENCE" in raw_act_upper or "IEA" in raw_act_upper:
                act_key = "IEA"

            if act_key:
                act_info = ACT_METADATA.get(act_key, {})
                tokens = re.split(r"[,/]|(?:\s+and\s+)|\s+", raw_sections)
                for tok in tokens:
                    tok = tok.strip()
                    if tok and re.match(r"^\d+[A-Z]?(\([0-9a-zA-Z]+\))*$", tok):
                        key = (act_info.get("short_code"), tok, None)
                        if key not in seen_keys:
                            seen_keys.add(key)
                            results.append({
                                "referenceText": f"Section {tok} of {act_info.get('short_code')}",
                                "actName": act_info.get("canonical_name", act_key),
                                "actShortCode": act_info.get("short_code", act_key),
                                "sectionNumber": tok,
                                "subSection": None,
                                "isHistorical": act_info.get("is_historical", False),
                                "pageNumber": page_number,
                                "paragraphIndex": paragraph_index,
                                "confidence": 0.94,
                            })

        # 3. Evaluate generic Act references: e.g. "Section 9 of Arbitration and Conciliation Act, 1996"
        for match in GENERIC_SECTION_PATTERN.finditer(text):
            sec_num = match.group(1).strip()
            sub_sec = match.group(2).strip() if match.group(2) else None
            act_title = match.group(3).strip()
            year = match.group(4).strip() if match.group(4) else ""
            if year and year not in act_title:
                canonical_act = f"{act_title}, {year}"
            else:
                canonical_act = act_title

            key = (canonical_act, sec_num, sub_sec)
            if key not in seen_keys:
                seen_keys.add(key)
                results.append({
                    "referenceText": match.group(0).strip(),
                    "actName": canonical_act,
                    "actShortCode": "SPECIAL_ACT",
                    "sectionNumber": sec_num,
                    "subSection": f"({sub_sec})" if sub_sec else None,
                    "isHistorical": False,
                    "pageNumber": page_number,
                    "paragraphIndex": paragraph_index,
                    "confidence": 0.91,
                })

        return results

    def extract_from_paragraphs(
        self, paragraphs: List[Dict[str, Any]]
    ) -> List[Dict[str, Any]]:
        all_refs: List[Dict[str, Any]] = []
        global_seen = set()

        for para in paragraphs:
            p_text = para.get("text", "")
            p_page = para.get("pageNumber", 1)
            p_idx = para.get("paragraphIndex", 0)

            refs = self.extract_references_from_text(p_text, p_page, p_idx)
            for r in refs:
                sig = (r["actName"], r["sectionNumber"], r.get("subSection"))
                if sig not in global_seen:
                    global_seen.add(sig)
                    all_refs.append(r)

        return all_refs


default_legal_reference_extractor = LegalReferenceExtractor()
