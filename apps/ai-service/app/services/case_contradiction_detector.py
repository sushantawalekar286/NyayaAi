import re
import logging
from typing import List, Dict, Any, Optional, Tuple

from app.schemas.case_intelligence import (
    CaseContradictionItem,
    CaseMissingInfoItem,
    CaseDocumentInput,
    CaseTimelineEventExtraction,
    CasePartyExtraction,
)

logger = logging.getLogger("nyaya.case_contradiction_detector")

# Regex to detect monetary amounts in Indian format (₹, Rs., INR, Lakh, Crore)
AMOUNT_PATTERN = re.compile(
    r"(?:₹|rs\.?|inr)\s*([\d,]+(?:\.\d+)?)\s*(lakh|lakhs|crore|crores|thousand)?",
    re.IGNORECASE,
)


class CaseContradictionDetector:
    """
    Detects cross-document contradictions (dates, monetary amounts, party assertions)
    and identifies critical missing information / evidentiary gaps.
    """

    def parse_amount(self, match_tuple: Tuple[str, str]) -> Optional[float]:
        num_str, unit = match_tuple
        clean_num = num_str.replace(",", "").strip()
        try:
            val = float(clean_num)
            unit_low = (unit or "").lower()
            if "crore" in unit_low:
                val *= 10000000.0
            elif "lakh" in unit_low:
                val *= 100000.0
            elif "thousand" in unit_low:
                val *= 1000.0
            return val
        except ValueError:
            return None

    def detect_contradictions(
        self,
        documents: List[CaseDocumentInput],
        timeline_events: List[CaseTimelineEventExtraction],
        parties: Optional[List[CasePartyExtraction]] = None,
    ) -> Tuple[List[CaseContradictionItem], List[CaseMissingInfoItem]]:
        contradictions: List[CaseContradictionItem] = []
        missing_info: List[CaseMissingInfoItem] = []

        # 1. Timeline Date Contradictions (from conflicting events found during synthesis)
        for event in timeline_events:
            if event.conflictDetails and event.conflictDetails.startswith("CONFLICT:"):
                # Parse conflict details
                contradictions.append(
                    CaseContradictionItem(
                        topic=f"Date Discrepancy: {event.title}",
                        description=f"Conflicting dates or chronology recorded across documents for event '{event.title}'. {event.conflictDetails}",
                        severity="high" if event.eventType.value in ["Incident", "Hearing", "Order Passed"] else "medium",
                        involvedDocumentIds=[event.documentId] if event.documentId else [],
                        conflictRationale="Inconsistent dates in legal proceedings affect credibility, limitation, and evidentiary reliability.",
                    )
                )

        # 2. Financial Amount Contradictions Across Documents
        doc_amounts: Dict[str, List[Tuple[float, str, str]]] = {}  # docId -> list of (amount_val, raw_str, doc_filename)

        for doc in documents:
            doc_id = doc.documentId
            fname = doc.fileName
            doc_amounts[doc_id] = []

            # Check artifact first
            artifact = doc.intelligenceArtifact or {}
            art_amt = artifact.get("totalClaimAmount") or artifact.get("financialDetails", {}).get("totalValue") or artifact.get("disputedAmount")
            if art_amt:
                try:
                    val = float(str(art_amt).replace(",", "").replace("₹", "").strip())
                    doc_amounts[doc_id].append((val, f"₹{val:,.2f}", fname))
                except ValueError:
                    pass

            # Scan raw text for monetary sums
            raw_text = doc.extractedText or ""
            matches = AMOUNT_PATTERN.findall(raw_text)
            for m in matches:
                amt = self.parse_amount(m)
                if amt and amt > 5000:  # Ignore trivial figures
                    raw_str = f"₹{amt:,.2f}"
                    # Don't add duplicate amounts for same doc
                    if not any(abs(existing[0] - amt) < 1.0 for existing in doc_amounts[doc_id]):
                        doc_amounts[doc_id].append((amt, raw_str, fname))

        # Cross-compare amounts across different documents
        doc_ids = list(doc_amounts.keys())
        for i in range(len(doc_ids)):
            for j in range(i + 1, len(doc_ids)):
                id_a, id_b = doc_ids[i], doc_ids[j]
                amts_a = doc_amounts[id_a]
                amts_b = doc_amounts[id_b]

                if amts_a and amts_b:
                    # Look for max claim comparison
                    max_a = max(amts_a, key=lambda x: x[0])
                    max_b = max(amts_b, key=lambda x: x[0])

                    # If significant variance (> 15% difference and > 50,000 difference)
                    diff = abs(max_a[0] - max_b[0])
                    if diff > 50000 and (diff / max(max_a[0], max_b[0])) > 0.15:
                        contradictions.append(
                            CaseContradictionItem(
                                topic="Discrepancy in Disputed / Claimed Financial Amounts",
                                description=(
                                    f"Discrepancy between financial figures cited in '{max_a[2]}' ({max_a[1]}) "
                                    f"and '{max_b[2]}' ({max_b[1]}). Difference: ₹{diff:,.2f}."
                                ),
                                severity="high",
                                involvedDocumentIds=[id_a, id_b],
                                claimA={"claim": f"Amount cited as {max_a[1]}", "source": max_a[2], "documentId": id_a},
                                claimB={"claim": f"Amount cited as {max_b[1]}", "source": max_b[2], "documentId": id_b},
                                conflictRationale="Financial claims must be reconciled with bank statements, invoices, or ledger accounts to avoid challenge under cross-examination.",
                            )
                        )

        # 3. Missing Information & Evidentiary Gaps Detection
        has_fir = any("fir" in (d.documentCategory or "").lower() or (d.intelligenceArtifact or {}).get("firNumber") for d in documents)
        has_notice = any("notice" in (d.documentCategory or "").lower() or (d.intelligenceArtifact or {}).get("sender") for d in documents)
        has_contract = any("contract" in (d.documentCategory or "").lower() or (d.intelligenceArtifact or {}).get("clauses") for d in documents)
        has_electronic_evidence = any(
            "cctv" in (d.extractedText or "").lower()
            or "whatsapp" in (d.extractedText or "").lower()
            or "email" in (d.extractedText or "").lower()
            for d in documents
        )
        has_cert_65b_63 = any(
            "65b" in (d.extractedText or "").lower()
            or "section 63" in (d.extractedText or "").lower()
            or "certificate" in (d.extractedText or "").lower()
            for d in documents
        )

        # Missing Electronic Evidence Certificate
        if has_electronic_evidence and not has_cert_65b_63:
            missing_info.append(
                CaseMissingInfoItem(
                    item="Mandatory Electronic Evidence Certificate under Section 63 BSA, 2023 / Section 65B IEA, 1872",
                    significance="Crucial for evidentiary admissibility. Without this statutory certificate, electronic records (WhatsApp chats, emails, CDRs) are inadmissible per Supreme Court ruling in Arjun Panditrao Chhotkar v. Kailash Kushanrao Gorantyal (2020).",
                    recommendedAction="Obtain contemporaneous affidavit / certificate signed by the person in lawful control of the device/system producing the electronic record.",
                    category="AUTHORITY",
                )
            )

        # Missing Proof of Service of Notice
        if has_notice:
            has_postal_receipt = any(
                "speed post" in (d.extractedText or "").lower()
                or "tracking" in (d.extractedText or "").lower()
                or "acknowledgement" in (d.extractedText or "").lower()
                or "postal" in (d.extractedText or "").lower()
                for d in documents
            )
            if not has_postal_receipt:
                missing_info.append(
                    CaseMissingInfoItem(
                        item="Proof of Delivery / Postal Tracking / Acknowledgement Due for Statutory Notice",
                        significance="Mandatory to establish deemed service and accrual of cause of action (e.g. under Section 138 NI Act or Section 27 General Clauses Act).",
                        recommendedAction="Upload postal speed post receipt, India Post consignment delivery track report, or email delivery logs.",
                        category="EXHIBIT",
                    )
                )

        # Missing Police Case Diary / Section 161 CrPC / 180 BNSS Statements
        if has_fir:
            missing_info.append(
                CaseMissingInfoItem(
                    item="Police Statements under Section 161 CrPC / Section 180 BNSS or Charge Sheet (Section 173 CrPC / 193 BNSS)",
                    significance="Required to identify contradictions between the initial FIR information and subsequent investigative witness statements.",
                    recommendedAction="Procure certified copies of witness statements and final police investigation report from the trial court record.",
                    category="DOCUMENT",
                )
            )

        # Contract Missing Annexures / Schedules
        if has_contract:
            missing_info.append(
                CaseMissingInfoItem(
                    item="Contract Schedules, Work Orders, and Amendments referenced in Master Agreement",
                    significance="Determines the exact scope of performance, specifications, and payment milestones applicable to the dispute.",
                    recommendedAction="Verify whether all schedules and executed amendments are uploaded into the case dossier.",
                    category="DOCUMENT",
                )
            )

        # If zero documents uploaded
        if not documents:
            missing_info.append(
                CaseMissingInfoItem(
                    item="Primary Case Pleadings or Originating Documents",
                    significance="No case documents have been uploaded to substantiate the case workspace.",
                    recommendedAction="Upload foundational documents such as the Petition, Complaint, FIR, Notice, or Agreement.",
                    category="DOCUMENT",
                )
            )

        return contradictions, missing_info


default_contradiction_detector = CaseContradictionDetector()
