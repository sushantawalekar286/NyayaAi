import re
import logging
from typing import List, Dict, Any, Optional, Tuple
from datetime import datetime

from app.schemas.case_intelligence import (
    CaseTimelineEventExtraction,
    TimelineEventType,
    DateCertainty,
    CaseDocumentInput,
)

logger = logging.getLogger("nyaya.case_chronology_synthesizer")

# Standard Indian and international date regex patterns
DATE_PATTERNS = [
    # DD/MM/YYYY or DD-MM-YYYY or DD.MM.YYYY
    (re.compile(r"\b([0-3]?[0-9])[\/\-\.]([0-1]?[0-9])[\/\-\.](20\d\d|19\d\d)\b"), "%d/%m/%Y"),
    # YYYY-MM-DD
    (re.compile(r"\b(20\d\d|19\d\d)[\/\-\.]([0-1]?[0-9])[\/\-\.]([0-3]?[0-9])\b"), "%Y-%m-%d"),
    # 15th January 2024 or 15 January 2024
    (
        re.compile(
            r"\b([0-3]?[0-9])(?:st|nd|rd|th)?\s+(January|February|March|April|May|June|July|August|September|October|November|December)\s*,?\s*(20\d\d|19\d\d)\b",
            re.IGNORECASE,
        ),
        "WORD_MONTH",
    ),
    # January 15, 2024
    (
        re.compile(
            r"\b(January|February|March|April|May|June|July|August|September|October|November|December)\s+([0-3]?[0-9])(?:st|nd|rd|th)?\s*,?\s*(20\d\d|19\d\d)\b",
            re.IGNORECASE,
        ),
        "MONTH_FIRST",
    ),
]

MONTH_MAP = {
    "january": 1, "february": 2, "march": 3, "april": 4, "may": 5, "june": 6,
    "july": 7, "august": 8, "september": 9, "october": 10, "november": 11, "december": 12
}


