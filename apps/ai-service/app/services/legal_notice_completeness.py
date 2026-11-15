import re
from typing import Dict, Any, List, Optional
from app.schemas.legal_notice_analysis import NoticeCompletenessItem, SourceCoordinates
from app.services.metadata_validation import clean_text


class LegalNoticeCompletenessAnalyzer:
    """Evaluates the presence and clarity of 13 essential legal notice elements."""

    ELEMENTS = [
        "SENDER_DETAILS",
        "RECIPIENT_DETAILS",
        "NOTICE_DATE",
        "SUBJECT_OR_REFERENCE",
        "CLAIM_DESCRIPTION",
        "RELEVANT_EVENTS",
        "AMOUNT_DEMANDED",
        "RESPONSE_DEADLINE",
        "REQUESTED_ACTION",
        "CITED_PROVISIONS",
        "SUPPORTING_DOCUMENTS",
        "SIGNATURE_OR_AUTHORITY",
        "SERVICE_INFORMATION",
    ]

    def analyze_completeness(
        self,
        paragraphs: List[Dict[str, Any]],
        sender_name: Optional[str] = None,
        recipient_name: Optional[str] = None,
        notice_date: Optional[str] = None,
        subject: Optional[str] = None,
        demands: Optional[List[Any]] = None,
        deadlines: Optional[List[Any]] = None,
        financial_claims: Optional[List[Any]] = None,
        legal_provisions: Optional[List[Any]] = None,
        evidence_items: Optional[List[Any]] = None,
    ) -> List[NoticeCompletenessItem]:
        items: List[NoticeCompletenessItem] = []
        full_text = " ".join(p.get("text", "") for p in paragraphs)

        # 1. SENDER_DETAILS
        if sender_name:
            items.append(
                NoticeCompletenessItem(
                    element="SENDER_DETAILS",
                    status="PRESENT",
                    notes=f"Sender/Client stated: {sender_name}.",
                    source=SourceCoordinates(pageNumber=1, paragraphIndex=0, evidence=sender_name, validationStatus="SUPPORTED"),
                )
            )
        else:
            items.append(
                NoticeCompletenessItem(
                    element="SENDER_DETAILS",
                    status="NOT_MENTIONED",
                    notes="Not found in the uploaded document.",
                )
            )

        # 2. RECIPIENT_DETAILS
        if recipient_name:
            items.append(
                NoticeCompletenessItem(
                    element="RECIPIENT_DETAILS",
                    status="PRESENT",
                    notes=f"Recipient stated: {recipient_name}.",
                    source=SourceCoordinates(pageNumber=1, paragraphIndex=0, evidence=recipient_name, validationStatus="SUPPORTED"),
                )
            )
        else:
            items.append(
                NoticeCompletenessItem(
                    element="RECIPIENT_DETAILS",
                    status="NOT_MENTIONED",
                    notes="Not found in the uploaded document.",
                )
            )

        # 3. NOTICE_DATE
        if notice_date:
            items.append(
                NoticeCompletenessItem(
                    element="NOTICE_DATE",
                    status="PRESENT",
                    notes=f"Notice date stated: {notice_date}.",
                    source=SourceCoordinates(pageNumber=1, paragraphIndex=0, evidence=notice_date, validationStatus="SUPPORTED"),
                )
            )
        else:
            items.append(
                NoticeCompletenessItem(
                    element="NOTICE_DATE",
                    status="NOT_MENTIONED",
                    notes="Not found in the uploaded document.",
                )
            )

        # 4. SUBJECT_OR_REFERENCE
        if subject:
            items.append(
                NoticeCompletenessItem(
                    element="SUBJECT_OR_REFERENCE",
                    status="PRESENT",
                    notes=f"Subject stated: {subject[:100]}.",
                    source=SourceCoordinates(pageNumber=1, paragraphIndex=1, evidence=subject[:80], validationStatus="SUPPORTED"),
                )
            )
        else:
            sub_m = re.search(r"\b(?:Sub|Subject|Ref|Reference)\s*[:.-]\s*([^\n]+)", full_text, re.IGNORECASE)
            if sub_m:
                matched_sub = clean_text(sub_m.group(0))
                items.append(
                    NoticeCompletenessItem(
                        element="SUBJECT_OR_REFERENCE",
                        status="PRESENT",
                        notes=f"Subject/Reference heading identified: {matched_sub[:100]}.",
                        source=SourceCoordinates(pageNumber=1, paragraphIndex=1, evidence=matched_sub[:80], validationStatus="SUPPORTED"),
                    )
                )
            else:
                items.append(
                    NoticeCompletenessItem(
                        element="SUBJECT_OR_REFERENCE",
                        status="NOT_MENTIONED",
                        notes="Not found in the uploaded document.",
                    )
                )

        # 5. CLAIM_DESCRIPTION
        if len(paragraphs) > 2 and len(full_text) > 100:
            claim_sample = clean_text(paragraphs[min(2, len(paragraphs) - 1)].get("text", "")[:80])
            items.append(
                NoticeCompletenessItem(
                    element="CLAIM_DESCRIPTION",
                    status="PRESENT",
                    notes="Factual allegations and grievance narrative set out in notice text.",
                    source=SourceCoordinates(pageNumber=1, paragraphIndex=min(2, len(paragraphs) - 1), evidence=claim_sample, validationStatus="SUPPORTED"),
                )
            )
        else:
            items.append(
                NoticeCompletenessItem(
                    element="CLAIM_DESCRIPTION",
                    status="NOT_MENTIONED",
                    notes="Not found in the uploaded document.",
                )
            )

        # 6. RELEVANT_EVENTS
        if re.search(r"\bagreement|\bcontract|\btransaction|\bpayment|\bcheque|\binvoice|\bbreach\b", full_text, re.IGNORECASE):
            items.append(
                NoticeCompletenessItem(
                    element="RELEVANT_EVENTS",
                    status="PRESENT",
                    notes="Background transactions and circumstances leading to notice described.",
                )
            )
        else:
            items.append(
                NoticeCompletenessItem(
                    element="RELEVANT_EVENTS",
                    status="NOT_MENTIONED",
                    notes="Not found in the uploaded document.",
                )
            )

        # 7. AMOUNT_DEMANDED
        if financial_claims and len(financial_claims) > 0:
            first_c = financial_claims[0]
            amt_str = getattr(first_c, "formatted_amount", str(getattr(first_c, "amount", "")))
            items.append(
                NoticeCompletenessItem(
                    element="AMOUNT_DEMANDED",
                    status="PRESENT",
                    notes=f"Financial demand specified: {amt_str}.",
                    source=getattr(first_c, "source", None),
                )
            )
        else:
            items.append(
                NoticeCompletenessItem(
                    element="AMOUNT_DEMANDED",
                    status="NOT_MENTIONED",
                    notes="Not found in the uploaded document.",
                )
            )

        # 8. RESPONSE_DEADLINE
        if deadlines and len(deadlines) > 0:
            first_dl = deadlines[0]
            wording = getattr(first_dl, "original_wording", "Response deadline specified")
            items.append(
                NoticeCompletenessItem(
                    element="RESPONSE_DEADLINE",
                    status="PRESENT",
                    notes=f"Time limit for reply specified: {wording}.",
                    source=getattr(first_dl, "source", None),
                )
            )
        else:
            items.append(
                NoticeCompletenessItem(
                    element="RESPONSE_DEADLINE",
                    status="NOT_MENTIONED",
                    notes="Not found in the uploaded document.",
                )
            )

        # 9. REQUESTED_ACTION
        if demands and len(demands) > 0:
            first_dmd = demands[0]
            act = getattr(first_dmd, "requested_action", "Demanded action")
            items.append(
                NoticeCompletenessItem(
                    element="REQUESTED_ACTION",
                    status="PRESENT",
                    notes=f"Specific action requested from recipient: {act}.",
                    source=getattr(first_dmd, "source", None),
                )
            )
        else:
            items.append(
                NoticeCompletenessItem(
                    element="REQUESTED_ACTION",
                    status="NOT_MENTIONED",
                    notes="Not found in the uploaded document.",
                )
            )

        # 10. CITED_PROVISIONS
        if legal_provisions and len(legal_provisions) > 0:
            first_lp = legal_provisions[0]
            sec = getattr(first_lp, "section_or_clause", "")
            act = getattr(first_lp, "act_or_agreement_name", "")
            items.append(
                NoticeCompletenessItem(
                    element="CITED_PROVISIONS",
                    status="PRESENT",
                    notes=f"Statutory or contractual reference cited: {sec} {act}.",
                    source=getattr(first_lp, "source", None),
                )
            )
        else:
            items.append(
                NoticeCompletenessItem(
                    element="CITED_PROVISIONS",
                    status="NOT_MENTIONED",
                    notes="Not found in the uploaded document.",
                )
            )

        # 11. SUPPORTING_DOCUMENTS
        if evidence_items and len(evidence_items) > 0:
            first_ev = evidence_items[0]
            desc = getattr(first_ev, "description", "Supporting documentation")
            items.append(
                NoticeCompletenessItem(
                    element="SUPPORTING_DOCUMENTS",
                    status="PRESENT",
                    notes=f"Supporting documents mentioned in text: {desc}.",
                    source=getattr(first_ev, "source", None),
                )
            )
        else:
            items.append(
                NoticeCompletenessItem(
                    element="SUPPORTING_DOCUMENTS",
                    status="NOT_MENTIONED",
                    notes="Not found in the uploaded document.",
                )
            )

        # 12. SIGNATURE_OR_AUTHORITY
        sig_m = re.search(r"\bAdvocate\b|\bCounsel\b|\bEnrollment\s+No\b|\bYours\s+(?:faithfully|sincerely)\b|\bSignature\b", full_text, re.IGNORECASE)
        if sig_m:
            items.append(
                NoticeCompletenessItem(
                    element="SIGNATURE_OR_AUTHORITY",
                    status="PRESENT",
                    notes="Advocate designation or signing capacity identified.",
                    source=SourceCoordinates(pageNumber=len(paragraphs) > 0 and paragraphs[-1].get("pageNumber", 1) or 1, evidence=sig_m.group(0), validationStatus="SUPPORTED"),
                )
            )
        else:
            items.append(
                NoticeCompletenessItem(
                    element="SIGNATURE_OR_AUTHORITY",
                    status="NOT_MENTIONED",
                    notes="Not found in the uploaded document.",
                )
            )

        # 13. SERVICE_INFORMATION
        svc_m = re.search(r"\bSpeed\s+Post\b|\bReg(?:istered)?\s+Post\s+A\.?D\.?\b|\bCourier\b|\bE-?mail\b|\bWhatsApp\b|\bHand\s+Delivery\b", full_text, re.IGNORECASE)
        if svc_m:
            items.append(
                NoticeCompletenessItem(
                    element="SERVICE_INFORMATION",
                    status="PRESENT",
                    notes=f"Mode of service mentioned: {clean_text(svc_m.group(0))}.",
                    source=SourceCoordinates(pageNumber=1, paragraphIndex=0, evidence=svc_m.group(0), validationStatus="SUPPORTED"),
                )
            )
        else:
            items.append(
                NoticeCompletenessItem(
                    element="SERVICE_INFORMATION",
                    status="NOT_MENTIONED",
                    notes="Not found in the uploaded document.",
                )
            )

        return items


default_notice_completeness_analyzer = LegalNoticeCompletenessAnalyzer()
