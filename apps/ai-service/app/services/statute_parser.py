import re
from typing import Dict, Any, List, Optional, Tuple

# Comprehensive cross-mapping table between New Statutory Codes (2023) and Colonial Statutes
CROSS_MAPPINGS = {
    "BNS": {
        "101": {"actName": "Indian Penal Code, 1860", "sectionNumber": "299"},
        "103": {"actName": "Indian Penal Code, 1860", "sectionNumber": "302"},
        "106": {"actName": "Indian Penal Code, 1860", "sectionNumber": "304A"},
        "115": {"actName": "Indian Penal Code, 1860", "sectionNumber": "323"},
        "117": {"actName": "Indian Penal Code, 1860", "sectionNumber": "325"},
        "189": {"actName": "Indian Penal Code, 1860", "sectionNumber": "141"},
        "191": {"actName": "Indian Penal Code, 1860", "sectionNumber": "147"},
        "303": {"actName": "Indian Penal Code, 1860", "sectionNumber": "379"},
        "308": {"actName": "Indian Penal Code, 1860", "sectionNumber": "384"},
        "309": {"actName": "Indian Penal Code, 1860", "sectionNumber": "392"},
        "310": {"actName": "Indian Penal Code, 1860", "sectionNumber": "395"},
        "314": {"actName": "Indian Penal Code, 1860", "sectionNumber": "403"},
        "316": {"actName": "Indian Penal Code, 1860", "sectionNumber": "406"},
        "318": {"actName": "Indian Penal Code, 1860", "sectionNumber": "420"},
        "336": {"actName": "Indian Penal Code, 1860", "sectionNumber": "465"},
        "351": {"actName": "Indian Penal Code, 1860", "sectionNumber": "506"},
    },
    "BNSS": {
        "35": {"actName": "Code of Criminal Procedure, 1973", "sectionNumber": "41A"},
        "187": {"actName": "Code of Criminal Procedure, 1973", "sectionNumber": "167"},
        "479": {"actName": "Code of Criminal Procedure, 1973", "sectionNumber": "436A"},
        "482": {"actName": "Code of Criminal Procedure, 1973", "sectionNumber": "438"},
        "483": {"actName": "Code of Criminal Procedure, 1973", "sectionNumber": "439"},
        "528": {"actName": "Code of Criminal Procedure, 1973", "sectionNumber": "482"},
    },
    "BSA": {
        "61": {"actName": "Indian Evidence Act, 1872", "sectionNumber": "63"},
        "63": {"actName": "Indian Evidence Act, 1872", "sectionNumber": "65B"},
    },
    "IPC": {
        "302": {"actName": "Bharatiya Nyaya Sanhita, 2023", "sectionNumber": "103"},
        "420": {"actName": "Bharatiya Nyaya Sanhita, 2023", "sectionNumber": "318"},
        "406": {"actName": "Bharatiya Nyaya Sanhita, 2023", "sectionNumber": "316"},
    },
    "CRPC": {
        "41A": {"actName": "Bharatiya Nagarik Suraksha Sanhita, 2023", "sectionNumber": "35"},
        "438": {"actName": "Bharatiya Nagarik Suraksha Sanhita, 2023", "sectionNumber": "482"},
        "482": {"actName": "Bharatiya Nagarik Suraksha Sanhita, 2023", "sectionNumber": "528"},
    },
}

PUNISHMENT_REGEX = re.compile(
    r'(?:shall\s+be\s+punished\s+with|punishable\s+with|liable\s+to\s+imprisonment|punished\s+with\s+death|punished\s+with\s+imprisonment)[^\.\n;]+(?:\.|\;|\n)',
    re.IGNORECASE
)


def extract_punishment_clause(text: str) -> Optional[str]:
    """Extract penalty sentence or phrase from substantive provision text."""
    match = PUNISHMENT_REGEX.search(text)
    if match:
        penalty = match.group(0).strip()
        # Clean extra whitespace
        return re.sub(r'\s+', ' ', penalty)
    return None


