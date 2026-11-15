import re
from typing import Dict, Any, List, Optional
from app.services.document_summary_validator import DocumentSummaryValidator
from app.schemas.fir_analysis import SourceCoordinates


class FIRAnalysisValidator:
    """
    Substantive grounding and evidentiary consistency validator for FIR Deep Analysis.
    Verifies that all extracted entities, allegations, timeline events, witnesses, and
    potential inconsistencies are genuinely anchored to source paragraphs.
    """

    def __init__(self):
        self.base_validator = DocumentSummaryValidator()

    def validate_fir_analysis(
        self,
        analysis_data: Dict[str, Any],
        pages: List[Dict[str, Any]],
        paragraphs: List[Dict[str, Any]],
    ) -> Dict[str, Any]:
        """
        Validates all component sections of an FIR analysis result in place.
        """
        # 1. Validate People Involved
        for p in analysis_data.get("peopleInvolved", []):
            p["isAccusedProvenGuilty"] = False  # Hard constitutional rule
            src = p.get("source", {})
            evidence = src.get("evidence", "")
            page_num = src.get("pageNumber", 1)
            para_idx = src.get("paragraphIndex")
            status = self.base_validator.validate_provenance(evidence, page_num, paragraphs, pages)
            src["validationStatus"] = status
            p["validationStatus"] = status
            if status == "UNSUPPORTED":
                p["confidence"] = min(float(p.get("confidence", 0.9)), 0.35)

        # 2. Validate Allegations (Crucial: isProvenFact MUST be false)
        for a in analysis_data.get("allegations", []):
            a["isProvenFact"] = False  # Legal safety rule
            src = a.get("source", {})
            evidence = src.get("evidence", "")
            page_num = src.get("pageNumber", 1)
            status = self.base_validator.validate_provenance(evidence, page_num, paragraphs, pages)
            src["validationStatus"] = status
            a["validationStatus"] = status
            if status == "UNSUPPORTED":
                a["confidence"] = min(float(a.get("confidence", 0.9)), 0.35)

        # 3. Validate Timeline
        for t in analysis_data.get("timeline", []):
            src = t.get("source", {})
            evidence = src.get("evidence", "")
            page_num = src.get("pageNumber", 1)
            status = self.base_validator.validate_provenance(evidence, page_num, paragraphs, pages)
            src["validationStatus"] = status
            t["validationStatus"] = status

        # 4. Validate Witnesses
        for w in analysis_data.get("witnesses", []):
            src = w.get("source", {})
            evidence = src.get("evidence", "")
            page_num = src.get("pageNumber", 1)
            status = self.base_validator.validate_provenance(evidence, page_num, paragraphs, pages)
            src["validationStatus"] = status
            w["validationStatus"] = status
            if status == "UNSUPPORTED":
                w["confidence"] = min(float(w.get("confidence", 0.9)), 0.35)

        # 5. Validate Evidence & Materials
        for e in analysis_data.get("evidenceAndMaterials", []):
            src = e.get("source", {})
            evidence = src.get("evidence", "")
            page_num = src.get("pageNumber", 1)
            status = self.base_validator.validate_provenance(evidence, page_num, paragraphs, pages)
            src["validationStatus"] = status
            e["validationStatus"] = status

        # 6. Validate Legal Provisions (Preserve Historical Flags)
        for lp in analysis_data.get("legalProvisions", []):
            src = lp.get("source", {})
            evidence = src.get("evidence", "")
            page_num = src.get("pageNumber", 1)
            status = self.base_validator.validate_provenance(evidence, page_num, paragraphs, pages)
            src["validationStatus"] = status
            lp["validationStatus"] = status

            # Enforce historical statute tagging
            act_code = (lp.get("actShortCode") or "").upper()
            act_name = (lp.get("actName") or "").upper()
            if any(hist in act_code or hist in act_name for hist in ["IPC", "CRPC", "IEA", "INDIAN PENAL CODE", "CODE OF CRIMINAL PROCEDURE", "EVIDENCE ACT"]):
                lp["isHistorical"] = True
            elif any(mod in act_code or mod in act_name for mod in ["BNS", "BNSS", "BSA", "BHARATIYA"]):
                lp["isHistorical"] = False

        # 7. Validate Investigation Details
        for inv in analysis_data.get("investigationDetails", []):
            src = inv.get("source", {})
            evidence = src.get("evidence", "")
            page_num = src.get("pageNumber", 1)
            status = self.base_validator.validate_provenance(evidence, page_num, paragraphs, pages)
            src["validationStatus"] = status
            inv["validationStatus"] = status

        # 8. Validate Potential Inconsistencies
        # Requires BOTH the first and second source statements to be supported
        for inc in analysis_data.get("potentialInconsistencies", []):
            src1 = inc.get("firstSource", {})
            src2 = inc.get("secondSource", {})

            ev1 = src1.get("evidence", "")
            p1 = src1.get("pageNumber", 1)
            st1 = self.base_validator.validate_provenance(ev1, p1, paragraphs, pages)
            src1["validationStatus"] = st1

            ev2 = src2.get("evidence", "")
            p2 = src2.get("pageNumber", 1)
            st2 = self.base_validator.validate_provenance(ev2, p2, paragraphs, pages)
            src2["validationStatus"] = st2

            if st1 == "SUPPORTED" and st2 == "SUPPORTED":
                inc["validationStatus"] = "SUPPORTED"
            elif st1 == "UNSUPPORTED" or st2 == "UNSUPPORTED":
                inc["validationStatus"] = "UNSUPPORTED"
            else:
                inc["validationStatus"] = "PARTIALLY_SUPPORTED"

        return analysis_data


default_fir_analysis_validator = FIRAnalysisValidator()
