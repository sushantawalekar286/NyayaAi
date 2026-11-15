import re
from typing import List, Dict, Any, Tuple, Optional
from app.schemas.contract_analysis import (
    ContractIdentification,
    ContractParty,
    ContractPurposeBackground,
    ContractClauseItem,
    PartyObligationItem,
    ContractSignatureAttachmentItem,
    ContractCrossReferenceItem,
    SourceCoordinates,
)

CLAUSE_HEADER_PATTERNS = [
    re.compile(r'^(?:Clause|Section|Article)\s+([0-9]+(?:\.[0-9]+)*|[A-ZIVX]+)[\s.:\-–—]+(.+)', re.IGNORECASE),
    re.compile(r'^([0-9]+(?:\.[0-9]+)*)\.?\s+([A-Z][A-Za-z0-9\s,\-–—/()&]+)', re.MULTILINE),
    re.compile(r'^([0-9]+\.[0-9]+)\s*(.*)', re.MULTILINE),
]

RECITALS_PATTERNS = [
    re.compile(r'\b(?:WHEREAS|RECITALS|BACKGROUND|NOW THEREFORE)\b', re.IGNORECASE),
    re.compile(r'\b(?:The\s+Parties\s+hereby\s+agree|It\s+is\s+hereby\s+agreed)\b', re.IGNORECASE),
]

SIGNATURE_PATTERNS = [
    re.compile(r'\b(?:IN WITNESS WHEREOF|SIGNED AND DELIVERED|FOR AND ON BEHALF OF|AUTHORIZED SIGNATORY|SIGNATURE)\b', re.IGNORECASE),
    re.compile(r'\b(?:Witness|Notary Public|Advocate)\b', re.IGNORECASE),
]

SCHEDULE_PATTERNS = [
    re.compile(r'\b(?:Schedule|Annexure|Appendix|Exhibit)\s+([A-Z0-9]+)\b', re.IGNORECASE),
]


def extract_contract_identification(paragraphs: List[Dict[str, Any]], file_name: str) -> ContractIdentification:
    """
    Extracts contract title, type, reference number, execution date, effective date, duration.
    Strictly distinguishes signing/execution date from effective date.
    """
    title = None
    ref_num = None
    exec_date = None
    eff_date = None
    comm_date = None
    exp_date = None
    duration = None
    doc_type = "GENERAL_CONTRACT"
    source_coords = {}

    first_few = paragraphs[:10]
    full_first_text = "\n".join(p.get("text", "") for p in first_few)

    # Detect title
    title_match = re.search(
        r'((?:COMMERCIAL\s+LEASE|LEASE|SERVICE|EMPLOYMENT|NON-DISCLOSURE|CONSULTING|SOFTWARE\s+LICENSE|SUPPLY|PARTNERSHIP|LOAN|SETTLEMENT|MASTER\s+SERVICE)\s+(?:AGREEMENT|CONTRACT|DEED))',
        full_first_text,
        re.IGNORECASE,
    )
    if title_match:
        title = title_match.group(1).upper()
    elif len(paragraphs) > 0 and len(paragraphs[0].get("text", "").strip()) < 100:
        title = paragraphs[0].get("text", "").strip()
    else:
        title = "CONTRACT / AGREEMENT"

    # Contract Type categorization
    t_lower = (title or "").lower()
    if "lease" in t_lower or "rent" in t_lower or "tenancy" in t_lower:
        doc_type = "LEASE_AND_RENTAL"
    elif "service" in t_lower or "master service" in t_lower or "consulting" in t_lower:
        doc_type = "SERVICE_AGREEMENT"
    elif "employment" in t_lower or "appointment" in t_lower or "internship" in t_lower:
        doc_type = "EMPLOYMENT_AGREEMENT"
    elif "non-disclosure" in t_lower or "nda" in t_lower or "confidentiality" in t_lower:
        doc_type = "NON_DISCLOSURE_AGREEMENT"
    elif "sale" in t_lower or "purchase" in t_lower or "vendor" in t_lower:
        doc_type = "SALE_AND_PURCHASE"
    elif "loan" in t_lower or "facility" in t_lower or "credit" in t_lower:
        doc_type = "LOAN_AGREEMENT"
    elif "partnership" in t_lower or "llp" in t_lower or "joint venture" in t_lower:
        doc_type = "PARTNERSHIP_AGREEMENT"

    # Reference Number
    ref_match = re.search(r'\b(?:Ref(?:erence)?\s*(?:No\.?|Number)|Agreement\s*No\.?|Contract\s*ID)\s*[:\-–]\s*([A-Za-z0-9/\-_]+)', full_first_text, re.IGNORECASE)
    if ref_match:
        ref_num = ref_match.group(1).strip()

    # Dates: Execution date vs Effective date vs Expiry date
    date_patterns = [
        re.compile(r'(?:executed|entered\s+into|signed|made)\s+(?:on|this)\s+(?:day\s+of\s+)?([0-9]{1,2}(?:st|nd|rd|th)?[\s/\-][A-Za-z0-9]+[\s/\-][0-9]{2,4})', re.IGNORECASE),
        re.compile(r'\b(?:dated|date)\s*[:\-–]\s*([0-9]{1,2}[/\-.][0-9]{1,2}[/\-.][0-9]{2,4})', re.IGNORECASE),
    ]
    for dp in date_patterns:
        m = dp.search(full_first_text)
        if m:
            exec_date = m.group(1).strip()
            break

    eff_match = re.search(r'(?:effective\s+date|comes\s+into\s+force)\s*(?:of|on|from|[:\-–])?\s*([0-9]{1,2}(?:st|nd|rd|th)?[\s/\-][A-Za-z0-9]+[\s/\-][0-9]{2,4})', full_first_text, re.IGNORECASE)
    if eff_match:
        eff_date = eff_match.group(1).strip()
    elif exec_date:
        # Note: if effective date is explicitly not stated, keep None; do not assume identical without evidence
        pass

    # Duration / Expiry
    dur_match = re.search(r'\b(?:term|duration|period)\s+of\s+([0-9]+\s+(?:months?|years?|days?))', full_first_text, re.IGNORECASE)
    if dur_match:
        duration = dur_match.group(1).strip()

    return ContractIdentification(
        title=title,
        contract_type=doc_type,
        reference_number=ref_num,
        execution_date=exec_date,
        effective_date=eff_date,
        commencement_date=comm_date,
        expiry_date=exp_date,
        contract_duration=duration,
        document_language="English",
        source_coordinates=source_coords,
    )


