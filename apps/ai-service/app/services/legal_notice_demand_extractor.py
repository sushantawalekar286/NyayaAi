import re
from typing import Dict, Any, List, Optional, Tuple, Set
from app.schemas.legal_notice_analysis import (
    NoticeDemandItem,
    NoticeDeadlineItem,
    NoticeFinancialClaimItem,
    NoticeThreatenedConsequenceItem,
    SourceCoordinates,
)
from app.services.metadata_validation import clean_text, normalize_date


class LegalNoticeDemandExtractor:
    """Extracts demands, deadlines, financial claims, and threatened consequences from legal notices."""

    DEMAND_PATTERNS = [
        (r"\bcall\s+upon\s+you\s+to\s+pay\b|\bdemand\s+(?:that\s+you\s+)?pay\b|\bpay\s+(?:the\s+said\s+amount|to\s+my\s+client)\b", "PAY_OUTSTANDING_AMOUNT"),
        (r"\bvacate\s+and\s+hand\s+over\s+(?:peaceful\s+)?possession\b|\bhand\s+over\s+the\s+premises\b", "VACATE_PREMISES"),
        (r"\bcease\s+and\s+desist\b|\bstop\s+(?:infringing|using|defaming)\b", "CEASE_DESIST"),
        (r"\breturn\s+(?:the\s+)?(?:property|goods|documents|vehicle)\b", "RETURN_PROPERTY"),
        (r"\bperform\s+(?:your\s+)?(?:obligations|terms|contract)\b|\bexecute\s+the\s+sale\s+deed\b", "PERFORM_OBLIGATION"),
        (r"\brefund\s+(?:the\s+)?(?:amount|money|deposit|fees)\b", "ISSUE_REFUND"),
        (r"\bcompensate\s+(?:my\s+client|the\s+claimant)\b|\bpay\s+damages\b", "COMPENSATE_LOSS"),
        (r"\bwithdraw\s+(?:the\s+)?(?:defamatory|alleged|false)\s+statement\b|\btender\s+(?:an\s+unconditional\s+)?apology\b", "WITHDRAW_STATEMENT"),
        (r"\brectify\s+(?:the\s+)?(?:breach|defect|deficiency)\b|\bcure\s+the\s+defect\b", "RECTIFY_BREACH"),
        (r"\bprovide\s+(?:the\s+)?(?:documents|accounts|explanation|records)\b", "PROVIDE_DOCUMENTS"),
        (r"\brespond\s+to\s+this\s+notice\b|\breply\s+to\s+this\s+notice\b", "RESPOND_TO_NOTICE"),
    ]

    DEADLINE_PATTERNS = [
        r"\bwithin\s+(\d+)\s*(?:days|business\s+days|working\s+days)(?:\s+(?:of|from)\s+(?:the\s+)?(?:receipt|date)\s+of\s+this\s+notice)?\b",
        r"\bwithin\s+(a\s+fortnight|one\s+week|two\s+weeks|a\s+month|twenty\s+four\s+hours|48\s+hours)\b",
        r"\bon\s+or\s+before\s+([0-9]{1,2}(?:st|nd|rd|th)?\s+[A-Za-z]+,?\s+[0-9]{4}|[0-9]{1,2}[./-][0-9]{1,2}[./-][0-9]{2,4})\b",
        r"\bforthwith\b|\bimmediately\b|\bwithout\s+(?:any\s+)?further\s+delay\b",
    ]

    AMOUNT_REGEX = re.compile(
        r"(?:Rs\.?|INR|₹)\s*([\d,]+(?:\.\d{1,2})?)(?:\s*/-)?",
        re.IGNORECASE,
    )

    CONSEQUENCE_PATTERNS = [
        (r"\bSection\s+138\s+(?:of\s+)?(?:the\s+)?Negotiable\s+Instruments\s+Act\b|\b138\s+N\.?I\.?\s*Act\b", "CHEQUE_DISHONOUR_PROCEEDINGS"),
        (r"\bcriminal\s+(?:complaint|action|proceedings|charges)\b|\bpolice\s+complaint\b|\bSection\s+(?:406|420|316|318)\b", "CRIMINAL_COMPLAINT"),
        (r"\bcivil\s+suit\b|\bsuit\s+for\s+recovery\b|\brecovery\s+proceedings\b|\blegal\s+proceedings\s+for\s+recovery\b", "RECOVERY_PROCEEDINGS"),
        (r"\bterminate\s+(?:the\s+)?(?:agreement|contract|lease|tenancy)\b|\bstand\s+terminated\b", "CONTRACT_TERMINATION"),
        (r"\bevict(?:ion)?\s+proceedings\b|\bsuit\s+for\s+eviction\b", "EVICTION_PROCEEDINGS"),
        (r"\bclaim\s+damages\b|\bhold\s+you\s+liable\s+for\s+all\s+costs\b|\bat\s+your\s+risk\s+and\s+consequences\b", "DAMAGES_CLAIM"),
        (r"\bconsumer\s+court\b|\bconsumer\s+commission\b|\bNCLT\b|\binsolvency\b", "CIVIL_PROCEEDINGS"),
    ]

    def extract_demands(
        self,
        paragraphs: List[Dict[str, Any]],
        sender_name: Optional[str] = None,
        recipient_name: Optional[str] = None,
    ) -> List[NoticeDemandItem]:
        demands: List[NoticeDemandItem] = []
        seen_actions: Set[Tuple[str, int]] = set()

        for idx, p in enumerate(paragraphs):
            text = p.get("text", "")
            page_num = p.get("pageNumber", 1)
            para_idx = p.get("paragraphIndex", idx)

            for pat, action_type in self.DEMAND_PATTERNS:
                m = re.search(pat, text, re.IGNORECASE)
                if m:
                    key = (action_type, para_idx)
                    if key in seen_actions:
                        continue
                    seen_actions.add(key)

                    # Check for amount in this paragraph
                    amt_val = None
                    amt_m = self.AMOUNT_REGEX.search(text)
                    if amt_m:
                        try:
                            amt_val = float(amt_m.group(1).replace(",", ""))
                        except ValueError:
                            pass

                    # Check for deadline text in this paragraph
                    dl_text = None
                    for dl_pat in self.DEADLINE_PATTERNS:
                        dl_m = re.search(dl_pat, text, re.IGNORECASE)
                        if dl_m:
                            dl_text = clean_text(dl_m.group(0))
                            break

                    consequence_text = None
                    for cq_pat, _ in self.CONSEQUENCE_PATTERNS:
                        cq_m = re.search(cq_pat, text, re.IGNORECASE)
                        if cq_m:
                            consequence_text = clean_text(cq_m.group(0))
                            break

                    demands.append(
                        NoticeDemandItem(
                            demandId=f"dmd-{len(demands) + 1}",
                            description=clean_text(text[:200]),
                            requestingParty=sender_name or "Sender / Client",
                            responsibleRecipient=recipient_name or "Recipient",
                            requestedAction=action_type,
                            amount=amt_val,
                            currency="INR" if amt_val else None,
                            deadlineText=dl_text,
                            conditions="Upon receipt of notice" if "receipt" in text.lower() else None,
                            consequencesStated=consequence_text,
                            source=SourceCoordinates(
                                pageNumber=page_num,
                                paragraphIndex=para_idx,
                                evidence=clean_text(m.group(0)),
                                validationStatus="SUPPORTED",
                            ),
                            validationStatus="SUPPORTED",
                        )
                    )

        return demands

    def extract_deadlines(self, paragraphs: List[Dict[str, Any]]) -> List[NoticeDeadlineItem]:
        deadlines: List[NoticeDeadlineItem] = []
        seen_wordings: Set[str] = set()

        for idx, p in enumerate(paragraphs):
            text = p.get("text", "")
            page_num = p.get("pageNumber", 1)
            para_idx = p.get("paragraphIndex", idx)

            for pat in self.DEADLINE_PATTERNS:
                for match in re.finditer(pat, text, re.IGNORECASE):
                    wording = clean_text(match.group(0))
                    if wording.lower() in seen_wordings:
                        continue
                    seen_wordings.add(wording.lower())

                    # Parse duration in days
                    norm_days = None
                    d_m = re.search(r"\b(\d+)\s*(?:days|business\s+days|working\s+days)\b", wording, re.IGNORECASE)
                    if d_m:
                        norm_days = int(d_m.group(1))
                    elif "fortnight" in wording.lower() or "two weeks" in wording.lower():
                        norm_days = 14
                    elif "one week" in wording.lower():
                        norm_days = 7
                    elif "month" in wording.lower():
                        norm_days = 30
                    elif "24 hours" in wording.lower():
                        norm_days = 1
                    elif "48 hours" in wording.lower():
                        norm_days = 2

                    # Start event
                    start_ev = None
                    is_cond = False
                    if "receipt" in wording.lower() or "receipt" in text.lower():
                        start_ev = "Receipt of this notice"
                        is_cond = True
                    elif "date" in wording.lower():
                        start_ev = "Date of this notice"

                    # Exact date if present
                    exact_date = None
                    date_match = re.search(r"\b([0-9]{1,2}(?:st|nd|rd|th)?\s+[A-Za-z]+,?\s+[0-9]{4}|[0-9]{1,2}[./-][0-9]{1,2}[./-][0-9]{2,4})\b", wording)
                    if date_match:
                        iso_d, _ = normalize_date(date_match.group(1))
                        exact_date = iso_d

                    note_msg = (
                        "Actual calendar deadline cannot be determined from the uploaded document because the date of service/receipt is unavailable."
                        if is_cond and not exact_date
                        else None
                    )

                    deadlines.append(
                        NoticeDeadlineItem(
                            deadlineId=f"dl-{len(deadlines) + 1}",
                            originalWording=wording,
                            normalizedDurationDays=norm_days,
                            startEvent=start_ev,
                            exactCalendarDate=exact_date,
                            actionRequired=clean_text(text[:120]),
                            isConditional=is_cond,
                            notes=note_msg,
                            source=SourceCoordinates(
                                pageNumber=page_num,
                                paragraphIndex=para_idx,
                                evidence=wording,
                                validationStatus="SUPPORTED",
                            ),
                            validationStatus="SUPPORTED",
                        )
                    )

        return deadlines

    def extract_financial_claims(
        self,
        paragraphs: List[Dict[str, Any]],
        sender_name: Optional[str] = None,
    ) -> List[NoticeFinancialClaimItem]:
        claims: List[NoticeFinancialClaimItem] = []
        seen_amounts: Set[float] = set()

        for idx, p in enumerate(paragraphs):
            text = p.get("text", "")
            page_num = p.get("pageNumber", 1)
            para_idx = p.get("paragraphIndex", idx)

            for match in self.AMOUNT_REGEX.finditer(text):
                raw_amt = match.group(1).replace(",", "")
                try:
                    val = float(raw_amt)
                except ValueError:
                    continue

                if val == 0:
                    continue

                if val in seen_amounts:
                    # If this paragraph mentions interest rate, update existing claim
                    int_m = re.search(r"@\s*(\d+(?:\.\d+)?)\s*%\s*(?:p\.?a\.?|per\s+annum)?", text, re.IGNORECASE)
                    if int_m:
                        try:
                            rate = float(int_m.group(1))
                            for c in claims:
                                if c.amount == val and c.interest_rate_percent is None:
                                    c.interest_rate_percent = rate
                                    c.interest_basis = "per annum"
                                    c.calculation_explanation = f"Interest claimed @ {rate}% per annum."
                        except ValueError:
                            pass
                    continue
                seen_amounts.add(val)

                # Determine claim type from surrounding context
                surrounding = text.lower()
                c_type = "OUTSTANDING_PAYMENT"
                if "principal" in surrounding:
                    c_type = "PRINCIPAL"
                elif "interest" in surrounding:
                    c_type = "INTEREST"
                elif "damage" in surrounding or "loss" in surrounding:
                    c_type = "DAMAGES"
                elif "compensation" in surrounding:
                    c_type = "COMPENSATION"
                elif "fee" in surrounding or "counsel" in surrounding or "legal cost" in surrounding:
                    c_type = "ADVOCATE_FEES"
                elif "penalty" in surrounding:
                    c_type = "PENALTY"

                # Check interest rate
                int_rate = None
                int_m = re.search(r"@\s*(\d+(?:\.\d+)?)\s*%\s*(?:p\.?a\.?|per\s+annum)?", text, re.IGNORECASE)
                if int_m:
                    try:
                        int_rate = float(int_m.group(1))
                    except ValueError:
                        pass

                claims.append(
                    NoticeFinancialClaimItem(
                        itemId=f"fin-{len(claims) + 1}",
                        amount=val,
                        formattedAmount=f"INR {val:,.2f}",
                        currency="INR",
                        claimType=c_type,
                        description=clean_text(text[:150]),
                        claimedBy=sender_name or "Sender / Client",
                        relevantDateOrPeriod=None,
                        interestRatePercent=int_rate,
                        interestBasis="per annum" if int_rate else None,
                        calculationExplanation="Interest claimed as stated in notice narrative." if int_rate else None,
                        isEstablishedDebt=False,
                        source=SourceCoordinates(
                            pageNumber=page_num,
                            paragraphIndex=para_idx,
                            evidence=clean_text(match.group(0)),
                            validationStatus="SUPPORTED",
                        ),
                        validationStatus="SUPPORTED",
                    )
                )

        return claims

    def extract_threatened_consequences(
        self,
        paragraphs: List[Dict[str, Any]],
        sender_name: Optional[str] = None,
    ) -> List[NoticeThreatenedConsequenceItem]:
        items: List[NoticeThreatenedConsequenceItem] = []
        seen_types: Set[Tuple[str, int]] = set()

        for idx, p in enumerate(paragraphs):
            text = p.get("text", "")
            page_num = p.get("pageNumber", 1)
            para_idx = p.get("paragraphIndex", idx)

            for pat, act_type in self.CONSEQUENCE_PATTERNS:
                m = re.search(pat, text, re.IGNORECASE)
                if m:
                    key = (act_type, para_idx)
                    if key in seen_types:
                        continue
                    seen_types.add(key)

                    # Check if action is threatened vs already initiated
                    is_initiated = bool(re.search(r"\bhave\s+(?:already\s+)?filed\b|\balready\s+initiated\b", text, re.IGNORECASE))

                    items.append(
                        NoticeThreatenedConsequenceItem(
                            consequenceId=f"csq-{len(items) + 1}",
                            description=clean_text(text[:180]),
                            threatenedActionType=act_type,
                            threateningParty=sender_name or "Sender / Counsel",
                            statedCondition="Failure to comply within specified response period",
                            relevantDeadline=None,
                            isActionAlreadyInitiated=is_initiated,
                            source=SourceCoordinates(
                                pageNumber=page_num,
                                paragraphIndex=para_idx,
                                evidence=clean_text(m.group(0)),
                                validationStatus="SUPPORTED",
                            ),
                            validationStatus="SUPPORTED",
                        )
                    )

        return items


default_notice_demand_extractor = LegalNoticeDemandExtractor()
