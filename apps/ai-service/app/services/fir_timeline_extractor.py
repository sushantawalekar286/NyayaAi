import re
from typing import Dict, Any, List, Optional
from app.services.metadata_validation import normalize_date, clean_text
from app.schemas.fir_analysis import FIRTimelineEvent, SourceCoordinates


class FIRTimelineExtractor:
    """
    Extracts chronological event milestones from FIR text paragraphs.
    Preserves verbatim dates and times, normalizing where possible without speculation.
    """

    EVENT_PATTERNS = [
        (r"\b(?:incident|offence|theft|assault|robbery|accident|occurrence)\s+(?:occurred|took\s+place|happened)\s+(?:on|at)\s+([^\n.,;]+)", "INCIDENT"),
        (r"\b(?:reported|lodged|complained|information\s+received)\s+(?:on|at)\s+([^\n.,;]+)", "POLICE_REPORTING"),
        (r"\bFIR\s+(?:registered|recorded|dated)\s+(?:on|at)?\s*([^\n.,;]+)", "FIR_REGISTRATION"),
        (r"\b(?:medical|hospital|examined|doctor|MLC)\s+(?:on|at)\s+([^\n.,;]+)", "MEDICAL_EXAMINATION"),
        (r"\b(?:site\s+visit|inspection|visited\s+the\s+spot)\s+(?:on|at)\s+([^\n.,;]+)", "POLICE_INSPECTION"),
        (r"\b(?:arrested|apprehended|detained|seized)\s+(?:on|at)\s+([^\n.,;]+)", "INVESTIGATION_ACTIVITY"),
    ]

    DATE_PATTERN = re.compile(
        r"\b(?:on\s+)?(0?[1-9]|[12]\d|3[01])(?:st|nd|rd|th)?(?:/|-|\.|\s+)(0?[1-9]|1[0-2]|[A-Za-z]+)(?:/|-|\.|\s+)(19\d{2}|20\d{2})\b"
    )
    TIME_PATTERN = re.compile(
        r"\b(?:at\s+)?(0?[1-9]|1[0-2]|2[0-3])[:.]([0-5]\d)\s*(?:AM|PM|hrs|hours)?\b",
        re.IGNORECASE,
    )

    def extract_timeline(
        self,
        paragraphs: List[Dict[str, Any]],
        fir_reg_date: Optional[str] = None,
        incident_date: Optional[str] = None,
    ) -> List[FIRTimelineEvent]:
        events: List[FIRTimelineEvent] = []
        seen_descriptions = set()

        for idx, p in enumerate(paragraphs):
            text = p.get("text", "")
            page_num = p.get("pageNumber", 1)
            p_idx = p.get("paragraphIndex", idx)

            # Check specific event patterns
            for pat, cat in self.EVENT_PATTERNS:
                m = re.search(pat, text, re.IGNORECASE)
                if m:
                    phrase = clean_text(m.group(0))
                    if phrase not in seen_descriptions:
                        seen_descriptions.add(phrase)

                        # Extract date & time in proximity
                        d_match = self.DATE_PATTERN.search(text)
                        t_match = self.TIME_PATTERN.search(text)

                        d_text = d_match.group(0).replace("on ", "") if d_match else None
                        norm_d, _ = normalize_date(d_text) if d_text else (None, None)
                        t_text = t_match.group(0).replace("at ", "") if t_match else None

                        events.append(
                            FIRTimelineEvent(
                                eventId=f"evt-{len(events) + 1}",
                                dateText=d_text or (fir_reg_date if cat == "FIR_REGISTRATION" else incident_date),
                                normalizedDate=norm_d,
                                timeText=t_text,
                                eventDescription=phrase,
                                eventCategory=cat,
                                source=SourceCoordinates(
                                    pageNumber=page_num,
                                    paragraphIndex=p_idx,
                                    evidence=clean_text(phrase[:120]),
                                    validationStatus="SUPPORTED",
                                ),
                                validationStatus="SUPPORTED",
                            )
                        )

            # Generic date detection if no event pattern matched
            if not any(e.source.paragraph_index == p_idx for e in events):
                d_m = self.DATE_PATTERN.search(text)
                if d_m:
                    raw_d = d_m.group(0).replace("on ", "")
                    norm_d, _ = normalize_date(raw_d)
                    desc = clean_text(text[:150])
                    if desc not in seen_descriptions:
                        seen_descriptions.add(desc)
                        events.append(
                            FIRTimelineEvent(
                                eventId=f"evt-{len(events) + 1}",
                                dateText=raw_d,
                                normalizedDate=norm_d,
                                timeText=None,
                                eventDescription=desc,
                                eventCategory="INCIDENT" if "alleg" in text.lower() or "stol" in text.lower() else "OTHER",
                                source=SourceCoordinates(
                                    pageNumber=page_num,
                                    paragraphIndex=p_idx,
                                    evidence=clean_text(raw_d),
                                    validationStatus="SUPPORTED",
                                ),
                                validationStatus="SUPPORTED",
                            )
                        )

        # Fallback if text didn't match patterns
        if not events and (fir_reg_date or incident_date):
            if incident_date:
                events.append(
                    FIRTimelineEvent(
                        eventId="evt-1",
                        dateText=incident_date,
                        normalizedDate=None,
                        timeText=None,
                        eventDescription="Alleged incident occurrence",
                        eventCategory="INCIDENT",
                        source=SourceCoordinates(
                            pageNumber=1,
                            paragraphIndex=0,
                            evidence=incident_date,
                            validationStatus="SUPPORTED",
                        ),
                        validationStatus="SUPPORTED",
                    )
                )
            if fir_reg_date:
                events.append(
                    FIRTimelineEvent(
                        eventId=f"evt-{len(events) + 1}",
                        dateText=fir_reg_date,
                        normalizedDate=None,
                        timeText=None,
                        eventDescription="Registration of FIR at Police Station",
                        eventCategory="FIR_REGISTRATION",
                        source=SourceCoordinates(
                            pageNumber=1,
                            paragraphIndex=0,
                            evidence=fir_reg_date,
                            validationStatus="SUPPORTED",
                        ),
                        validationStatus="SUPPORTED",
                    )
                )

        return events


default_fir_timeline_extractor = FIRTimelineExtractor()
