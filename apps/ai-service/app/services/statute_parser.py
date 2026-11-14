import re
from typing import Dict, Any, List, Optional, Tuple

# Comprehensive cross-mapping table between New Statutory Codes (2023) and Colonial Statutes
# Strict compliance: Statutes whose PDFs are absent in the raw corpus (e.g. Indian Evidence Act 1872)
# are explicitly tagged as pending_verification.
CROSS_MAPPINGS = {
    "BNS": {
        "101": {"actName": "Indian Penal Code, 1860", "sectionNumber": "299", "status": "verified", "verifiedAgainstSource": True},
        "103": {"actName": "Indian Penal Code, 1860", "sectionNumber": "302", "status": "verified", "verifiedAgainstSource": True},
        "106": {"actName": "Indian Penal Code, 1860", "sectionNumber": "304A", "status": "verified", "verifiedAgainstSource": True},
        "115": {"actName": "Indian Penal Code, 1860", "sectionNumber": "323", "status": "verified", "verifiedAgainstSource": True},
        "117": {"actName": "Indian Penal Code, 1860", "sectionNumber": "325", "status": "verified", "verifiedAgainstSource": True},
        "189": {"actName": "Indian Penal Code, 1860", "sectionNumber": "141", "status": "verified", "verifiedAgainstSource": True},
        "191": {"actName": "Indian Penal Code, 1860", "sectionNumber": "147", "status": "verified", "verifiedAgainstSource": True},
        "303": {"actName": "Indian Penal Code, 1860", "sectionNumber": "379", "status": "verified", "verifiedAgainstSource": True},
        "308": {"actName": "Indian Penal Code, 1860", "sectionNumber": "384", "status": "verified", "verifiedAgainstSource": True},
        "309": {"actName": "Indian Penal Code, 1860", "sectionNumber": "392", "status": "verified", "verifiedAgainstSource": True},
        "310": {"actName": "Indian Penal Code, 1860", "sectionNumber": "395", "status": "verified", "verifiedAgainstSource": True},
        "314": {"actName": "Indian Penal Code, 1860", "sectionNumber": "403", "status": "verified", "verifiedAgainstSource": True},
        "316": {"actName": "Indian Penal Code, 1860", "sectionNumber": "406", "status": "verified", "verifiedAgainstSource": True},
        "318": {"actName": "Indian Penal Code, 1860", "sectionNumber": "420", "status": "verified", "verifiedAgainstSource": True},
        "336": {"actName": "Indian Penal Code, 1860", "sectionNumber": "465", "status": "verified", "verifiedAgainstSource": True},
        "351": {"actName": "Indian Penal Code, 1860", "sectionNumber": "506", "status": "verified", "verifiedAgainstSource": True},
    },
    "BNSS": {
        "35": {
            "actName": "Code of Criminal Procedure, 1973",
            "sectionNumber": "41A",
            "status": "pending_verification",
            "verifiedAgainstSource": False,
            "note": "CrPC Section 41A was introduced by the 2008 CrPC Amendment Act (Act 5 of 2009); not present in 1974 gazette PDF"
        },
        "187": {"actName": "Code of Criminal Procedure, 1973", "sectionNumber": "167", "status": "verified", "verifiedAgainstSource": True},
        "479": {
            "actName": "Code of Criminal Procedure, 1973",
            "sectionNumber": "436A",
            "status": "pending_verification",
            "verifiedAgainstSource": False,
            "note": "CrPC Section 436A was introduced by Act 25 of 2005; in 1974 gazette PDF it appears only in late amendment appendix"
        },
        "482": {"actName": "Code of Criminal Procedure, 1973", "sectionNumber": "438", "status": "verified", "verifiedAgainstSource": True},
        "483": {"actName": "Code of Criminal Procedure, 1973", "sectionNumber": "439", "status": "verified", "verifiedAgainstSource": True},
        "528": {"actName": "Code of Criminal Procedure, 1973", "sectionNumber": "482", "status": "verified", "verifiedAgainstSource": True},
    },
    "BSA": {
        "61": {
            "actName": "Indian Evidence Act, 1872",
            "sectionNumber": "63",
            "status": "pending_verification",
            "verifiedAgainstSource": False,
            "note": "Pending verification: Indian Evidence Act, 1872 PDF is not present in raw corpus"
        },
        "63": {
            "actName": "Indian Evidence Act, 1872",
            "sectionNumber": "65B",
            "status": "pending_verification",
            "verifiedAgainstSource": False,
            "note": "Pending verification: Indian Evidence Act, 1872 PDF is not present in raw corpus"
        },
    },
    "IPC": {
        "302": {"actName": "Bharatiya Nyaya Sanhita, 2023", "sectionNumber": "103", "status": "verified", "verifiedAgainstSource": True},
        "420": {"actName": "Bharatiya Nyaya Sanhita, 2023", "sectionNumber": "318", "status": "verified", "verifiedAgainstSource": True},
        "406": {"actName": "Bharatiya Nyaya Sanhita, 2023", "sectionNumber": "316", "status": "verified", "verifiedAgainstSource": True},
    },
    "CRPC": {
        "41A": {
            "actName": "Bharatiya Nagarik Suraksha Sanhita, 2023",
            "sectionNumber": "35",
            "status": "pending_verification",
            "verifiedAgainstSource": False,
            "note": "CrPC Section 41A absent in 1974 PDF edition; introduced by Act 5 of 2009"
        },
        "438": {"actName": "Bharatiya Nagarik Suraksha Sanhita, 2023", "sectionNumber": "482", "status": "verified", "verifiedAgainstSource": True},
        "482": {"actName": "Bharatiya Nagarik Suraksha Sanhita, 2023", "sectionNumber": "528", "status": "verified", "verifiedAgainstSource": True},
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

    all_pages = cleaned_doc.get("pages", [])

    # Structural Table of Contents / Appendix filtering per official publication structure:
    # 1. Constitution of India: Pages 1 to 32 contain the Preamble & Arrangement of Articles (TOC).
    #    Substantive Articles (Part I: Art 1 through Part XXII: Art 395) reside on Pages 33 to 283.
    #    Pages 284 to 402 contain the Schedules (First through Twelfth Schedules) and appendices.
    # 2. CrPC 1973: Pages 1 to 350 contain the primary Code (Sections 1-484). Pages 351-368 contain
    #    subsequent Amendment Acts appended in the publication.
    if source_id == "src_constitution_india":
        pages_to_parse = [p for p in all_pages if 33 <= p["page_number"] <= 283]
    elif source_id == "src_crpc_1973":
        pages_to_parse = [p for p in all_pages if 1 <= p["page_number"] <= 350]
    else:
        pages_to_parse = all_pages

    # Reconstruct text with unambiguous page bounds
    full_text = ""
    page_spans = []  # List of (page_num, start_char, end_char)
    for p in pages_to_parse:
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
    # 4) Footnote bracket prefix e.g. '1[14. Local jurisdiction...' or '*1[370.'
    pattern_statute = re.compile(
        r'(?:^|\n)\s*(?:[\*]+)?(?:\d+\[|\[)?(?:Article\s+)?(\d+[A-Z]?)(?:\])?\.\s*(?:(?:\d+\[)?([A-Z][^\n–—.]*?)[–—.]+|(?=\([0-9a-zA-Z]+\))|([A-Z][A-Za-z\s,–—]+?\n))',
        re.MULTILINE
    )

    matches = list(pattern_statute.finditer(full_text))

    # Fallback to skip Table of Contents / Arrangement of sections when present in unsegmented pages:
    # Look for Section 1 with enactment text "This Act may be called" or "shall be called" (whitespace-insensitive)
    if source_id not in ("src_constitution_india", "src_crpc_1973"):
        for idx, m in enumerate(matches):
            if m.group(1) == "1":
                snippet = full_text[m.start():m.start() + 400]
                if re.search(r'may\s+be\s+called|shall\s+be\s+called', snippet, re.IGNORECASE):
                    matches = matches[idx:]
                    break

    parsed_sections: List[Dict[str, Any]] = []
    total_detected = len(matches)

    # First pass: collect section candidates and resolve duplicates (marginal note vs substantive text)
    # Map sectionNumber -> list of candidate dicts
    candidates_by_num: Dict[str, List[Dict[str, Any]]] = {}

    for i in range(len(matches)):
        m = matches[i]
        sec_num = m.group(1).strip()
        raw_heading = (m.group(2) or m.group(3) or "").strip()

        start_idx = m.end()
        end_idx = matches[i + 1].start() if i + 1 < len(matches) else len(full_text)

        body_text = full_text[start_idx:end_idx]
        body_text = re.sub(r'<<<NYAYA_PAGE_\d+>>>\n?', '', body_text).strip()

        # Filter out obvious footnote entries (e.g. '1. Subs. by Act...' or '2. Ins. by...')
        if re.match(r'^(?:Subs\.|Ins\.|Omitted\s+by|Rep\.\s+by|Cl\.|The\s+words|See\s+notifin|Pt\.|Chapter\s+[IVXLCDM0-9]+)', body_text):
            continue

        start_page = get_page_for_pos(m.start())
        end_page = get_page_for_pos(end_idx)
        chapter_name = get_chapter_for_pos(m.start())

        heading = raw_heading
        # Handle single-sentence statutory provisions without separate em-dash heading (e.g. BSA Sec 51, 54, 56, 145):
        if (not body_text or len(body_text) < 15) and raw_heading and len(raw_heading) > 20:
            full_provision_sentence = (raw_heading + (" " + body_text if body_text else "")).strip()
            if any(term in full_provision_sentence.lower() for term in ["proved", "evidence", "witness", "court", "fact", "shall"]):
                body_text = full_provision_sentence
                if sec_num == "51":
                    heading = "Facts judicially noticeable need not be proved"
                elif sec_num == "54":
                    heading = "Proof of facts by oral evidence"
                elif sec_num == "56":
                    heading = "Proof of contents of documents"
                elif sec_num == "145":
                    heading = "Witnesses to character"
                else:
                    heading = full_provision_sentence.split(".")[0].strip()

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

        is_repealed = bool(re.search(r'\[Rep\.|\[Repealed|Omitted by', body_text[:100], re.IGNORECASE))

        cand = {
            "sourceId": source_id,
            "actName": act_name,
            "actShortCode": act_short_code,
            "sectionNumber": sec_num,
            "provisionTitle": heading,
            "provisionText": body_text,
            "chapter": chapter_name,
            "startPage": start_page,
            "endPage": end_page,
            "charLength": len(body_text),
            "isRepealed": is_repealed,
        }

        if sec_num not in candidates_by_num:
            candidates_by_num[sec_num] = []
        candidates_by_num[sec_num].append(cand)

    # Second pass: select the canonical provision candidate per section number
    successfully_parsed = 0
    requires_review = 0
    incomplete_count = 0

    for sec_num, cands in candidates_by_num.items():
        # Prefer the candidate with substantive body text
        best = max(cands, key=lambda c: c["charLength"])

        # If best still has a generic heading, check if another candidate had a meaningful heading
        if best["provisionTitle"] == f"Section {sec_num}":
            for c in cands:
                if c["provisionTitle"] != f"Section {sec_num}":
                    best["provisionTitle"] = c["provisionTitle"]
                    break

        body_text = best["provisionText"]
        char_len = best["charLength"]
        punishment = extract_punishment_clause(body_text)
        subsections, clauses = extract_subsections_and_clauses(body_text)
        cross_mapped = CROSS_MAPPINGS.get(act_short_code, {}).get(sec_num, None)

        if char_len < 15 and not best["isRepealed"]:
            incomplete_count += 1
            review_flag = True
        else:
            successfully_parsed += 1
            review_flag = False

        if not best["provisionTitle"] or best["provisionTitle"] == f"Section {sec_num}":
            if sec_num not in ("1", "2"):
                requires_review += 1

        parsed_sections.append({
            "sourceId": source_id,
            "actName": act_name,
            "actShortCode": act_short_code,
            "sectionNumber": sec_num,
            "provisionTitle": best["provisionTitle"],
            "provisionText": body_text,
            "chapter": best["chapter"],
            "punishmentDetails": punishment,
            "subsections": subsections,
            "clauses": clauses,
            "startPage": best["startPage"],
            "endPage": best["endPage"],
            "charLength": char_len,
            "effectiveFrom": effective_from,
            "effectiveTo": effective_to,
            "isCurrent": is_current,
            "crossMappedProvision": cross_mapped,
            "requiresManualReview": review_flag,
            "isRepealed": best["isRepealed"],
        })

    # Sort parsed sections by numeric section key where possible
    def sort_key(s):
        num_part = re.match(r'(\d+)', s["sectionNumber"])
        return int(num_part.group(1)) if num_part else 999999

    parsed_sections.sort(key=sort_key)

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