def extract_contract_parties(paragraphs: List[Dict[str, Any]]) -> List[ContractParty]:
    """
    Extracts contracting parties, distinguishing individual vs company, designated representatives, and roles.
    """
    parties: List[ContractParty] = []
    seen_names = set()

    for p in paragraphs[:15]:
        text = p.get("text", "")
        pg = p.get("pageNumber", 1)
        idx = p.get("paragraphIndex", 0)

        # Look for party patterns: "BETWEEN ... AND ..." or "... (hereinafter referred to as ...)"
        # Pattern: [Name], having registered office at ... (hereinafter "Lessor")
        role_matches = re.finditer(
            r'([A-Za-z0-9.,&\s]+?)(?:,\s*a\s+(?:company|firm|corporation|society|individual))?\s*(?:having\s+(?:its\s+)?registered\s+office\s+at|residing\s+at)\s+([A-Za-z0-9.,\s\-–]+?)\s*\(hereinafter\s+(?:called|referred\s+to\s+as\s+)?(?:the\s+)?["\']?([A-Za-z\s]+?)["\']?(?:,[^)]*)?\)',
            text,
            re.IGNORECASE,
        )

        for m in role_matches:
            raw_name = m.group(1).strip().replace("\n", " ")
            raw_address = m.group(2).strip().replace("\n", " ")
            raw_role = m.group(3).strip().upper()

            # Clean name prefix
            clean_name = re.sub(r'^(?:Between|And|By\s+and\s+between)\s+', '', raw_name, flags=re.IGNORECASE).strip()
            if not clean_name or len(clean_name) < 3 or clean_name.lower() in seen_names:
                continue

            seen_names.add(clean_name.lower())

            # Normalize role
            normalized_role = "OTHER"
            if "LESSOR" in raw_role or "LANDLORD" in raw_role:
                normalized_role = "LANDLORD"
            elif "LESSEE" in raw_role or "TENANT" in raw_role:
                normalized_role = "TENANT"
            elif "SERVICE PROVIDER" in raw_role or "CONSULTANT" in raw_role or "CONTRACTOR" in raw_role:
                normalized_role = "SERVICE_PROVIDER"
            elif "CLIENT" in raw_role or "CUSTOMER" in raw_role:
                normalized_role = "CLIENT"
            elif "EMPLOYER" in raw_role or "COMPANY" in raw_role:
                normalized_role = "EMPLOYER"
            elif "EMPLOYEE" in raw_role:
                normalized_role = "EMPLOYEE"
            elif "SELLER" in raw_role or "VENDOR" in raw_role:
                normalized_role = "SELLER"
            elif "BUYER" in raw_role or "PURCHASER" in raw_role:
                normalized_role = "BUYER"
            elif "LENDER" in raw_role:
                normalized_role = "LENDER"
            elif "BORROWER" in raw_role:
                normalized_role = "BORROWER"
            elif "LICENSOR" in raw_role:
                normalized_role = "LICENSOR"
            elif "LICENSEE" in raw_role:
                normalized_role = "LICENSEE"

            entity_type = "COMPANY" if any(w in clean_name.lower() for w in ["ltd", "limited", "pvt", "llp", "inc", "corp"]) else "INDIVIDUAL"

            parties.append(
                ContractParty(
                    name=clean_name,
                    entity_type=entity_type,
                    registered_address=raw_address,
                    role=normalized_role,
                    relationship_summary=f"Contracting party acting as {raw_role}",
                    source=SourceCoordinates(
                        pageNumber=pg,
                        paragraphIndex=idx,
                        evidence=clean_name,
                        validationStatus="SUPPORTED",
                    ),
                    confidence=0.95,
                    validationStatus="SUPPORTED",
                )
            )

    return parties