def extract_subsections_and_clauses(text: str) -> Tuple[List[Dict[str, str]], List[Dict[str, str]]]:
    """
    Extract structured subsection entries '(1)', '(2)' and clause entries '(a)', '(b)'.
    """
    subsections = []
    clauses = []

    # Subsection match: e.g. (1) ... or (2) ...
    sub_matches = list(re.finditer(r'(?:^|\n)\s*\(([0-9]+)\)\s*([^\n]+(?:\n(?!\s*\([0-9a-zA-Z]+\))[^\n]+)*)', text))
    for m in sub_matches:
        subsections.append({
            "number": m.group(1),
            "text": re.sub(r'\s+', ' ', m.group(2).strip()),
        })

    # Clause match: e.g. (a) ... or (b) ...
    clause_matches = list(re.finditer(r'(?:^|\n)\s*\(([a-z]+)\)\s*([^\n]+(?:\n(?!\s*\([0-9a-zA-Z]+\))[^\n]+)*)', text))
    for m in clause_matches:
        clauses.append({
            "label": m.group(1),
            "text": re.sub(r'\s+', ' ', m.group(2).strip()),
        })

    return subsections, clauses


def parse_statute_document(cleaned_doc: Dict[str, Any], source_meta: Dict[str, Any]) -> Dict[str, Any]:
    """
    Parses full cleaned document pages into individual statutory sections.
    Preserves exact section numbers, headings, sub-clauses, and page references.
    """
    source_id = source_meta.get("sourceId", "unknown")
    act_name = source_meta.get("actName", "Unknown Act")
    category = source_meta.get("category", "unclassified")
    effective_from = source_meta.get("effectiveFrom")
    effective_to = source_meta.get("effectiveTo")
    is_current = (effective_to is None)

    # Determine act short code
    if "Nyaya" in act_name:
        act_short_code = "BNS"
    elif "Nagarik" in act_name or "Suraksha" in act_name:
        act_short_code = "BNSS"
    elif "Sakshya" in act_name:
        act_short_code = "BSA"
    elif "Penal" in act_name:
        act_short_code = "IPC"
    elif "Criminal Procedure" in act_name:
        act_short_code = "CRPC"
    elif "Consumer" in act_name:
        act_short_code = "CPA"
    elif "Constitution" in act_name:
        act_short_code = "COI"
    else:
        act_short_code = act_name[:4].upper()

    # Reconstruct text with unambiguous page bounds
    full_text = ""
    page_spans = []  # List of (page_num, start_char, end_char)
    for p in cleaned_doc.get("pages", []):
        p_num = p["page_number"]
        start_pos = len(full_text)
        page_text = p.get("text", "")
        full_text += f"\n<<<NYAYA_PAGE_{p_num}>>>\n" + page_text
        end_pos = len(full_text)
        page_spans.append((p_num, start_pos, end_pos))

    def get_page_for_pos(pos: int) -> int:
        for p_num, s, e in page_spans:
            if s <= pos <= e:
                return p_num
        return page_spans[-1][0] if page_spans else 1

    # Detect Chapters
    chapter_matches = list(re.finditer(r'(?:^|\n)\s*(CHAPTER\s+[IVXLCDM0-9]+[A-Z]?)\s*\n\s*([A-Z\s,–—]+?)\s*(?=\n)', full_text))
    chapters = []
    for cm in chapter_matches:
        chapters.append({
            "chapter": cm.group(1).strip(),
            "title": cm.group(2).strip(),
            "start": cm.start(),
        })

    def get_chapter_for_pos(pos: int) -> Optional[str]:
        current_ch = None
        for ch in chapters:
            if ch["start"] <= pos:
                current_ch = f"{ch['chapter']}: {ch['title']}"
            else:
                break
        return current_ch

    # Primary Section Heading & Body Pattern
    # Matches:
    # 1) '103. Punishment for murder.––(1)...'
    # 2) '1. (1) This Act may be called...'
    # 3) 'Article 21. Protection of life and personal liberty.––...'
    # 4) Footnote bracket prefix e.g. '1[14. Local jurisdiction...'
    pattern_statute = re.compile(
        r'(?:^|\n)\s*(?:(?:\d+\[|\[)?(?:Article\s+)?(\d+[A-Z]?)(?:\])?\.)\s*(?:([A-Z][^\n–—.]*?)[–—.]+|(?=\([0-9a-zA-Z]+\))|([A-Z][A-Za-z\s,]+?\n))',
        re.MULTILINE
    )

    matches = list(pattern_statute.finditer(full_text))

    # Fallback to skip Table of Contents / Arrangement of sections:
    # Look for Section 1 with enactment text "This Act may be called" or "shall be called"
    enactment_start_pos = 0
    for idx, m in enumerate(matches):
        if m.group(1) == "1":
            snippet = full_text[m.start():m.start() + 400]
            if "may be called" in snippet or "shall be called" in snippet:
                enactment_start_pos = m.start()
                matches = matches[idx:]
                break

    parsed_sections: List[Dict[str, Any]] = []
    total_detected = len(matches)
    successfully_parsed = 0
    requires_review = 0
    incomplete_count = 0

    seen_sections = set()

    for i in range(len(matches)):
        m = matches[i]
        sec_num = m.group(1).strip()
        raw_heading = (m.group(2) or m.group(3) or "").strip()

        # Deduplicate identical consecutive section numbers from index tables
        if sec_num in seen_sections and len(matches) > 100:
            # Check if this is the substantive occurrence
            subsequent_same = [k for k in range(i + 1, min(i + 15, len(matches))) if matches[k].group(1) == sec_num]
            if subsequent_same:
                continue

        start_idx = m.end()
        end_idx = matches[i + 1].start() if i + 1 < len(matches) else len(full_text)

        body_text = full_text[start_idx:end_idx]
        # Clean page markers from extracted body
        body_text = re.sub(r'<<<NYAYA_PAGE_\d+>>>\n?', '', body_text).strip()

        # Derive heading if missing (e.g. section 1 or definitions)
        heading = raw_heading
        if not heading:
            if sec_num == "1":
                heading = "Short title, extent and commencement"
            elif sec_num == "2":
                heading = "Definitions"
            else:
                first_line = body_text.split("\n")[0].strip() if body_text else ""
                if len(first_line) > 5 and len(first_line) < 100 and not first_line.startswith("("):
                    heading = first_line
                else:
                    heading = f"Section {sec_num}"

        start_page = get_page_for_pos(m.start())
        end_page = get_page_for_pos(end_idx)
        chapter_name = get_chapter_for_pos(m.start())

        punishment = extract_punishment_clause(body_text)
        subsections, clauses = extract_subsections_and_clauses(body_text)

        # Cross-mapping check
        cross_mapped = CROSS_MAPPINGS.get(act_short_code, {}).get(sec_num, None)

        char_len = len(body_text)
        if char_len < 15:
            incomplete_count += 1
            review_flag = True
        else:
            successfully_parsed += 1
            review_flag = False

        if not raw_heading and sec_num not in ("1", "2"):
            requires_review += 1

        seen_sections.add(sec_num)

        parsed_sections.append({
            "sourceId": source_id,
            "actName": act_name,
            "actShortCode": act_short_code,
            "sectionNumber": sec_num,
            "provisionTitle": heading,
            "provisionText": body_text,
            "chapter": chapter_name,
            "punishmentDetails": punishment,
            "subsections": subsections,
            "clauses": clauses,
            "startPage": start_page,
            "endPage": end_page,
            "charLength": char_len,
            "effectiveFrom": effective_from,
            "effectiveTo": effective_to,
            "isCurrent": is_current,
            "crossMappedProvision": cross_mapped,
            "requiresManualReview": review_flag,
        })

    return {
        "sourceId": source_id,
        "actName": act_name,
        "actShortCode": act_short_code,
        "totalSectionsDetected": total_detected,
        "successfullyParsed": successfully_parsed,
        "requiresManualReview": requires_review,
        "incompleteOrEmpty": incomplete_count,
        "sections": parsed_sections,
    }