class CaseChronologySynthesizer:
    """
    Synthesizes a structured legal chronology from case documents,
    pre-extracted Phase 8 artifacts, and user-entered milestones.
    Detects date conflicts and preserves evidentiary provenance.
    """

    def normalize_date_string(self, date_str: str) -> str:
        """Normalizes date string to YYYY-MM-DD format if recognizable."""
        if not date_str:
            return ""
        clean = str(date_str).strip().split("T")[0]
        # DD/MM/YYYY or DD-MM-YYYY or DD.MM.YYYY
        m = re.match(r"^([0-3]?\d)[\/\-\.]([0-1]?\d)[\/\-\.](\d{4})$", clean)
        if m:
            d, mon, y = int(m.group(1)), int(m.group(2)), int(m.group(3))
            if 1 <= d <= 31 and 1 <= mon <= 12 and 1900 <= y <= 2100:
                return f"{y:04d}-{mon:02d}-{d:02d}"
        # YYYY-MM-DD or YYYY/MM/DD
        m2 = re.match(r"^(\d{4})[\/\-\.]([0-1]?\d)[\/\-\.]([0-3]?\d)$", clean)
        if m2:
            y, mon, d = int(m2.group(1)), int(m2.group(2)), int(m2.group(3))
            if 1 <= d <= 31 and 1 <= mon <= 12 and 1900 <= y <= 2100:
                return f"{y:04d}-{mon:02d}-{d:02d}"
        return clean

    def synthesize_chronology(
        self,
        documents: List[CaseDocumentInput],
        user_entered_events: List[Dict[str, Any]],
        case_title: Optional[str] = None,
    ) -> List[CaseTimelineEventExtraction]:
        events: List[CaseTimelineEventExtraction] = []
        seen_events: Dict[str, CaseTimelineEventExtraction] = {}

        # 1. Process user-entered events (Manual, trusted)
        for ue in user_entered_events:
            raw_date = str(ue.get("eventDate") or ue.get("date") or "").strip()
            if not raw_date:
                continue
            date_val = self.normalize_date_string(raw_date)
            title = str(ue.get("title") or "Case Milestone").strip()
            desc = str(ue.get("description") or title).strip()
            etype_str = str(ue.get("eventType") or "Hearing").strip()
            etype = self._parse_event_type(etype_str)

            event = CaseTimelineEventExtraction(
                eventDate=date_val,
                dateCertainty=DateCertainty.EXACT,
                title=title,
                description=desc,
                eventType=etype,
                source="manual",
                confidence=1.0,
                isVerified=bool(ue.get("isVerified", True)),
                orderSummary=ue.get("orderSummary"),
                nextSteps=ue.get("nextSteps"),
            )
            key = f"{date_val}:{title.lower()}"
            seen_events[key] = event
            events.append(event)

        # 2. Extract events from Phase 8 Intelligence Artifacts
        for doc in documents:
            artifact = doc.intelligenceArtifact or {}
            self._extract_from_artifact(doc, artifact, events, seen_events)

        # 3. Extract dates from raw extracted text if events are sparse
        for doc in documents:
            text = doc.extractedText or ""
            if text:
                self._extract_from_text(doc, text, events, seen_events)

        # 4. Check for conflicting dates across documents for identical milestones
        self._detect_date_conflicts(events)

        # 5. Sort events chronologically (exact dates first)
        events.sort(key=self._sort_key)
        return events

    def _parse_event_type(self, val: str) -> TimelineEventType:
        mapping = {
            "hearing": TimelineEventType.HEARING,
            "pleading filed": TimelineEventType.PLEADING_FILED,
            "pleading": TimelineEventType.PLEADING_FILED,
            "order passed": TimelineEventType.ORDER_PASSED,
            "order": TimelineEventType.ORDER_PASSED,
            "notice issued": TimelineEventType.NOTICE_ISSUED,
            "notice": TimelineEventType.NOTICE_ISSUED,
            "arbitral award": TimelineEventType.ARBITRAL_AWARD,
            "award": TimelineEventType.ARBITRAL_AWARD,
            "limitation deadline": TimelineEventType.LIMITATION_DEADLINE,
            "limitation": TimelineEventType.LIMITATION_DEADLINE,
            "incident": TimelineEventType.INCIDENT,
            "communication": TimelineEventType.COMMUNICATION,
        }
        return mapping.get(val.lower(), TimelineEventType.OTHER)

    def _extract_from_artifact(
        self,
        doc: CaseDocumentInput,
        artifact: Dict[str, Any],
        events: List[CaseTimelineEventExtraction],
        seen_events: Dict[str, CaseTimelineEventExtraction],
    ):
        category = (doc.documentCategory or "").upper()

        # A. FIR Analysis Artifact
        if "FIR" in category or "firAnalysis" in artifact or "occurrence_date" in artifact:
            data = artifact.get("firAnalysis") or artifact
            # 1. Date of Occurrence
            occ_date = data.get("occurrence_date") or data.get("incidentDate") or data.get("dateOfOccurrence")
            if occ_date:
                self._add_event_if_new(
                    eventDate=str(occ_date).split("T")[0],
                    title="Alleged Offense Occurrence",
                    description=f"Alleged occurrence of offense as recorded in {doc.fileName}.",
                    eventType=TimelineEventType.INCIDENT,
                    doc=doc,
                    page=1,
                    excerpt=f"Date/time of occurrence: {occ_date}",
                    certainty=DateCertainty.APPROXIMATE if "approx" in str(occ_date).lower() else DateCertainty.EXACT,
                    events=events,
                    seen=seen_events,
                )
            # 2. FIR Registration Date
            reg_date = data.get("registration_date") or data.get("firDate") or data.get("fir_registration_date")
            if reg_date:
                self._add_event_if_new(
                    eventDate=str(reg_date).split("T")[0],
                    title="FIR Registered at Police Station",
                    description=f"First Information Report formally lodged under {doc.fileName}.",
                    eventType=TimelineEventType.NOTICE_ISSUED,
                    doc=doc,
                    page=1,
                    excerpt=f"FIR registered on: {reg_date}",
                    certainty=DateCertainty.EXACT,
                    events=events,
                    seen=seen_events,
                )

        # B. Legal Notice Analysis Artifact
        if "NOTICE" in category or "legalNoticeAnalysis" in artifact:
            data = artifact.get("legalNoticeAnalysis") or artifact
            dispatch = data.get("dispatchDate") or data.get("noticeDate")
            if dispatch:
                self._add_event_if_new(
                    eventDate=str(dispatch).split("T")[0],
                    title="Legal Notice Dispatched",
                    description=f"Demand notice dispatched as per {doc.fileName}.",
                    eventType=TimelineEventType.NOTICE_ISSUED,
                    doc=doc,
                    page=1,
                    excerpt=f"Notice dated: {dispatch}",
                    certainty=DateCertainty.EXACT,
                    events=events,
                    seen=seen_events,
                )
            receipt = data.get("receiptDate")
            if receipt:
                self._add_event_if_new(
                    eventDate=str(receipt).split("T")[0],
                    title="Notice Received by Recipient",
                    description=f"Legal notice served on opposite party as recorded in {doc.fileName}.",
                    eventType=TimelineEventType.COMMUNICATION,
                    doc=doc,
                    page=1,
                    excerpt=f"Service confirmed on: {receipt}",
                    certainty=DateCertainty.EXACT,
                    events=events,
                    seen=seen_events,
                )
            deadline = data.get("complianceDeadlineDate") or data.get("curePeriodDeadline")
            if deadline:
                self._add_event_if_new(
                    eventDate=str(deadline).split("T")[0],
                    title="Statutory Notice Compliance Deadline",
                    description=f"Demanded compliance period expires per {doc.fileName}.",
                    eventType=TimelineEventType.LIMITATION_DEADLINE,
                    doc=doc,
                    page=1,
                    excerpt=f"Compliance deadline: {deadline}",
                    certainty=DateCertainty.EXACT,
                    events=events,
                    seen=seen_events,
                )

        # C. Contract Analysis Artifact
        if "CONTRACT" in category or "AGREEMENT" in category or "contractAnalysis" in artifact:
            data = artifact.get("contractAnalysis") or artifact
            exec_date = data.get("executionDate") or data.get("agreementDate")
            if exec_date:
                self._add_event_if_new(
                    eventDate=str(exec_date).split("T")[0],
                    title="Agreement Executed",
                    description=f"Formal contract execution recorded in {doc.fileName}.",
                    eventType=TimelineEventType.COMMUNICATION,
                    doc=doc,
                    page=1,
                    excerpt=f"Agreement executed on: {exec_date}",
                    certainty=DateCertainty.EXACT,
                    events=events,
                    seen=seen_events,
                )
            eff_date = data.get("effectiveDate")
            if eff_date:
                self._add_event_if_new(
                    eventDate=str(eff_date).split("T")[0],
                    title="Contract Effective Date",
                    description=f"Contract terms come into force per {doc.fileName}.",
                    eventType=TimelineEventType.COMMUNICATION,
                    doc=doc,
                    page=1,
                    excerpt=f"Effective from: {eff_date}",
                    certainty=DateCertainty.EXACT,
                    events=events,
                    seen=seen_events,
                )

    def _extract_from_text(
        self,
        doc: CaseDocumentInput,
        text: str,
        events: List[CaseTimelineEventExtraction],
        seen: Dict[str, CaseTimelineEventExtraction],
    ):
        paragraphs = text.split("\n\n")
        limit = min(len(paragraphs), 50)  # Scan first 50 paragraphs

        for idx, p in enumerate(paragraphs[:limit]):
            p_strip = p.strip()
            if not p_strip:
                continue

            for pattern, ptype in DATE_PATTERNS:
                for match in pattern.finditer(p_strip):
                    parsed_date, certainty = self._parse_matched_date(match, ptype, p_strip)
                    if not parsed_date:
                        continue

                    # Contextual sentence extraction
                    start = max(0, match.start() - 60)
                    end = min(len(p_strip), match.end() + 100)
                    excerpt = p_strip[start:end].replace("\n", " ").strip()

                    title, event_type = self._infer_event_title_and_type(excerpt)
                    key = f"{parsed_date}:{title.lower()}"
                    if key in seen:
                        continue

                    self._add_event_if_new(
                        eventDate=parsed_date,
                        title=title,
                        description=excerpt,
                        eventType=event_type,
                        doc=doc,
                        page=self._estimate_page(doc, match.start()),
                        excerpt=excerpt,
                        certainty=certainty,
                        events=events,
                        seen=seen,
                    )
                    break

    def _parse_matched_date(self, match: re.Match, ptype: str, context: str) -> Tuple[Optional[str], DateCertainty]:
        certainty = DateCertainty.EXACT
        context_lower = context.lower()
        if any(w in context_lower for w in ["on or about", "around", "circa", "approx"]):
            certainty = DateCertainty.APPROXIMATE

        try:
            if ptype == "%d/%m/%Y":
                d, m, y = int(match.group(1)), int(match.group(2)), int(match.group(3))
                if 1 <= d <= 31 and 1 <= m <= 12 and 1900 <= y <= 2100:
                    return f"{y:04d}-{m:02d}-{d:02d}", certainty
            elif ptype == "%Y-%m-%d":
                y, m, d = int(match.group(1)), int(match.group(2)), int(match.group(3))
                if 1 <= d <= 31 and 1 <= m <= 12 and 1900 <= y <= 2100:
                    return f"{y:04d}-{m:02d}-{d:02d}", certainty
            elif ptype == "WORD_MONTH":
                d = int(match.group(1))
                m = MONTH_MAP.get(match.group(2).lower(), 1)
                y = int(match.group(3))
                if 1 <= d <= 31 and 1900 <= y <= 2100:
                    return f"{y:04d}-{m:02d}-{d:02d}", certainty
            elif ptype == "MONTH_FIRST":
                m = MONTH_MAP.get(match.group(1).lower(), 1)
                d = int(match.group(2))
                y = int(match.group(3))
                if 1 <= d <= 31 and 1900 <= y <= 2100:
                    return f"{y:04d}-{m:02d}-{d:02d}", certainty
        except Exception:
            return None, DateCertainty.UNCERTAIN

        return None, DateCertainty.UNCERTAIN

    def _infer_event_title_and_type(self, text: str) -> Tuple[str, TimelineEventType]:
        t_low = text.lower()
        if "hearing" in t_low or "bench" in t_low or "roster" in t_low:
            return "Court Hearing Listed", TimelineEventType.HEARING
        if "order" in t_low or "decree" in t_low or "judgment" in t_low:
            return "Judicial Order Rendered", TimelineEventType.ORDER_PASSED
        if "notice" in t_low or "summon" in t_low:
            return "Formal Legal Notice Issued", TimelineEventType.NOTICE_ISSUED
        if "award" in t_low or "arbitrat" in t_low:
            return "Arbitral Milestone", TimelineEventType.ARBITRAL_AWARD
        if "fir" in t_low or "complaint" in t_low or "police" in t_low:
            return "Police Complaint / FIR Event", TimelineEventType.INCIDENT
        if "agreement" in t_low or "contract" in t_low or "signed" in t_low or "executed" in t_low:
            return "Contract Execution Milestone", TimelineEventType.COMMUNICATION
        if "incident" in t_low or "accident" in t_low or "loss" in t_low or "damage" in t_low:
            return "Reported Incident", TimelineEventType.INCIDENT

        return "Procedural Event", TimelineEventType.OTHER

    def _estimate_page(self, doc: CaseDocumentInput, char_pos: int) -> int:
        if doc.pages and len(doc.pages) > 0:
            accum = 0
            for idx, p in enumerate(doc.pages, 1):
                p_len = len(p.get("text", "") or "")
                accum += p_len
                if char_pos <= accum:
                    return p.get("pageNumber") or idx
            return len(doc.pages)
        return 1

    def _add_event_if_new(
        self,
        eventDate: str,
        title: str,
        description: str,
        eventType: TimelineEventType,
        doc: CaseDocumentInput,
        page: int,
        excerpt: str,
        certainty: DateCertainty,
        events: List[CaseTimelineEventExtraction],
        seen: Dict[str, CaseTimelineEventExtraction],
    ):
        norm_date = self.normalize_date_string(eventDate)
        key = f"{norm_date}:{title.lower()}"
        if key in seen:
            return

        ev = CaseTimelineEventExtraction(
            eventDate=norm_date,
            dateCertainty=certainty,
            title=title,
            description=description,
            eventType=eventType,
            source="ai_extracted",
            documentId=doc.documentId,
            pageNumber=page,
            sourceExcerpt=excerpt[:500],
            confidence=0.9,
            isVerified=False,  # Strict invariant: AI outputs default to unverified
        )
        seen[key] = ev
        events.append(ev)

    def _detect_date_conflicts(self, events: List[CaseTimelineEventExtraction]):
        """
        Detects conflicting dates for the same semantic milestone across different documents.
        """
        milestone_groups: Dict[str, List[CaseTimelineEventExtraction]] = {}
        for ev in events:
            # Group by normalized title
            norm_title = re.sub(r"[^a-zA-Z]", "", ev.title.lower())
            if norm_title:
                milestone_groups.setdefault(norm_title, []).append(ev)
            if ev.eventType == TimelineEventType.INCIDENT:
                milestone_groups.setdefault("__incident__", []).append(ev)

        for group in milestone_groups.values():
            if len(group) >= 2:
                dates = {g.eventDate for g in group}
                if len(dates) > 1:
                    conflict_str = f"CONFLICT: Date discrepancy detected: {len(dates)} conflicting dates found across documents ({', '.join(sorted(dates))})."
                    for g in group:
                        g.conflictDetails = conflict_str
                        g.dateCertainty = DateCertainty.UNCERTAIN

    def _sort_key(self, ev: CaseTimelineEventExtraction):
        clean = ev.eventDate.strip()
        try:
            return datetime.strptime(clean[:10], "%Y-%m-%d")
        except ValueError:
            return datetime.max


default_chronology_synthesizer = CaseChronologySynthesizer()