def extract_purpose_and_background(paragraphs: List[Dict[str, Any]]) -> ContractPurposeBackground:
    """
    Extracts recitals, background statements, subject matter, and scope without converting into proven facts.
    """
    recitals = []
    bg_statements = []
    subject_matter = None
    scope = None
    earlier_agreements = []
    first_coord = None

    for p in paragraphs[:25]:
        text = p.get("text", "").strip()
        pg = p.get("pageNumber", 1)
        idx = p.get("paragraphIndex", 0)

        if re.search(r'\bWHEREAS\b', text, re.IGNORECASE):
            recitals.append(text)
            if not first_coord:
                first_coord = SourceCoordinates(
                    pageNumber=pg,
                    paragraphIndex=idx,
                    evidence=text[:100],
                    validationStatus="SUPPORTED",
                )
        elif re.search(r'\b(?:Background|Objectives|Purpose)\b', text, re.IGNORECASE):
            bg_statements.append(text)

        # Earlier agreements mentioned
        earlier_m = re.findall(r'(?:agreement|contract|deed)\s+dated\s+([0-9]{1,2}[/\-.][0-9]{1,2}[/\-.][0-9]{2,4})', text, re.IGNORECASE)
        for em in earlier_m:
            earlier_agreements.append(f"Agreement dated {em}")

        if not subject_matter and re.search(r'\b(?:premises|services|software|deliverables)\b', text, re.IGNORECASE):
            subject_matter = text[:200]

    return ContractPurposeBackground(
        recitals=recitals,
        background_statements=bg_statements,
        subject_matter=subject_matter,
        scope_of_agreement=scope,
        referenced_earlier_agreements=earlier_agreements,
        source_coordinates=first_coord,
    )


def extract_contract_clauses(paragraphs: List[Dict[str, Any]]) -> Tuple[List[ContractClauseItem], List[PartyObligationItem]]:
    """
    Identifies and organizes clauses, preserving original clause numbering and titles.
    Never invents clause numbers.
    Also extracts party-specific obligations.
    """
    clauses: List[ContractClauseItem] = []
    obligations: List[PartyObligationItem] = []

    clause_counter = 1
    obligation_counter = 1

    for p in paragraphs:
        text = p.get("text", "").strip()
        pg = p.get("pageNumber", 1)
        idx = p.get("paragraphIndex", 0)

        if not text or len(text) < 15:
            continue

        matched_number = None
        matched_title = None

        # Check for clause header patterns
        for pat in CLAUSE_HEADER_PATTERNS:
            m = pat.match(text)
            if m:
                matched_number = m.group(1).strip()
                matched_title = m.group(2).strip() if len(m.groups()) > 1 else ""
                break

        # If a recognized clause header or significant section
        is_known_heading = any(
            h in text.lower()
            for h in [
                "term and termination",
                "payment",
                "rent",
                "indemnity",
                "confidentiality",
                "intellectual property",
                "governing law",
                "dispute resolution",
                "force majeure",
                "representation",
                "warranty",
                "limitation of liability",
                "notices",
                "assignment",
            ]
        )

        if matched_number or is_known_heading:
            title = matched_title or (text.split("\n")[0][:60] if len(text.split("\n")[0]) < 60 else f"Clause {clause_counter}")
            clauses.append(
                ContractClauseItem(
                    clauseId=f"clause-{clause_counter}",
                    clauseNumber=matched_number,
                    clauseTitle=title,
                    verbatimExcerpt=text[:300],
                    plainLanguageExplanation=f"Provision setting out contractual terms concerning {title.lower()}.",
                    source=SourceCoordinates(
                        pageNumber=pg,
                        paragraphIndex=idx,
                        clauseNumber=matched_number,
                        evidence=text[:100],
                        validationStatus="SUPPORTED",
                    ),
                    validationStatus="SUPPORTED",
                )
            )
            clause_counter += 1

        # Extract party obligations: "shall", "agrees to", "undertakes to"
        ob_matches = re.finditer(
            r'([A-Za-z0-9\s]+?)\s+(shall|must|agrees\s+to|undertakes\s+to)\s+([A-Za-z0-9\s,\-–()]+?)(?:\.|\;|$)',
            text,
            re.IGNORECASE,
        )
        for om in ob_matches:
            party_raw = om.group(1).strip().replace("\n", " ")
            modality = om.group(2).lower()
            action = om.group(3).strip().replace("\n", " ")

            if len(party_raw) < 50 and len(action) > 10:
                is_mandatory = "DISCRETIONARY" if "may" in modality else "MANDATORY"
                obligations.append(
                    PartyObligationItem(
                        obligationId=f"ob-{obligation_counter}",
                        partyName=party_raw,
                        partyRole="CONTRACTING_PARTY",
                        obligationDescription=f"{party_raw} {modality} {action}",
                        clauseReference=matched_number,
                        mandatoryOrDiscretionary=is_mandatory,
                        source=SourceCoordinates(
                            pageNumber=pg,
                            paragraphIndex=idx,
                            clauseNumber=matched_number,
                            evidence=om.group(0)[:100],
                            validationStatus="SUPPORTED",
                        ),
                        validationStatus="SUPPORTED",
                    )
                )
                obligation_counter += 1

    return clauses, obligations


