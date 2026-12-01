import re
from typing import List, Dict, Any, Optional, Tuple

from app.schemas.document_intelligence import (
    ClassificationResult,
    DocumentIntelligenceRequest,
)
from app.services.legal_reference_extractor import (
    default_legal_reference_extractor,
)
from app.services.metadata_validation import (
    clean_text,
    normalize_date,
    parse_monetary_amount,
    build_field_item,
)


class MetadataExtractor:
    """
    Deterministic rule-based legal metadata extraction engine.
    Extracts common metadata, category-specific metadata, and verifies
    field-level provenance against source paragraphs and pages.
    """

    def __init__(self):
        self.ref_extractor = default_legal_reference_extractor

    def extract(
        self,
        request: DocumentIntelligenceRequest,
        classification: ClassificationResult,
    ) -> Tuple[Dict[str, Any], Dict[str, Any], List[Dict[str, Any]]]:
        """
        Main entry point for extracting:
        1. Common metadata (across all legal docs)
        2. Category-specific metadata (FIR, Notice, Judgment, Contract, etc.)
        3. Legal references (Statutes, Sections, Articles)
        """
        paragraphs = request.paragraphs or []
        first_page_text = ""
        if request.pages and len(request.pages) > 0:
            first_page_text = request.pages[0].get("text", "")

        # 1. Extract legal statutory references across all paragraphs
        legal_references = self.ref_extractor.extract_from_paragraphs(paragraphs)

        # 2. Extract common metadata
        common_metadata = self._extract_common_metadata(
            paragraphs, first_page_text, classification, legal_references
        )

        # 3. Extract category-specific metadata based on classification
        doc_type = classification.document_type
        doc_cat = classification.document_category

        category_metadata: Dict[str, Any] = {}

        if doc_cat == "CRIMINAL" or doc_type in ["FIR", "POLICE_COMPLAINT"]:
            if doc_type in ["FIR", "POLICE_COMPLAINT"]:
                category_metadata = self._extract_fir_metadata(paragraphs, legal_references)
            elif doc_type == "BAIL_APPLICATION":
                category_metadata = self._extract_bail_metadata(paragraphs, legal_references)
            elif doc_type == "CHARGE_SHEET":
                category_metadata = self._extract_chargesheet_metadata(paragraphs, legal_references)
            elif doc_type in ["CRIMINAL_JUDGMENT", "CRIMINAL_ORDER", "BAIL_ORDER"]:
                category_metadata = self._extract_judgment_metadata(paragraphs, legal_references, is_criminal=True)
            else:
                category_metadata = self._extract_fir_metadata(paragraphs, legal_references)

        elif doc_cat == "CIVIL":
            if doc_type in ["CIVIL_JUDGMENT", "CIVIL_ORDER"]:
                category_metadata = self._extract_judgment_metadata(paragraphs, legal_references, is_criminal=False)
            elif doc_type == "AFFIDAVIT":
                category_metadata = self._extract_affidavit_metadata(paragraphs)
            elif doc_type == "WRITTEN_STATEMENT":
                category_metadata = self._extract_written_statement_metadata(paragraphs)
            else:
                category_metadata = self._extract_civil_pleading_metadata(paragraphs)

        elif doc_cat == "LEGAL_NOTICE":
            category_metadata = self._extract_notice_metadata(paragraphs, legal_references)

        elif doc_cat == "CONTRACT":
            category_metadata = self._extract_contract_metadata(paragraphs)

        elif doc_cat == "LEGISLATION":
            category_metadata = self._extract_legislation_metadata(paragraphs, legal_references)

        else:
            category_metadata = {}

        return common_metadata, category_metadata, legal_references

    # =========================================================================
    # PART A: COMMON METADATA EXTRACTION
    # =========================================================================

    def _extract_common_metadata(
        self,
        paragraphs: List[Dict[str, Any]],
        first_page_text: str,
        classification: ClassificationResult,
        legal_references: List[Dict[str, Any]],
    ) -> Dict[str, Any]:
        meta: Dict[str, Any] = {}

        # 1. Document Title
        title_item = self._extract_document_title(paragraphs, first_page_text, classification)
        if title_item:
            meta["documentTitle"] = title_item

        # 2. Document Date
        date_item = self._extract_document_date(paragraphs)
        if date_item:
            meta["documentDate"] = date_item

        # 3. Case / Registration / Filing Number
        case_num_item = self._extract_case_number(paragraphs)
        if case_num_item:
            meta["caseNumber"] = case_num_item

        # 4. Forum / Authority / Court Name
        forum_item = self._extract_forum(paragraphs)
        if forum_item:
            meta["courtOrAuthority"] = forum_item

        # 5. District & State
        dist_state_item = self._extract_district_state(paragraphs)
        if dist_state_item:
            meta["jurisdiction"] = dist_state_item

        # 6. Parties (Primary & Secondary)
        parties_item = self._extract_parties(paragraphs)
        if parties_item:
            meta["parties"] = parties_item

        # 7. Advocate / Counsel
        advocates_item = self._extract_advocates(paragraphs)
        if advocates_item:
            meta["advocates"] = advocates_item

        # 8. Judge / Presiding Officer
        judges_item = self._extract_judges(paragraphs)
        if judges_item:
            meta["judges"] = judges_item

        # 9. Important Dates
        imp_dates = self._extract_important_dates(paragraphs)
        if imp_dates:
            meta["importantDates"] = imp_dates

        return meta

    def _extract_document_title(
        self,
        paragraphs: List[Dict[str, Any]],
        first_page_text: str,
        classification: ClassificationResult,
    ) -> Optional[Dict[str, Any]]:
        # Check first 5 paragraphs for heading/title
        for i, p in enumerate(paragraphs[:5]):
            text = clean_text(p.get("text", ""))
            if len(text) > 5 and len(text) < 150:
                lines = [l.strip() for l in text.split("\n") if l.strip()]
                for l in lines:
                    upper_l = l.upper()
                    if any(kw in upper_l for kw in [
                        "FIRST INFORMATION REPORT", "LEGAL NOTICE", "BAIL APPLICATION",
                        "WRITTEN STATEMENT", "AFFIDAVIT", "NON-DISCLOSURE AGREEMENT",
                        "COMMERCIAL LEASE AGREEMENT", "EMPLOYMENT AGREEMENT",
                        "IN THE SUPREME COURT", "IN THE HIGH COURT", "IN THE COURT OF"
                    ]):
                        return build_field_item(
                            value=l,
                            confidence=0.95,
                            evidence=l,
                            page_number=p.get("pageNumber", 1),
                            paragraph_index=p.get("paragraphIndex", i),
                            paragraphs=paragraphs,
                        )

        # Fallback to classification type display name
        if classification.document_type != "UNKNOWN":
            return build_field_item(
                value=classification.document_type.replace("_", " ").title(),
                confidence=0.70,
                evidence=None,
                page_number=1,
                paragraph_index=0,
                extraction_method="INFERRED",
                paragraphs=paragraphs,
            )
        return None

    def _extract_document_date(
        self, paragraphs: List[Dict[str, Any]]
    ) -> Optional[Dict[str, Any]]:
        date_patterns = [
            r"\bDate(?:d)?\s*[:.-]?\s*([0-9]{1,2}[./-][0-9]{1,2}[./-][0-9]{2,4}|[0-9]{1,2}(?:st|nd|rd|th)?\s+(?:day\s+of\s+)?[A-Za-z]+,?\s+[0-9]{4})\b",
            r"\bDate\s+of\s+Execution\s*[:.-]?\s*([0-9]{1,2}[./-][0-9]{1,2}[./-][0-9]{2,4}|[0-9]{1,2}(?:st|nd|rd|th)?\s+[A-Za-z]+,?\s+[0-9]{4})\b",
            r"\bDated\s+this\s+([0-9]{1,2}(?:st|nd|rd|th)?\s+day\s+of\s+[A-Za-z]+,?\s+[0-9]{4})\b",
            r"\bDate\s+of\s+Incident\s*[:.-]?\s*([0-9]{1,2}[./-][0-9]{1,2}[./-][0-9]{2,4}|[0-9]{1,2}(?:st|nd|rd|th)?\s+[A-Za-z]+,?\s+[0-9]{4})\b",
        ]

        # Scan first 10 and last 3 paragraphs
        scan_indices = list(range(min(10, len(paragraphs))))
        if len(paragraphs) > 10:
            scan_indices.extend(range(max(10, len(paragraphs) - 3), len(paragraphs)))

        for idx in scan_indices:
            p = paragraphs[idx]
            text = p.get("text", "")
            for pat in date_patterns:
                m = re.search(pat, text, re.IGNORECASE)
                if m:
                    raw_val = m.group(1).strip()
                    iso_date, raw_str = normalize_date(raw_val)
                    return build_field_item(
                        value={
                            "isoDate": iso_date,
                            "rawDate": raw_str,
                        },
                        confidence=0.92,
                        evidence=m.group(0),
                        page_number=p.get("pageNumber", 1),
                        paragraph_index=p.get("paragraphIndex", idx),
                        paragraphs=paragraphs,
                    )

        # General date scan on first 3 paragraphs
        for idx in range(min(3, len(paragraphs))):
            p = paragraphs[idx]
            text = p.get("text", "")
            m_gen = re.search(r"\b(0?[1-9]|[12]\d|3[01])(?:st|nd|rd|th)?\s+([A-Za-z]+),?\s+(19\d{2}|20\d{2})\b", text)
            if m_gen:
                iso_date, raw_str = normalize_date(m_gen.group(0))
                if iso_date:
                    return build_field_item(
                        value={"isoDate": iso_date, "rawDate": raw_str},
                        confidence=0.85,
                        evidence=m_gen.group(0),
                        page_number=p.get("pageNumber", 1),
                        paragraph_index=p.get("paragraphIndex", idx),
                        paragraphs=paragraphs,
                    )

        return None

    def _extract_case_number(
        self, paragraphs: List[Dict[str, Any]]
    ) -> Optional[Dict[str, Any]]:
        patterns = [
            # High Court / Supreme Court formats
            r"\b((?:W\.?P\.?\s*(?:\([A-Za-z]+\))?|Crl\.?\s*(?:A|Misc|Rev|Pet)?\.?|Civil\s+Suit|CS\s*(?:\(OS\))?|ARB\.?\s*P\.?|SLP\s*(?:\(Crl?\))?|O\.?A\.?|Criminal\s+Appeal|First\s+Appeal|FAO|RFA|LPA|Mat\.?\s*App\.?)\s*(?:No\.?)?\s*(\d+[\d/–-]*\s*(?:of|/)\s*(?:19\d{2}|20\d{2})))\b",
            # FIR Number
            r"\b(FIR\b\s*(?:No\.?|Number)?\s*[:.-]?\s*([A-Za-z0-9/–-]+(?:\s*(?:of|/)\s*(?:19\d{2}|20\d{2}))?))\b",
            # General Case / Suit No.
            r"\b(Case\s+No\.?\s*[:.-]?\s*([A-Za-z0-9/–-]+(?:\s*(?:of|/)\s*(?:19\d{2}|20\d{2}))?))\b",
            r"\b(Suit\s+No\.?\s*[:.-]?\s*([A-Za-z0-9/–-]+(?:\s*(?:of|/)\s*(?:19\d{2}|20\d{2}))?))\b",
        ]

        for idx in range(min(8, len(paragraphs))):
            p = paragraphs[idx]
            text = p.get("text", "")
            for pat in patterns:
                m = re.search(pat, text, re.IGNORECASE)
                if m:
                    full_match = m.group(1).strip()
                    norm_num = re.sub(r"\s+", " ", full_match)
                    return build_field_item(
                        value=norm_num,
                        confidence=0.94,
                        evidence=full_match,
                        page_number=p.get("pageNumber", 1),
                        paragraph_index=p.get("paragraphIndex", idx),
                        paragraphs=paragraphs,
                    )
        return None

    def _extract_forum(
        self, paragraphs: List[Dict[str, Any]]
    ) -> Optional[Dict[str, Any]]:
        forum_patterns = [
            r"\b(IN\s+THE\s+SUPREME\s+COURT\s+OF\s+INDIA)\b",
            r"\b(IN\s+THE\s+HIGH\s+COURT\s+OF\s+[A-Za-z\s]+?(?:AT\s+[A-Za-z\s]+)?)\b",
            r"\b(IN\s+THE\s+COURT\s+OF\s+[A-Za-z\s.]+?(?:JUDGE|MAGISTRATE))\b",
            r"\b(DISTRICT\s+(?:&|AND)?\s+SESSIONS\s+COURT[A-Za-z\s,]*)\b",
            r"\b(BEFORE\s+THE\s+NATIONAL\s+COMPANY\s+LAW\s+TRIBUNAL[A-Za-z\s,]*)\b",
            r"\b(POLICE\s+STATION\s*[:.-]?\s*[A-Za-z\s]+)\b",
        ]

        for idx in range(min(6, len(paragraphs))):
            p = paragraphs[idx]
            text = p.get("text", "")
            for pat in forum_patterns:
                m = re.search(pat, text, re.IGNORECASE)
                if m:
                    forum_name = clean_text(m.group(1))
                    return build_field_item(
                        value=forum_name,
                        confidence=0.92,
                        evidence=m.group(1),
                        page_number=p.get("pageNumber", 1),
                        paragraph_index=p.get("paragraphIndex", idx),
                        paragraphs=paragraphs,
                    )
        return None

    def _extract_district_state(
        self, paragraphs: List[Dict[str, Any]]
    ) -> Optional[Dict[str, Any]]:
        dist_pat = r"\bDistrict\s*[:.-]?\s*([A-Za-z\s]+?)(?:,|\n|State|$)"
        state_pat = r"\bState\s*[:.-]?\s*([A-Za-z\s]+?)(?:,|\n|$)"

        district = None
        state = None
        evidence_str = ""
        p_num = 1
        p_idx = 0

        for idx in range(min(10, len(paragraphs))):
            p = paragraphs[idx]
            text = p.get("text", "")
            if not district:
                m_d = re.search(dist_pat, text, re.IGNORECASE)
                if m_d:
                    district = clean_text(m_d.group(1))
                    evidence_str += m_d.group(0) + " "
                    p_num = p.get("pageNumber", 1)
                    p_idx = p.get("paragraphIndex", idx)
            if not state:
                m_s = re.search(state_pat, text, re.IGNORECASE)
                if m_s:
                    state = clean_text(m_s.group(1))
                    evidence_str += m_s.group(0) + " "
                    p_num = p.get("pageNumber", 1)
                    p_idx = p.get("paragraphIndex", idx)

            if district and state:
                break

        if district or state:
            return build_field_item(
                value={"district": district, "state": state},
                confidence=0.88,
                evidence=evidence_str.strip() or None,
                page_number=p_num,
                paragraph_index=p_idx,
                paragraphs=paragraphs,
            )
        return None

    def _extract_parties(
        self, paragraphs: List[Dict[str, Any]]
    ) -> Optional[Dict[str, Any]]:
        # Check for VERSUS / VS pattern in first 8 paragraphs
        vs_pattern = re.compile(
            r"([^\n\r]+?)\s*(?:\.\.\.\s*(?:Petitioner|Appellant|Plaintiff|Applicant|Complainant))?\s*\n?\s*(?:VERSUS|VS\.?|V/S|\.\.\.versus\.\.\.)\s*\n?\s*([^\n\r]+?)(?:\s*\.\.\.\s*(?:Respondent|Defendant|Accused|Opposite\s+Party)|$)",
            re.IGNORECASE,
        )

        for idx in range(min(8, len(paragraphs))):
            p = paragraphs[idx]
            text = p.get("text", "")
            m = vs_pattern.search(text)
            if m:
                p1 = clean_text(m.group(1))
                p2 = clean_text(m.group(2))
                if len(p1) > 2 and len(p2) > 2:
                    return build_field_item(
                        value={
                            "primaryParty": p1,
                            "secondaryParty": p2,
                            "type": "LITIGATION_PARTIES",
                        },
                        confidence=0.91,
                        evidence=m.group(0),
                        page_number=p.get("pageNumber", 1),
                        paragraph_index=p.get("paragraphIndex", idx),
                        paragraphs=paragraphs,
                    )

        # Check for Contract BETWEEN ... AND ... pattern
        between_pattern = re.compile(
            r"\bBETWEEN\s*[:\n]\s*([^\n,]+?)(?:,|\s+hereinafter|\s*\n)\s*(?:AND|WITH)\s*([^\n,]+?)(?:,|\s+hereinafter|\s*\n)",
            re.IGNORECASE,
        )
        for idx in range(min(6, len(paragraphs))):
            p = paragraphs[idx]
            text = p.get("text", "")
            m = between_pattern.search(text)
            if m:
                p1 = clean_text(m.group(1))
                p2 = clean_text(m.group(2))
                if len(p1) > 2 and len(p2) > 2:
                    return build_field_item(
                        value={
                            "party1": p1,
                            "party2": p2,
                            "type": "CONTRACTING_PARTIES",
                        },
                        confidence=0.90,
                        evidence=m.group(0),
                        page_number=p.get("pageNumber", 1),
                        paragraph_index=p.get("paragraphIndex", idx),
                        paragraphs=paragraphs,
                    )

        return None

    def _extract_advocates(
        self, paragraphs: List[Dict[str, Any]]
    ) -> Optional[Dict[str, Any]]:
        advocates: List[str] = []
        evidence_list: List[str] = []
        p_num = 1
        p_idx = 0

        adv_pat = re.compile(
            r"(?:Advocate|Counsel|Adv\.)\s*(?:for\s+(?:the\s+)?(?:Petitioner|Appellant|Plaintiff|Applicant|Complainant|Respondent|Defendant|Accused|State))?\s*[:.-]?\s*([A-Z][a-zA-Z\s.,]+?)(?:\n|;|,\s*Advocate|$)",
            re.IGNORECASE,
        )

        for idx in range(min(12, len(paragraphs))):
            p = paragraphs[idx]
            text = p.get("text", "")
            matches = adv_pat.findall(text)
            for match in matches:
                name = clean_text(match)
                if len(name) > 3 and name not in advocates and len(name) < 50:
                    advocates.append(name)
                    evidence_list.append(name)
                    p_num = p.get("pageNumber", 1)
                    p_idx = p.get("paragraphIndex", idx)

        if advocates:
            return build_field_item(
                value=advocates,
                confidence=0.87,
                evidence=", ".join(evidence_list),
                page_number=p_num,
                paragraph_index=p_idx,
                paragraphs=paragraphs,
            )
        return None

    def _extract_judges(
        self, paragraphs: List[Dict[str, Any]]
    ) -> Optional[Dict[str, Any]]:
        judge_patterns = [
            r"\b(?:HON(?:'|\s*)BLE\s+)?(?:MR\.?|MS\.?|MRS\.?)?\s*JUSTICE\s+([A-Z\s.]+?)(?:\n|,|;|$)",
            r"\bCORAM\s*:\s*([^\n;]+)",
            r"\bBEFORE\s*:\s*(?:HON(?:'|\s*)BLE\s+)?(?:MR\.?|MS\.?|MRS\.?)?\s*JUSTICE\s+([A-Z\s.]+)",
        ]

        judges: List[str] = []
        ev_str = ""
        p_num = 1
        p_idx = 0

        for idx in range(min(8, len(paragraphs))):
            p = paragraphs[idx]
            text = p.get("text", "")
            for pat in judge_patterns:
                m = re.search(pat, text, re.IGNORECASE)
                if m:
                    val = clean_text(m.group(1))
                    if len(val) > 3 and len(val) < 60 and val not in judges:
                        judges.append(val)
                        ev_str += m.group(0) + "; "
                        p_num = p.get("pageNumber", 1)
                        p_idx = p.get("paragraphIndex", idx)

        if judges:
            return build_field_item(
                value=judges,
                confidence=0.91,
                evidence=ev_str.strip("; "),
                page_number=p_num,
                paragraph_index=p_idx,
                paragraphs=paragraphs,
            )
        return None

    def _extract_important_dates(
        self, paragraphs: List[Dict[str, Any]]
    ) -> List[Dict[str, Any]]:
        dates_found: List[Dict[str, Any]] = []
        seen_dates = set()

        date_pat = re.compile(
            r"\b(0?[1-9]|[12]\d|3[01])(?:st|nd|rd|th)?\s+(?:day\s+of\s+)?([A-Za-z]+),?\s+(19\d{2}|20\d{2})\b"
        )

        for idx, p in enumerate(paragraphs):
            text = p.get("text", "")
            for m in date_pat.finditer(text):
                raw = m.group(0)
                iso, _ = normalize_date(raw)
                if iso and iso not in seen_dates:
                    seen_dates.add(iso)
                    dates_found.append(
                        build_field_item(
                            value={"isoDate": iso, "raw": raw},
                            confidence=0.88,
                            evidence=raw,
                            page_number=p.get("pageNumber", 1),
                            paragraph_index=p.get("paragraphIndex", idx),
                            paragraphs=paragraphs,
                        )
                    )
            if len(dates_found) >= 5:
                break

        return dates_found

    # =========================================================================
    # PART B: CATEGORY-SPECIFIC METADATA EXTRACTION
    # =========================================================================

    def _extract_fir_metadata(
        self, paragraphs: List[Dict[str, Any]], legal_references: List[Dict[str, Any]]
    ) -> Dict[str, Any]:
        result: Dict[str, Any] = {}

        # 1. FIR Number
        for idx in range(min(8, len(paragraphs))):
            p = paragraphs[idx]
            text = p.get("text", "")
            m = re.search(r"\bFIR\b\s*(?:No\.?|Number)?\s*[:.-]?\s*([A-Za-z0-9/–-]+(?:\s*(?:of|/)\s*(?:19\d{2}|20\d{2}))?)", text, re.IGNORECASE)
            if m:
                result["firNumber"] = build_field_item(
                    value=clean_text(m.group(1)),
                    confidence=0.96,
                    evidence=m.group(0),
                    page_number=p.get("pageNumber", 1),
                    paragraph_index=p.get("paragraphIndex", idx),
                    paragraphs=paragraphs,
                )
                break

        # 2. Police Station
        for idx in range(min(8, len(paragraphs))):
            p = paragraphs[idx]
            text = p.get("text", "")
            m = re.search(r"\b(?:Police\s+Station|P\.S\.?|Thana)\s*[:.-]?\s*([A-Za-z\s]+?)(?:,|\n|District|$)", text, re.IGNORECASE)
            if m:
                result["policeStation"] = build_field_item(
                    value=clean_text(m.group(1)),
                    confidence=0.93,
                    evidence=m.group(0),
                    page_number=p.get("pageNumber", 1),
                    paragraph_index=p.get("paragraphIndex", idx),
                    paragraphs=paragraphs,
                )
                break

        # 3. Complainant
        for idx in range(min(12, len(paragraphs))):
            p = paragraphs[idx]
            text = p.get("text", "")
            m = re.search(r"\b(?:Complainant|Informant|Name\s+of\s+Complainant)\s*[:.-]?\s*([A-Za-z\s.]+?)(?:,|\n|Age|S/o|D/o|W/o|$)", text, re.IGNORECASE)
            if m:
                val = clean_text(m.group(1))
                if len(val) > 2:
                    result["complainant"] = build_field_item(
                        value=val,
                        confidence=0.90,
                        evidence=m.group(0),
                        page_number=p.get("pageNumber", 1),
                        paragraph_index=p.get("paragraphIndex", idx),
                        paragraphs=paragraphs,
                    )
                    break

        # 4. Accused
        for idx in range(min(12, len(paragraphs))):
            p = paragraphs[idx]
            text = p.get("text", "")
            m = re.search(r"\b(?:Accused|Name\s+of\s+Accused|Details\s+of\s+Accused)\s*[:.-]?\s*([A-Za-z\s.,\d]+?)(?:,|\n|Age|S/o|D/o|W/o|$)", text, re.IGNORECASE)
            if m:
                val = clean_text(m.group(1))
                if len(val) > 2:
                    result["accused"] = build_field_item(
                        value=val,
                        confidence=0.88,
                        evidence=m.group(0),
                        page_number=p.get("pageNumber", 1),
                        paragraph_index=p.get("paragraphIndex", idx),
                        paragraphs=paragraphs,
                    )
                    break

        # 5. Investigating Officer
        for idx in range(len(paragraphs)):
            p = paragraphs[idx]
            text = p.get("text", "")
            m = re.search(r"\b(?:Investigating\s+Officer|I\.?O\.?)\s*[:.-]?\s*([A-Za-z\s.\-]+?)(?:,|\n|;|$)", text, re.IGNORECASE)
            if m:
                val = clean_text(m.group(1))
                if len(val) > 2 and len(val) < 50:
                    result["investigatingOfficer"] = build_field_item(
                        value=val,
                        confidence=0.89,
                        evidence=m.group(0),
                        page_number=p.get("pageNumber", 1),
                        paragraph_index=p.get("paragraphIndex", idx),
                        paragraphs=paragraphs,
                    )
                    break

        # 6. Sections Mentioned from legal_references
        sections = [ref["referenceText"] for ref in legal_references if ref.get("actShortCode") in ["IPC", "BNS", "CRPC", "BNSS"]]
        if sections:
            result["sectionsMentioned"] = build_field_item(
                value=sections,
                confidence=0.95,
                evidence=", ".join(sections[:3]),
                page_number=legal_references[0].get("pageNumber", 1) if legal_references else 1,
                paragraph_index=legal_references[0].get("paragraphIndex", 0) if legal_references else 0,
                paragraphs=paragraphs,
            )

        return result

    def _extract_notice_metadata(
        self, paragraphs: List[Dict[str, Any]], legal_references: List[Dict[str, Any]]
    ) -> Dict[str, Any]:
        result: Dict[str, Any] = {}

        # 1. Notice Date
        for idx in range(min(5, len(paragraphs))):
            p = paragraphs[idx]
            text = p.get("text", "")
            m = re.search(r"\bDate(?:d)?\s*[:.-]?\s*([0-9]{1,2}[./-][0-9]{1,2}[./-][0-9]{2,4}|[0-9]{1,2}(?:st|nd|rd|th)?\s+[A-Za-z]+,?\s+[0-9]{4})\b", text, re.IGNORECASE)
            if m:
                iso, raw = normalize_date(m.group(1))
                result["noticeDate"] = build_field_item(
                    value={"isoDate": iso, "raw": raw},
                    confidence=0.94,
                    evidence=m.group(0),
                    page_number=p.get("pageNumber", 1),
                    paragraph_index=p.get("paragraphIndex", idx),
                    paragraphs=paragraphs,
                )
                break

        # 2. Sender / Client Name
        for idx in range(min(8, len(paragraphs))):
            p = paragraphs[idx]
            text = p.get("text", "")
            m = re.search(r"(?:Under\s+instructions\s+from\s+and\s+on\s+behalf\s+of\s+(?:our|my)\s+client[,\s]+)([^\n,]+)", text, re.IGNORECASE)
            if m:
                sender_val = clean_text(m.group(1))
                result["senderName"] = build_field_item(
                    value=sender_val,
                    confidence=0.92,
                    evidence=m.group(0),
                    page_number=p.get("pageNumber", 1),
                    paragraph_index=p.get("paragraphIndex", idx),
                    paragraphs=paragraphs,
                )
                break

        # 3. Sender Advocate
        for idx in range(min(6, len(paragraphs))):
            p = paragraphs[idx]
            text = p.get("text", "")
            m = re.search(r"\b(?:From\s*:\s*)?([A-Z][a-zA-Z\s.]+),?\s*Advocate\b", text, re.IGNORECASE)
            if m:
                result["senderAdvocate"] = build_field_item(
                    value=clean_text(m.group(1)),
                    confidence=0.90,
                    evidence=m.group(0),
                    page_number=p.get("pageNumber", 1),
                    paragraph_index=p.get("paragraphIndex", idx),
                    paragraphs=paragraphs,
                )
                break

        # 4. Recipient Name
        for idx in range(min(8, len(paragraphs))):
            p = paragraphs[idx]
            text = p.get("text", "")
            m = re.search(r"\bTo,?\s*\n\s*([A-Z][a-zA-Z0-9\s.,&]+?)(?:\n|,|Address|$)", text, re.IGNORECASE)
            if m:
                rec_val = clean_text(m.group(1))
                if len(rec_val) > 2:
                    result["recipientName"] = build_field_item(
                        value=rec_val,
                        confidence=0.90,
                        evidence=m.group(0),
                        page_number=p.get("pageNumber", 1),
                        paragraph_index=p.get("paragraphIndex", idx),
                        paragraphs=paragraphs,
                    )
                    break

        # 5. Response Deadline
        for idx in range(len(paragraphs)):
            p = paragraphs[idx]
            text = p.get("text", "")
            m = re.search(r"\bwithin\s+(\d+)\s*(?:days|business\s+days|working\s+days)\b", text, re.IGNORECASE)
            if m:
                days = int(m.group(1))
                result["responseDeadline"] = build_field_item(
                    value={"days": days, "text": f"{days} days"},
                    confidence=0.95,
                    evidence=m.group(0),
                    page_number=p.get("pageNumber", 1),
                    paragraph_index=p.get("paragraphIndex", idx),
                    paragraphs=paragraphs,
                )
                break

        # 6. Disputed / Claimed Amount
        for idx in range(len(paragraphs)):
            p = paragraphs[idx]
            text = p.get("text", "")
            m_amt = re.search(r"(?:Rs\.?|INR|₹)\s*([\d,]+(?:\.\d{1,2})?)", text, re.IGNORECASE)
            if m_amt:
                amt = parse_monetary_amount(m_amt.group(0))
                if amt and amt > 0:
                    result["claimedAmount"] = build_field_item(
                        value={"amount": amt, "formatted": m_amt.group(0).strip()},
                        confidence=0.91,
                        evidence=m_amt.group(0),
                        page_number=p.get("pageNumber", 1),
                        paragraph_index=p.get("paragraphIndex", idx),
                        paragraphs=paragraphs,
                    )
                    break

        # 7. Relevant Legal Provisions
        provisions = [ref["referenceText"] for ref in legal_references]
        if provisions:
            result["legalProvisionsMentioned"] = build_field_item(
                value=provisions,
                confidence=0.94,
                evidence=", ".join(provisions[:3]),
                page_number=legal_references[0].get("pageNumber", 1) if legal_references else 1,
                paragraph_index=legal_references[0].get("paragraphIndex", 0) if legal_references else 0,
                paragraphs=paragraphs,
            )

        return result

    def _extract_judgment_metadata(
        self,
        paragraphs: List[Dict[str, Any]],
        legal_references: List[Dict[str, Any]],
        is_criminal: bool = False,
    ) -> Dict[str, Any]:
        result: Dict[str, Any] = {}

        # 1. Bench Strength & Judges
        judges_item = self._extract_judges(paragraphs)
        if judges_item:
            j_list = judges_item["value"]
            bench_type = "SINGLE_BENCH" if len(j_list) == 1 else "DIVISION_BENCH" if len(j_list) == 2 else "FULL_BENCH"
            result["bench"] = build_field_item(
                value={"strength": len(j_list), "type": bench_type, "judges": j_list},
                confidence=judges_item["confidence"],
                evidence=judges_item["source"]["evidence"] if judges_item.get("source") else None,
                page_number=judges_item["source"]["pageNumber"] if judges_item.get("source") else 1,
                paragraph_index=judges_item["source"]["paragraphIndex"] if judges_item.get("source") else 0,
                paragraphs=paragraphs,
            )

        # 2. Nature of Disposal
        disposal_patterns = [
            (r"\bpetition\s+(?:is\s+)?allowed\b", "ALLOWED"),
            (r"\bappeal\s+(?:is\s+)?allowed\b", "ALLOWED"),
            (r"\bbail\s+(?:is\s+)?granted\b", "BAIL_GRANTED"),
            (r"\bbail\s+(?:is\s+)?rejected\b", "BAIL_REJECTED"),
            (r"\bpetition\s+(?:is\s+)?dismissed\b", "DISMISSED"),
            (r"\bappeal\s+(?:is\s+)?dismissed\b", "DISMISSED"),
            (r"\bdisposed\s+of\b", "DISPOSED_OF"),
            (r"\binterim\s+stay\s+granted\b", "INTERIM_STAY"),
        ]

        # Scan end of document (last 5 paragraphs)
        end_paras = paragraphs[-5:] if len(paragraphs) >= 5 else paragraphs
        for idx, p in enumerate(end_paras):
            text = p.get("text", "")
            for pat, disp_type in disposal_patterns:
                m = re.search(pat, text, re.IGNORECASE)
                if m:
                    result["natureOfDisposal"] = build_field_item(
                        value=disp_type,
                        confidence=0.92,
                        evidence=m.group(0),
                        page_number=p.get("pageNumber", 1),
                        paragraph_index=p.get("paragraphIndex", idx),
                        paragraphs=paragraphs,
                    )
                    break
            if "natureOfDisposal" in result:
                break

        # 3. Statutes Mentioned
        statutes = list(set([ref["actName"] for ref in legal_references]))
        if statutes:
            result["statutesMentioned"] = build_field_item(
                value=statutes,
                confidence=0.95,
                evidence=", ".join(statutes[:3]),
                page_number=1,
                paragraph_index=0,
                paragraphs=paragraphs,
            )

        return result

    def _extract_contract_metadata(
        self, paragraphs: List[Dict[str, Any]]
    ) -> Dict[str, Any]:
        result: Dict[str, Any] = {}

        # 1. Execution / Agreement Date
        for idx in range(min(6, len(paragraphs))):
            p = paragraphs[idx]
            text = p.get("text", "")
            m = re.search(r"\b(?:made\s+and\s+entered\s+into\s+on\s+this|dated)\s+([0-9]{1,2}(?:st|nd|rd|th)?\s+day\s+of\s+[A-Za-z]+,?\s+[0-9]{4}|[0-9]{1,2}[./-][0-9]{1,2}[./-][0-9]{4})\b", text, re.IGNORECASE)
            if m:
                iso, raw = normalize_date(m.group(1))
                result["agreementDate"] = build_field_item(
                    value={"isoDate": iso, "raw": raw},
                    confidence=0.93,
                    evidence=m.group(0),
                    page_number=p.get("pageNumber", 1),
                    paragraph_index=p.get("paragraphIndex", idx),
                    paragraphs=paragraphs,
                )
                break

        # 2. Governing Law
        for idx, p in enumerate(paragraphs):
            text = p.get("text", "")
            m = re.search(r"\bgoverned\s+by\s+(?:and\s+construed\s+in\s+accordance\s+with\s+)?(?:the\s+laws\s+of\s+)?([A-Za-z\s]+?)(?:\.|;|\n|$)", text, re.IGNORECASE)
            if m:
                gov_law = clean_text(m.group(1))
                result["governingLaw"] = build_field_item(
                    value=gov_law,
                    confidence=0.91,
                    evidence=m.group(0),
                    page_number=p.get("pageNumber", 1),
                    paragraph_index=p.get("paragraphIndex", idx),
                    paragraphs=paragraphs,
                )
                break

        # 3. Jurisdiction / Dispute Resolution Seat
        for idx, p in enumerate(paragraphs):
            text = p.get("text", "")
            m = re.search(r"\b(?:exclusive\s+jurisdiction\s+of\s+the\s+courts\s+(?:at|in)|seat\s+of\s+arbitration\s+shall\s+be)\s+([A-Za-z\s]+?)(?:\.|;|\n|$)", text, re.IGNORECASE)
            if m:
                jurisdiction = clean_text(m.group(1))
                result["jurisdiction"] = build_field_item(
                    value=jurisdiction,
                    confidence=0.90,
                    evidence=m.group(0),
                    page_number=p.get("pageNumber", 1),
                    paragraph_index=p.get("paragraphIndex", idx),
                    paragraphs=paragraphs,
                )
                break

        # 4. Key Clauses Detection
        clause_checks = {
            "confidentiality": [r"\bconfidential(?:ity)?\b", r"\bnon-disclosure\b", r"\bproprietary\s+information\b"],
            "termination": [r"\btermination\b", r"\bterm\s+and\s+termination\b"],
            "indemnity": [r"\bindemnif(?:y|ication|ied)\b", r"\bhold\s+harmless\b"],
            "disputeResolution": [r"\barbitration\b", r"\bdispute\s+resolution\b"],
            "governingLaw": [r"\bgoverning\s+law\b", r"\bjurisdiction\b"],
            "forceMajeure": [r"\bforce\s+majeure\b", r"\bact\s+of\s+god\b"],
            "nonCompete": [r"\bnon-compete\b", r"\brestrictive\s+covenant\b"],
        }

        detected_clauses: Dict[str, Any] = {}
        for clause_name, patterns in clause_checks.items():
            clause_found = False
            for idx, p in enumerate(paragraphs):
                text = p.get("text", "")
                for pat in patterns:
                    m = re.search(pat, text, re.IGNORECASE)
                    if m:
                        detected_clauses[clause_name] = {
                            "present": True,
                            "evidence": m.group(0),
                            "pageNumber": p.get("pageNumber", 1),
                            "paragraphIndex": p.get("paragraphIndex", idx),
                        }
                        clause_found = True
                        break
                if clause_found:
                    break
            if not clause_found:
                detected_clauses[clause_name] = {"present": False}

        result["clausesDetected"] = build_field_item(
            value=detected_clauses,
            confidence=0.92,
            evidence=None,
            page_number=1,
            paragraph_index=0,
            extraction_method="PATTERN_SCAN",
            paragraphs=paragraphs,
        )

        return result

    def _extract_bail_metadata(
        self, paragraphs: List[Dict[str, Any]], legal_references: List[Dict[str, Any]]
    ) -> Dict[str, Any]:
        result: Dict[str, Any] = {}

        # 1. Applicant Name
        parties_item = self._extract_parties(paragraphs)
        if parties_item and "primaryParty" in parties_item["value"]:
            result["applicant"] = build_field_item(
                value=parties_item["value"]["primaryParty"],
                confidence=parties_item["confidence"],
                evidence=parties_item["source"]["evidence"] if parties_item.get("source") else None,
                page_number=parties_item["source"]["pageNumber"] if parties_item.get("source") else 1,
                paragraph_index=parties_item["source"]["paragraphIndex"] if parties_item.get("source") else 0,
                paragraphs=paragraphs,
            )

        # 2. Sections Invoked (e.g. 437/438/439 CrPC or 480/482/483 BNSS)
        bail_sections = [
            ref["referenceText"] for ref in legal_references
            if ref.get("actShortCode") in ["CRPC", "BNSS"]
        ]
        if bail_sections:
            result["sectionsInvoked"] = build_field_item(
                value=bail_sections,
                confidence=0.95,
                evidence=", ".join(bail_sections),
                page_number=legal_references[0].get("pageNumber", 1) if legal_references else 1,
                paragraph_index=legal_references[0].get("paragraphIndex", 0) if legal_references else 0,
                paragraphs=paragraphs,
            )

        return result

    def _extract_chargesheet_metadata(
        self, paragraphs: List[Dict[str, Any]], legal_references: List[Dict[str, Any]]
    ) -> Dict[str, Any]:
        result: Dict[str, Any] = {}
        for idx in range(min(8, len(paragraphs))):
            p = paragraphs[idx]
            text = p.get("text", "")
            m = re.search(r"\b(?:Charge\s*Sheet\s*No\.?|Final\s+Report\s*No\.?)\s*[:.-]?\s*([A-Za-z0-9/–-]+)", text, re.IGNORECASE)
            if m:
                result["chargeSheetNumber"] = build_field_item(
                    value=clean_text(m.group(1)),
                    confidence=0.94,
                    evidence=m.group(0),
                    page_number=p.get("pageNumber", 1),
                    paragraph_index=p.get("paragraphIndex", idx),
                    paragraphs=paragraphs,
                )
                break
        return result

    def _extract_written_statement_metadata(
        self, paragraphs: List[Dict[str, Any]]
    ) -> Dict[str, Any]:
        result: Dict[str, Any] = {}
        # Preliminary objections check
        for idx, p in enumerate(paragraphs):
            text = p.get("text", "")
            if re.search(r"\bpreliminary\s+objections\b", text, re.IGNORECASE):
                result["preliminaryObjectionsPresent"] = build_field_item(
                    value=True,
                    confidence=0.92,
                    evidence="PRELIMINARY OBJECTIONS",
                    page_number=p.get("pageNumber", 1),
                    paragraph_index=p.get("paragraphIndex", idx),
                    paragraphs=paragraphs,
                )
                break
        return result

    def _extract_affidavit_metadata(
        self, paragraphs: List[Dict[str, Any]]
    ) -> Dict[str, Any]:
        result: Dict[str, Any] = {}

        # Deponent details: "I, [Name], aged about [Age] years, son of [Father]"
        dep_pat = re.compile(
            r"\bI,\s*([A-Za-z\s.]+?)(?:,\s*aged\s*(?:about)?\s*(\d+)\s*years)?(?:,\s*(?:son|daughter|wife|s/o|d/o|w/o)\s+of\s+([A-Za-z\s.]+?))?(?:,\s*residing\s+at\s+([^\n]+?))?\s*,?\s*do\s+hereby",
            re.IGNORECASE,
        )

        for idx in range(min(6, len(paragraphs))):
            p = paragraphs[idx]
            text = p.get("text", "")
            m = dep_pat.search(text)
            if m:
                name = clean_text(m.group(1))
                age = m.group(2)
                parent = clean_text(m.group(3)) if m.group(3) else None
                residence = clean_text(m.group(4)) if m.group(4) else None

                result["deponent"] = build_field_item(
                    value={
                        "name": name,
                        "age": int(age) if age else None,
                        "parentOrSpouse": parent,
                        "residence": residence,
                    },
                    confidence=0.93,
                    evidence=m.group(0),
                    page_number=p.get("pageNumber", 1),
                    paragraph_index=p.get("paragraphIndex", idx),
                    paragraphs=paragraphs,
                )
                break

        # Verification
        for idx, p in enumerate(paragraphs):
            text = p.get("text", "")
            if re.search(r"\bVERIFICATION\b", text, re.IGNORECASE):
                result["verificationPresent"] = build_field_item(
                    value=True,
                    confidence=0.95,
                    evidence="VERIFICATION",
                    page_number=p.get("pageNumber", 1),
                    paragraph_index=p.get("paragraphIndex", idx),
                    paragraphs=paragraphs,
                )
                break

        return result

    def _extract_civil_pleading_metadata(
        self, paragraphs: List[Dict[str, Any]]
    ) -> Dict[str, Any]:
        result: Dict[str, Any] = {}
        parties_item = self._extract_parties(paragraphs)
        if parties_item:
            result["parties"] = parties_item
        return result

    def _extract_legislation_metadata(
        self, paragraphs: List[Dict[str, Any]], legal_references: List[Dict[str, Any]]
    ) -> Dict[str, Any]:
        result: Dict[str, Any] = {}
        for idx in range(min(5, len(paragraphs))):
            p = paragraphs[idx]
            text = p.get("text", "")
            m = re.search(r"\b(THE\s+[A-Z\s]+ACT,?\s+[0-9]{4})\b", text)
            if m:
                result["statuteTitle"] = build_field_item(
                    value=clean_text(m.group(1)),
                    confidence=0.95,
                    evidence=m.group(0),
                    page_number=p.get("pageNumber", 1),
                    paragraph_index=p.get("paragraphIndex", idx),
                    paragraphs=paragraphs,
                )
                break
        return result


default_metadata_extractor = MetadataExtractor()
