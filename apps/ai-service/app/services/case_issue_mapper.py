import re
import logging
from typing import List, Dict, Any, Optional

from app.schemas.case_intelligence import (
    CaseIssueExtraction,
    CaseIssueFact,
    IssueCategory,
    IssueStatus,
    IssuePriority,
    StatutoryProvisionRef,
    CaseDocumentInput,
    CaseTimelineEventExtraction,
    CasePartyExtraction,
)
from app.services.case_statutory_mapper import default_statutory_mapper

logger = logging.getLogger("nyaya.case_issue_mapper")


class CaseIssueMapper:
    """
    Identifies legal issues (Substantive, Evidentiary, Procedural, Jurisdiction, Limitation)
    from case facts, documents, timeline events, and statutory provisions.
    Integrates with CaseStatutoryMapper to cross-walk colonial and modern statutory references.
    """

    def __init__(self, statutory_mapper=None):
        self.statutory_mapper = statutory_mapper or default_statutory_mapper

    def extract_issues(
        self,
        case_title: str,
        case_type: Optional[str] = None,
        court: Optional[str] = None,
        description: Optional[str] = None,
        documents: Optional[List[CaseDocumentInput]] = None,
        timeline_events: Optional[List[CaseTimelineEventExtraction]] = None,
        parties: Optional[List[CasePartyExtraction]] = None,
    ) -> List[CaseIssueExtraction]:
        """
        Synthesizes structured legal issues from documents, pre-extracted artifacts, and events.
        """
        issues: List[CaseIssueExtraction] = []
        seen_titles = set()

        def add_issue(issue: CaseIssueExtraction):
            norm = issue.title.strip().lower()
            if norm not in seen_titles:
                seen_titles.add(norm)
                issues.append(issue)

        # Find earliest incident date for statutory mapping
        earliest_incident_date: Optional[str] = None
        if timeline_events:
            for ev in timeline_events:
                if ev.eventType.value == "Incident" or "incident" in ev.title.lower() or "offence" in ev.title.lower():
                    earliest_incident_date = ev.eventDate
                    break

        # 1. Scan Phase 8 Document Artifacts for Issues & Offenses
        if documents:
            for doc in documents:
                doc_id = doc.documentId
                artifact = doc.intelligenceArtifact or {}

                # A. FIR Artifacts
                if artifact.get("firNumber") or artifact.get("penalSections"):
                    penal_sections = artifact.get("penalSections") or []
                    provisions_refs: List[StatutoryProvisionRef] = []

                    for sec in penal_sections:
                        sec_str = sec if isinstance(sec, str) else sec.get("section", "")
                        statute_str = sec.get("act", "IPC") if isinstance(sec, dict) else "IPC"
                        ref = self.statutory_mapper.map_statutory_provision(
                            statute_name=statute_str,
                            section_number=sec_str,
                            incident_date_str=earliest_incident_date,
                        )
                        provisions_refs.append(ref)

                    if provisions_refs:
                        sec_labels = [f"{r.statute} s.{r.section}" for r in provisions_refs[:4]]
                        title = f"Whether elements of alleged offenses under {', '.join(sec_labels)} are prima facie established"
                        desc = (
                            f"Assessment of whether the factual allegations set forth in FIR {artifact.get('firNumber', '')} "
                            f"disclose the ingredients of offenses punishable under {', '.join(sec_labels)}, "
                            f"and whether prosecution satisfies the statutory threshold."
                        )
                        supporting_facts = []
                        if artifact.get("allegationsSummary"):
                            supporting_facts.append(
                                CaseIssueFact(
                                    fact=str(artifact["allegationsSummary"])[:300],
                                    sourceType="pleading",
                                    documentId=doc_id,
                                )
                            )

                        add_issue(
                            CaseIssueExtraction(
                                title=title,
                                description=desc,
                                issueCategory=IssueCategory.SUBSTANTIVE_LAW,
                                status=IssueStatus.FRAMED,
                                priority=IssuePriority.HIGH,
                                supportingFacts=supporting_facts,
                                relatedDocumentIds=[doc_id],
                                relatedStatutoryProvisions=provisions_refs,
                                source="ai_identified",
                                isVerified=False,
                            )
                        )

                    # Check for delay in lodging FIR
                    delay_days = artifact.get("incidentDetails", {}).get("delayInFIRDays") or artifact.get("delayDays")
                    if delay_days and int(delay_days) > 1:
                        procedural_ref = self.statutory_mapper.map_statutory_provision(
                            statute_name="CrPC",
                            section_number="154",
                            incident_date_str=earliest_incident_date,
                            context="Delay in lodging FIR",
                        )
                        add_issue(
                            CaseIssueExtraction(
                                title=f"Whether unexplained delay of {delay_days} days in lodging FIR is fatal to prosecution",
                                description=(
                                    f"The FIR was registered after an apparent delay of {delay_days} days from the date of incident. "
                                    f"Under Section 154 CrPC / Section 173 BNSS, unexplained delay requires scrutiny to rule out "
                                    f"embellishment, deliberation, or false implication."
                                ),
                                issueCategory=IssueCategory.PROCEDURAL_COMPLIANCE,
                                status=IssueStatus.CONTESTED,
                                priority=IssuePriority.HIGH,
                                supportingFacts=[
                                    CaseIssueFact(
                                        fact=f"Reported incident delay of {delay_days} days between occurrence and FIR registration.",
                                        sourceType="document_record",
                                        documentId=doc_id,
                                    )
                                ],
                                relatedDocumentIds=[doc_id],
                                relatedStatutoryProvisions=[procedural_ref],
                                uncertaintyNotes="Prosecution explanation for delay must be examined in charge sheet/case diary.",
                                source="ai_identified",
                                isVerified=False,
                            )
                        )

                # B. Legal Notice Artifacts
                if artifact.get("demands") or artifact.get("sender") or artifact.get("disputeSummary"):
                    dispute = artifact.get("disputeSummary") or artifact.get("demands") or "monetary or contractual dispute"
                    statutory_refs = []
                    if "cheque" in str(dispute).lower() or "138" in str(dispute):
                        ni_ref = self.statutory_mapper.map_statutory_provision(
                            statute_name="Negotiable Instruments Act",
                            section_number="138",
                            incident_date_str=earliest_incident_date,
                        )
                        statutory_refs.append(ni_ref)

                    add_issue(
                        CaseIssueExtraction(
                            title="Whether statutory notice compliance and cause of action are established",
                            description=(
                                f"Assessment of whether the statutory demand notice served on respondent satisfies legal requirements, "
                                f"including demand clarity, statutory response window, and service of notice."
                            ),
                            issueCategory=IssueCategory.PROCEDURAL_COMPLIANCE,
                            status=IssueStatus.FRAMED,
                            priority=IssuePriority.MEDIUM,
                            supportingFacts=[
                                CaseIssueFact(
                                    fact=f"Notice issued concerning: {str(dispute)[:200]}",
                                    sourceType="pleading",
                                    documentId=doc_id,
                                )
                            ],
                            relatedDocumentIds=[doc_id],
                            relatedStatutoryProvisions=statutory_refs,
                            source="ai_identified",
                            isVerified=False,
                        )
                    )

                # C. Contract Artifacts
                if artifact.get("clauses") or artifact.get("governingLaw") or artifact.get("disputeResolution"):
                    gov_law = artifact.get("governingLaw", "")
                    disp_res = artifact.get("disputeResolution", "")
                    if "arbitration" in str(disp_res).lower() or "arbitrator" in str(disp_res).lower():
                        arb_ref = self.statutory_mapper.map_statutory_provision(
                            statute_name="Arbitration and Conciliation Act",
                            section_number="8",
                            incident_date_str=earliest_incident_date,
                            context="Arbitration clause referral",
                        )
                        add_issue(
                            CaseIssueExtraction(
                                title="Whether dispute is referable to arbitration under Section 8/11 of Arbitration Act",
                                description=(
                                    "The agreement contains an arbitration agreement clause. Evaluating whether civil or commercial "
                                    "proceedings are barred and subject to mandatory reference to arbitration."
                                ),
                                issueCategory=IssueCategory.JURISDICTION_FORUM,
                                status=IssueStatus.FRAMED,
                                priority=IssuePriority.HIGH,
                                supportingFacts=[
                                    CaseIssueFact(
                                        fact=f"Dispute resolution clause specifies arbitration: {str(disp_res)[:200]}",
                                        sourceType="document_record",
                                        documentId=doc_id,
                                    )
                                ],
                                relatedDocumentIds=[doc_id],
                                relatedStatutoryProvisions=[arb_ref],
                                source="ai_identified",
                                isVerified=False,
                            )
                        )

        # 2. General Case-Type Inferred Issues (If no doc artifacts yielded substantive issues)
        if len(issues) == 0:
            c_type = (case_type or "").lower()
            if "criminal" in c_type or "bail" in c_type:
                ref = self.statutory_mapper.map_statutory_provision(
                    statute_name="BNSS",
                    section_number="482",
                    incident_date_str=earliest_incident_date,
                    context="Anticipatory / Regular Bail Criteria",
                )
                add_issue(
                    CaseIssueExtraction(
                        title="Whether accused satisfies statutory conditions for grant of bail",
                        description="Evaluating whether the applicant has satisfied bail parameters, absence of flight risk, and non-tampering conditions.",
                        issueCategory=IssueCategory.SUBSTANTIVE_LAW,
                        status=IssueStatus.FRAMED,
                        priority=IssuePriority.HIGH,
                        relatedStatutoryProvisions=[ref],
                        source="ai_identified",
                        isVerified=False,
                    )
                )
            elif "civil" in c_type or "commercial" in c_type:
                add_issue(
                    CaseIssueExtraction(
                        title="Whether plaintiff is entitled to relief claimed and within prescribed period of limitation",
                        description="Evaluation of cause of action, pecuniary/territorial jurisdiction, and compliance with the Limitation Act, 1963.",
                        issueCategory=IssueCategory.LIMITATION_DELAY,
                        status=IssueStatus.FRAMED,
                        priority=IssuePriority.MEDIUM,
                        source="ai_identified",
                        isVerified=False,
                    )
                )
            else:
                add_issue(
                    CaseIssueExtraction(
                        title=f"Whether cause of action is established in {case_title or 'Matter'}",
                        description="Core substantive dispute and legal claims requiring judicial determination.",
                        issueCategory=IssueCategory.SUBSTANTIVE_LAW,
                        status=IssueStatus.FRAMED,
                        priority=IssuePriority.MEDIUM,
                        source="ai_identified",
                        isVerified=False,
                    )
                )

        # 3. Always include Evidentiary Admissibility (BSA 2023 / IEA 1872) for electronic records if applicable
        has_electronic_evidence = False
        if documents:
            for doc in documents:
                txt = (doc.extractedText or "").lower()
                if "cctv" in txt or "whatsapp" in txt or "email" in txt or "phone" in txt or "call recording" in txt or "audio" in txt:
                    has_electronic_evidence = True
                    break

        if has_electronic_evidence:
            bsa_ref = self.statutory_mapper.map_statutory_provision(
                statute_name="BSA",
                section_number="63",
                incident_date_str=earliest_incident_date,
                context="Electronic records certificate",
            )
            add_issue(
                CaseIssueExtraction(
                    title="Admissibility of electronic records and mandatory certificate requirement",
                    description=(
                        "Assessment of whether electronic records (emails, mobile messages, digital logs) "
                        "comply with mandatory certification requirements under Section 63 BSA, 2023 / Section 65B IEA, 1872."
                    ),
                    issueCategory=IssueCategory.EVIDENTIARY_ADMISSIBILITY,
                    status=IssueStatus.FRAMED,
                    priority=IssuePriority.MEDIUM,
                    relatedStatutoryProvisions=[bsa_ref],
                    uncertaintyNotes="Electronic records are inadmissible without contemporaneous certificate under Section 63 BSA / 65B IEA.",
                    source="ai_identified",
                    isVerified=False,
                )
            )

        return issues


default_issue_mapper = CaseIssueMapper()
