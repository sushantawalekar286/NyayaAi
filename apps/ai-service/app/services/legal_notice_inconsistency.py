import re
from typing import Dict, Any, List, Optional
from app.schemas.legal_notice_analysis import (
    NoticePotentialInconsistencyItem,
    NoticeFinancialClaimItem,
    NoticeDeadlineItem,
    SourceCoordinates,
)
from app.services.metadata_validation import clean_text


class LegalNoticeInconsistencyDetector:
    """Detects internal contradictory statements in legal notices with dual-source grounding."""

    def detect_inconsistencies(
        self,
        paragraphs: List[Dict[str, Any]],
        deadlines: Optional[List[NoticeDeadlineItem]] = None,
        financial_claims: Optional[List[NoticeFinancialClaimItem]] = None,
    ) -> List[NoticePotentialInconsistencyItem]:
        inconsistencies: List[NoticePotentialInconsistencyItem] = []

        # 1. Contradictory Deadlines (e.g., 7 days in one paragraph vs 15 days in another)
        if deadlines and len(deadlines) >= 2:
            durations = [dl for dl in deadlines if dl.normalized_duration_days is not None]
            for i in range(len(durations)):
                for j in range(i + 1, len(durations)):
                    d1 = durations[i]
                    d2 = durations[j]
                    if (
                        d1.normalized_duration_days != d2.normalized_duration_days
                        and d1.source.paragraph_index != d2.source.paragraph_index
                    ):
                        inconsistencies.append(
                            NoticePotentialInconsistencyItem(
                                issueId=f"inc-dl-{len(inconsistencies) + 1}",
                                issueType="DEADLINE_CONFLICT",
                                firstStatement=d1.original_wording,
                                firstSource=d1.source,
                                secondStatement=d2.original_wording,
                                secondSource=d2.source,
                                explanation=(
                                    f"Potential inconsistency requiring review: Notice specifies {d1.normalized_duration_days} days "
                                    f"in paragraph {d1.source.paragraph_index} but {d2.normalized_duration_days} days in paragraph {d2.source.paragraph_index}."
                                ),
                                reviewPriority="HIGH",
                                validationStatus="SUPPORTED",
                            )
                        )

        # 2. Conflicting Agreement Dates or Numbers
        agreement_refs = []
        for idx, p in enumerate(paragraphs):
            text = p.get("text", "")
            page_num = p.get("pageNumber", 1)
            para_idx = p.get("paragraphIndex", idx)

            m = re.search(r"\bagreement\s+dated\s+([0-9]{1,2}(?:st|nd|rd|th)?\s+[A-Za-z]+,?\s+[0-9]{4}|[0-9]{1,2}[./-][0-9]{1,2}[./-][0-9]{2,4})\b", text, re.IGNORECASE)
            if m:
                agreement_refs.append((clean_text(m.group(1)), clean_text(m.group(0)), page_num, para_idx))

        if len(agreement_refs) >= 2:
            first_date, first_ev, p1, idx1 = agreement_refs[0]
            for second_date, second_ev, p2, idx2 in agreement_refs[1:]:
                if first_date != second_date and idx1 != idx2:
                    inconsistencies.append(
                        NoticePotentialInconsistencyItem(
                            issueId=f"inc-dt-{len(inconsistencies) + 1}",
                            issueType="DATE_CONFLICT",
                            firstStatement=f"Agreement dated {first_date}",
                            firstSource=SourceCoordinates(pageNumber=p1, paragraphIndex=idx1, evidence=first_ev, validationStatus="SUPPORTED"),
                            secondStatement=f"Agreement dated {second_date}",
                            secondSource=SourceCoordinates(pageNumber=p2, paragraphIndex=idx2, evidence=second_ev, validationStatus="SUPPORTED"),
                            explanation=f"Potential inconsistency requiring review: Document refers to agreement dated {first_date} and later {second_date}.",
                            reviewPriority="MEDIUM",
                            validationStatus="SUPPORTED",
                        )
                    )

        return inconsistencies


default_notice_inconsistency_detector = LegalNoticeInconsistencyDetector()
