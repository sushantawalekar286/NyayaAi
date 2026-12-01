import re
from typing import List, Dict, Any
from app.schemas.contract_analysis import (
    ContractAnalysisResult,
    SourceCoordinates,
)


def _normalize_text(s: str) -> str:
    return re.sub(r'\s+', ' ', (s or '').strip().lower())


def validate_quote_against_paragraphs(quote: str, paragraphs: List[Dict[str, Any]]) -> str:
    """
    Checks if quote exists in the extracted document paragraphs.
    Returns: SUPPORTED | PARTIALLY_SUPPORTED | UNSUPPORTED
    """
    if not quote or not quote.strip():
        return "UNSUPPORTED"

    norm_quote = _normalize_text(quote)
    all_text = " ".join(_normalize_text(p.get("text", "")) for p in paragraphs)

    if norm_quote in all_text:
        return "SUPPORTED"

    # Check for partial support: first 30 chars or 50% words match
    words = norm_quote.split()
    if len(words) >= 4:
        sub_phrase = " ".join(words[:4])
        if sub_phrase in all_text:
            return "PARTIALLY_SUPPORTED"

    return "UNSUPPORTED"


def validate_contract_analysis_result(
    result: ContractAnalysisResult,
    paragraphs: List[Dict[str, Any]],
) -> ContractAnalysisResult:
    """
    Validates source grounding across all extracted contract items.
    Applies confidence penalties and validation statuses if ungrounded.
    """
    # 1. Validate Parties
    for party in result.parties:
        status = validate_quote_against_paragraphs(party.source.evidence, paragraphs)
        party.validation_status = status
        party.source.validation_status = status
        if status == "UNSUPPORTED":
            party.confidence = min(party.confidence, 0.30)

    # 2. Validate Clauses
    for clause in result.clauses:
        status = validate_quote_against_paragraphs(clause.source.evidence, paragraphs)
        clause.validation_status = status
        clause.source.validation_status = status

    # 3. Validate Obligations
    for ob in result.obligations:
        status = validate_quote_against_paragraphs(ob.source.evidence, paragraphs)
        ob.validation_status = status
        ob.source.validation_status = status

    # 4. Validate Financial terms
    for fin in result.financial_terms:
        status = validate_quote_against_paragraphs(fin.source.evidence, paragraphs)
        fin.validation_status = status
        fin.source.validation_status = status
        fin.is_established_debt = False

    # 5. Validate Important provisions
    for prov in result.important_provisions:
        if prov.source and prov.source.evidence:
            status = validate_quote_against_paragraphs(prov.source.evidence, paragraphs)
            prov.validation_status = status
            prov.source.validation_status = status

    # 6. Validate Signatures and Attachments
    for sa in result.signatures_and_attachments:
        if sa.source and sa.source.evidence:
            status = validate_quote_against_paragraphs(sa.source.evidence, paragraphs)
            sa.validation_status = status
            sa.source.validation_status = status
        sa.is_authentic_legal_status_claimed = False

    # 7. Validate Review Flags
    for rf in result.review_flags:
        if rf.source and rf.source.evidence:
            status = validate_quote_against_paragraphs(rf.source.evidence, paragraphs)
            rf.validation_status = status
            rf.source.validation_status = status
        rf.severity = "OBSERVATION"

    return result
