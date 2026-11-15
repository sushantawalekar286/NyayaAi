import re
from typing import Dict, Any, List, Optional, Set
from app.schemas.legal_notice_analysis import NoticeTimelineEvent, SourceCoordinates
from app.services.metadata_validation import normalize_date, clean_text


class LegalNoticeTimelineExtractor:
    """Extracts chronological sequence of events described in legal notices and replies."""

    EVENT_PATTERNS = [
        (r"\bentered\s+into\s+(?:an?\s+)?(?:agreement|contract|lease|mou)\b|\bexecuted\s+(?:an?\s+)?agreement\b", "AGREEMENT_EXECUTION"),
        (r"\bissued\s+(?:a\s+)?cheque\b|\btransferred\s+(?:the\s+)?amount\b|\bsupplied\s+goods\b|\bavailed\s+services\b", "TRANSACTION"),
        (r"\bpaid\s+(?:an?\s+)?(?:sum|advance|amount|installment)\b|\bpayment\s+made\b", "PAYMENT"),
        (r"\bcheque\s+(?:was\s+)?dishonoured\b|\breturned\s+unpaid\b|\bfailed\s+to\s+pay\b|\bbreached\s+clause\b|\bfailed\s+to\s+deliver\b", "ALLEGED_BREACH"),
        (r"\breminded\s+you\b|\be-?mails?\s+dated\b|\bletters?\s+dated\b|\breminders?\s+sent\b|\bphone\s+calls?\b", "PRIOR_COMMUNICATION"),
        (r"\bnotice\s+dated\b|\blegal\s+notice\s+issued\s+on\b|\bdate\s+of\s+notice\b", "NOTICE_ISSUANCE"),
        (r"\bdispatched\s+(?:via|by|on)\b|\bsent\s+(?:via|by|through)\s+(?:speed\s+post|registered\s+post|courier)\b", "NOTICE_DISPATCH"),
        (r"\bdelivered\s+on\b|\breceived\s+by\s+you\s+on\b|\bserved\s+upon\s+you\s+on\b", "NOTICE_DELIVERY"),
        (r"\breply\s+dated\b|\bresponse\s+received\s+on\b", "RESPONSE"),
        (r"\bfailing\s+which\s+(?:my\s+client\s+shall|proceedings\s+will)\b|\bintended\s+action\b", "THREATENED_NEXT_ACTION"),
    ]

    DATE_PATTERN = re.compile(
        r"\b(?:on\s+)?([0-9]{1,2}(?:st|nd|rd|th)?\s+[A-Za-z]+,?\s+[0-9]{4}|[0-9]{1,2}[./-][0-9]{1,2}[./-][0-9]{2,4})\b",
        re.IGNORECASE,
    )

    def extract_timeline(
        self,
        paragraphs: List[Dict[str, Any]],
        notice_date: Optional[str] = None,
    ) -> List[NoticeTimelineEvent]:
        events: List[NoticeTimelineEvent] = []
        seen_descriptions: Set[str] = set()

        for idx, p in enumerate(paragraphs):
            text = p.get("text", "")
            page_num = p.get("pageNumber", 1)
            para_idx = p.get("paragraphIndex", idx)

            for pat, cat in self.EVENT_PATTERNS:
                m = re.search(pat, text, re.IGNORECASE)
                if m:
                    phrase = clean_text(m.group(0))
                    if phrase not in seen_descriptions:
                        seen_descriptions.add(phrase)

                        # Find any date near this pattern
                        d_match = self.DATE_PATTERN.search(text)
                        d_text = d_match.group(1) if d_match else None
                        norm_d = None
                        if d_text:
                            norm_d, _ = normalize_date(d_text)

                        events.append(
                            NoticeTimelineEvent(
                                eventId=f"evt-{len(events) + 1}",
                                dateText=d_text,
                                normalizedDate=norm_d,
                                timeText=None,
                                eventDescription=clean_text(text[:160]),
                                eventCategory=cat,
                                source=SourceCoordinates(
                                    pageNumber=page_num,
                                    paragraphIndex=para_idx,
                                    evidence=clean_text(phrase),
                                    validationStatus="SUPPORTED",
                                ),
                                validationStatus="SUPPORTED",
                            )
                        )

            # Generic date detection if no specific pattern matched
            if not any(e.source.paragraph_index == para_idx for e in events):
                d_m = self.DATE_PATTERN.search(text)
                if d_m:
                    raw_d = d_m.group(1)
                    norm_d, _ = normalize_date(raw_d)
                    desc = clean_text(text[:150])
                    if desc not in seen_descriptions and len(desc) > 20:
                        seen_descriptions.add(desc)
                        events.append(
                            NoticeTimelineEvent(
                                eventId=f"evt-{len(events) + 1}",
                                dateText=raw_d,
                                normalizedDate=norm_d,
                                timeText=None,
                                eventDescription=desc,
                                eventCategory="OTHER",
                                source=SourceCoordinates(
                                    pageNumber=page_num,
                                    paragraphIndex=para_idx,
                                    evidence=clean_text(raw_d),
                                    validationStatus="SUPPORTED",
                                ),
                                validationStatus="SUPPORTED",
                            )
                        )

        # Include notice issuance date if known and not already captured
        if notice_date and not any(e.event_category == "NOTICE_ISSUANCE" for e in events):
            norm_iso, raw_d = normalize_date(notice_date)
            events.append(
                NoticeTimelineEvent(
                    eventId=f"evt-{len(events) + 1}",
                    dateText=notice_date,
                    normalizedDate=norm_iso or notice_date,
                    timeText=None,
                    eventDescription="Issuance of legal notice.",
                    eventCategory="NOTICE_ISSUANCE",
                    source=SourceCoordinates(
                        pageNumber=1,
                        paragraphIndex=0,
                        evidence=clean_text(notice_date),
                        validationStatus="SUPPORTED",
                    ),
                    validationStatus="SUPPORTED",
                )
            )

        # Sort chronologically where normalizedDate is available
        events.sort(key=lambda ev: ev.normalized_date or "9999-99-99")
        return events


default_notice_timeline_extractor = LegalNoticeTimelineExtractor()