def extract_signatures_and_attachments(paragraphs: List[Dict[str, Any]]) -> Tuple[List[ContractSignatureAttachmentItem], List[ContractCrossReferenceItem]]:
    """
    Extracts signature blocks, witnesses, annexures, and schedules.
    Tracks missing referenced attachments as NOT_FOUND_IN_UPLOADED_DOCUMENT.
    """
    items: List[ContractSignatureAttachmentItem] = []
    cross_refs: List[ContractCrossReferenceItem] = []
    item_counter = 1
    ref_counter = 1

    seen_attachments = set()

    for p in paragraphs:
        text = p.get("text", "")
        pg = p.get("pageNumber", 1)
        idx = p.get("paragraphIndex", 0)

        # Signature blocks
        if any(sp.search(text) for sp in SIGNATURE_PATTERNS):
            items.append(
                ContractSignatureAttachmentItem(
                    itemId=f"sig-{item_counter}",
                    itemType="SIGNATURE_BLOCK",
                    titleOrName="Execution & Signature Block",
                    status="FOUND_IN_DOCUMENT",
                    isAuthenticLegalStatusClaimed=False,
                    source=SourceCoordinates(
                        pageNumber=pg,
                        paragraphIndex=idx,
                        evidence=text[:100],
                        validationStatus="SUPPORTED",
                    ),
                    validationStatus="SUPPORTED",
                )
            )
            item_counter += 1

        # Schedules and Annexures mentioned in text
        for sch_pat in SCHEDULE_PATTERNS:
            for sm in sch_pat.finditer(text):
                sch_id = sm.group(1).strip().upper()
                full_name = f"Schedule {sch_id}"
                if full_name not in seen_attachments:
                    seen_attachments.add(full_name)
                    # Check if actual schedule appears later as heading
                    has_actual_content = any(re.search(rf'^\s*{full_name}\b', other.get("text", ""), re.IGNORECASE) for other in paragraphs)
                    status = "FOUND_IN_DOCUMENT" if has_actual_content else "NOT_FOUND_IN_UPLOADED_DOCUMENT"

                    items.append(
                        ContractSignatureAttachmentItem(
                            itemId=f"att-{item_counter}",
                            itemType="SCHEDULE",
                            titleOrName=full_name,
                            status=status,
                            isAuthenticLegalStatusClaimed=False,
                            source=SourceCoordinates(
                                pageNumber=pg,
                                paragraphIndex=idx,
                                evidence=sm.group(0),
                                validationStatus="SUPPORTED",
                            ),
                            validationStatus="SUPPORTED",
                        )
                    )
                    item_counter += 1

                    cross_refs.append(
                        ContractCrossReferenceItem(
                            referenceId=f"xref-{ref_counter}",
                            referencingClause=f"Page {pg}",
                            referencedTarget=full_name,
                            targetType="SCHEDULE",
                            status="RESOLVED_IN_DOCUMENT" if has_actual_content else "NOT_FOUND_IN_UPLOADED_DOCUMENT",
                            notes="Referenced schedule not found in uploaded file" if not has_actual_content else "Schedule content located",
                            source=SourceCoordinates(
                                pageNumber=pg,
                                paragraphIndex=idx,
                                evidence=sm.group(0),
                                validationStatus="SUPPORTED",
                            ),
                        )
                    )
                    ref_counter += 1

    return items, cross_refs
