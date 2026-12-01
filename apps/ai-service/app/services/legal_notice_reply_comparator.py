import re
from typing import Dict, Any, List, Optional, Tuple
from app.schemas.legal_notice_analysis import (
    NoticeReplyDetails,
    NoticeReplyComparisonItem,
    SourceCoordinates,
)
from app.services.metadata_validation import clean_text, normalize_date


class LegalNoticeReplyComparator:
    """Extracts reply details and optionally compares reply against original notice."""

    DENIAL_PATTERNS = [
        r"\b(?:specifically\s+)?deny(?:\s+that)?\b",
        r"\bfalse(?:\s+and\s+baseless)?\b",
        r"\bmisconceived\b",
        r"\buntenable\b",
        r"\bincorrect\b",
        r"\bwithout\s+any\s+basis\b",
    ]

    ADMISSION_PATTERNS = [
        r"\badmit(?:\s+that)?\b",
        r"\backnowledge\s+(?:the\s+receipt|that)?\b",
        r"\btrue\s+that\b",
        r"\bconcede\b",
    ]

    DISPUTE_PATTERNS = [
        r"\bdispute(?:\s+the\s+claim|\s+the\s+amount)?\b",
        r"\bexorbitant\b",
        r"\bunjustified\b",
        r"\bcontrary\s+to\s+records\b",
    ]

    COUNTER_PATTERNS = [
        r"\bin\s+fact\s+(?:it\s+is\s+)?your\s+client\b",
        r"\byour\s+client\s+is\s+guilty\s+of\b",
        r"\bcounter\s+claim\b",
        r"\byour\s+client\s+failed\s+to\b",
        r"\bbreached\s+by\s+your\s+client\b",
    ]

    def extract_reply_details(
        self,
        paragraphs: List[Dict[str, Any]],
        original_doc_available: bool = False,
    ) -> NoticeReplyDetails:
        acknowledged: List[str] = []
        denied: List[str] = []
        disputed: List[str] = []
        explanations: List[str] = []
        counters: List[str] = []
        requested_acts: List[str] = []
        docs_ref: List[str] = []
        threatened_acts: Optional[str] = None

        reply_ref = None
        orig_ref = None
        reply_date = None

        for idx, p in enumerate(paragraphs):
            text = p.get("text", "")

            # Notice reference
            if not orig_ref:
                m_ref = re.search(r"\breply\s+to\s+(?:your\s+)?(?:legal\s+)?notice\s+dated\s+([0-9]{1,2}(?:st|nd|rd|th)?\s+[A-Za-z]+,?\s+[0-9]{4}|[0-9]{1,2}[./-][0-9]{1,2}[./-][0-9]{2,4})\b", text, re.IGNORECASE)
                if m_ref:
                    orig_ref = f"Notice dated {m_ref.group(1)}"

            # Date
            if not reply_date:
                m_d = re.search(r"\bDate(?:d)?\s*[:.-]?\s*([0-9]{1,2}[./-][0-9]{1,2}[./-][0-9]{2,4}|[0-9]{1,2}(?:st|nd|rd|th)?\s+[A-Za-z]+,?\s+[0-9]{4})\b", text, re.IGNORECASE)
                if m_d:
                    iso, _ = normalize_date(m_d.group(1))
                    reply_date = iso

            # Check denials
            if any(re.search(pat, text, re.IGNORECASE) for pat in self.DENIAL_PATTERNS):
                sample = clean_text(text[:140])
                if sample not in denied:
                    denied.append(sample)

            # Check admissions
            if any(re.search(pat, text, re.IGNORECASE) for pat in self.ADMISSION_PATTERNS):
                sample = clean_text(text[:140])
                if sample not in acknowledged:
                    acknowledged.append(sample)

            # Check disputes
            if any(re.search(pat, text, re.IGNORECASE) for pat in self.DISPUTE_PATTERNS):
                sample = clean_text(text[:140])
                if sample not in disputed:
                    disputed.append(sample)

            # Check counter allegations
            if any(re.search(pat, text, re.IGNORECASE) for pat in self.COUNTER_PATTERNS):
                sample = clean_text(text[:140])
                if sample not in counters:
                    counters.append(sample)

            # Check requested actions in reply (e.g. withdraw notice)
            if re.search(r"\bwithdraw\s+(?:the\s+)?(?:said\s+)?notice\b|\bdesist\s+from\b|\bpay\s+our\s+client\b", text, re.IGNORECASE):
                sample = clean_text(text[:140])
                if sample not in requested_acts:
                    requested_acts.append(sample)

            # Threatened actions
            if re.search(r"\bdefamation\b|\bproceedings\s+against\s+your\s+client\b|\bhold\s+your\s+client\s+liable\b", text, re.IGNORECASE):
                threatened_acts = clean_text(text[:150])

        return NoticeReplyDetails(
            replySender=None,
            originalNoticeSender=None,
            replyRecipient=None,
            originalNoticeReference=orig_ref or "Original notice referenced in reply text",
            replyDate=reply_date,
            claimsAcknowledged=acknowledged[:10],
            claimsDenied=denied[:10],
            claimsDisputed=disputed[:10],
            explanationsProvided=explanations[:10],
            counterAllegations=counters[:10],
            requestedActions=requested_acts[:5],
            documentsReferenced=docs_ref[:5],
            threatenedOrProposedAction=threatened_acts,
            isOriginalNoticeAvailableForComparison=original_doc_available,
        )

    def compare_notice_and_reply(
        self,
        original_paragraphs: List[Dict[str, Any]],
        reply_paragraphs: List[Dict[str, Any]],
    ) -> List[NoticeReplyComparisonItem]:
        """Compares claims in original notice against responses in the reply document."""
        comparisons: List[NoticeReplyComparisonItem] = []

        # Find claim topics in original notice
        for o_idx, o_p in enumerate(original_paragraphs):
            o_text = o_p.get("text", "")
            o_page = o_p.get("pageNumber", 1)

            # Identify if this paragraph contains a distinct demand or allegation
            is_claim_para = bool(
                re.search(
                    r"\bdemanded\b|\bfailed\s+to\s+pay\b|\bamount\s+of\b|\bbreached\b|\bcheque\b|\bcall\s+upon\b|\bdefault\b",
                    o_text,
                    re.IGNORECASE,
                )
            )

            if not is_claim_para:
                continue

            # Topic summary
            topic = clean_text(o_text[:60])
            claim_desc = clean_text(o_text[:180])

            # Search in reply paragraphs for corresponding response
            matched_response_type = "UNANSWERED"
            matched_reply_statement = "No explicit response found in uploaded reply text."
            matched_reply_source: Optional[SourceCoordinates] = None

            for r_idx, r_p in enumerate(reply_paragraphs):
                r_text = r_p.get("text", "")
                r_page = r_p.get("pageNumber", 1)

                # Check if reply addresses the topic or terms
                key_terms = [w.lower() for w in re.findall(r"\b[A-Za-z]{4,}\b", topic)]
                overlap = sum(1 for term in key_terms if term in r_text.lower())

                if overlap >= 2 or (len(key_terms) <= 2 and overlap >= 1):
                    # Found corresponding paragraph
                    r_ev = clean_text(r_text[:120])
                    matched_reply_statement = clean_text(r_text[:180])
                    matched_reply_source = SourceCoordinates(
                        pageNumber=r_page,
                        paragraphIndex=r_idx,
                        evidence=r_ev,
                        validationStatus="SUPPORTED",
                    )

                    if any(re.search(pat, r_text, re.IGNORECASE) for pat in self.DENIAL_PATTERNS):
                        matched_response_type = "DENIED"
                    elif any(re.search(pat, r_text, re.IGNORECASE) for pat in self.ADMISSION_PATTERNS):
                        matched_response_type = "ACKNOWLEDGED"
                    elif any(re.search(pat, r_text, re.IGNORECASE) for pat in self.DISPUTE_PATTERNS):
                        matched_response_type = "DISPUTED"
                    elif any(re.search(pat, r_text, re.IGNORECASE) for pat in self.COUNTER_PATTERNS):
                        matched_response_type = "COUNTER_CLAIM"
                    else:
                        matched_response_type = "DISPUTED"
                    break

            comparisons.append(
                NoticeReplyComparisonItem(
                    comparisonId=f"cmp-{len(comparisons) + 1}",
                    topic=topic,
                    originalClaimDescription=claim_desc,
                    originalSource=SourceCoordinates(
                        pageNumber=o_page,
                        paragraphIndex=o_idx,
                        evidence=clean_text(o_text[:100]),
                        validationStatus="SUPPORTED",
                    ),
                    replyResponseType=matched_response_type,
                    replyStatement=matched_reply_statement,
                    replySource=matched_reply_source,
                    notes=(
                        "Silence or absence of answer does not legally imply admission of claim."
                        if matched_response_type == "UNANSWERED"
                        else None
                    ),
                )
            )

            if len(comparisons) >= 8:
                break

        return comparisons


default_notice_reply_comparator = LegalNoticeReplyComparator()
