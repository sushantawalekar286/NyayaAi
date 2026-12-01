from typing import Dict, Any, List
from app.services.document_summary_validator import DocumentSummaryValidator
from app.schemas.legal_notice_analysis import SourceCoordinates


class LegalNoticeValidator:
    """Validates source grounding, coordinates, and legal assertions for legal notices."""

    def __init__(self):
        self.base_validator = DocumentSummaryValidator()

    def validate_legal_notice_analysis(
        self,
        analysis_data: Dict[str, Any],
        paragraphs: List[Dict[str, Any]],
        pages: List[Dict[str, Any]],
    ) -> Dict[str, Any]:
        """Validates all coordinates, quote evidence, and legal neutrality constraints."""

        # 1. Enforce Presumption of Non-Liability on Claims
        for c in analysis_data.get("claims", []):
            c["isProvenFact"] = False
            src = c.get("source", {})
            evidence = src.get("evidence", "")
            page_num = src.get("pageNumber", 1)
            status = self.base_validator.validate_provenance(evidence, page_num, paragraphs, pages)
            src["validationStatus"] = status
            c["validationStatus"] = status
            if status == "UNSUPPORTED":
                c["confidence"] = min(float(c.get("confidence", 0.90)), 0.35)

        # 2. Validate Parties
        for p in analysis_data.get("parties", []):
            src = p.get("source", {})
            evidence = src.get("evidence", "")
            page_num = src.get("pageNumber", 1)
            status = self.base_validator.validate_provenance(evidence, page_num, paragraphs, pages)
            src["validationStatus"] = status
            p["validationStatus"] = status
            if status == "UNSUPPORTED":
                p["confidence"] = min(float(p.get("confidence", 0.90)), 0.35)

        # 3. Validate Subject and Background
        sb = analysis_data.get("subjectAndBackground", {})
        if sb and "source" in sb:
            src = sb["source"]
            evidence = src.get("evidence", "")
            page_num = src.get("pageNumber", 1)
            status = self.base_validator.validate_provenance(evidence, page_num, paragraphs, pages)
            src["validationStatus"] = status

        # 4. Validate Demands
        for d in analysis_data.get("demands", []):
            src = d.get("source", {})
            evidence = src.get("evidence", "")
            page_num = src.get("pageNumber", 1)
            status = self.base_validator.validate_provenance(evidence, page_num, paragraphs, pages)
            src["validationStatus"] = status
            d["validationStatus"] = status

        # 5. Validate Deadlines
        for dl in analysis_data.get("deadlines", []):
            src = dl.get("source", {})
            evidence = src.get("evidence", "")
            page_num = src.get("pageNumber", 1)
            status = self.base_validator.validate_provenance(evidence, page_num, paragraphs, pages)
            src["validationStatus"] = status
            dl["validationStatus"] = status

        # 6. Validate Financial Claims
        for fc in analysis_data.get("financialClaims", []):
            fc["isEstablishedDebt"] = False
            src = fc.get("source", {})
            evidence = src.get("evidence", "")
            page_num = src.get("pageNumber", 1)
            status = self.base_validator.validate_provenance(evidence, page_num, paragraphs, pages)
            src["validationStatus"] = status
            fc["validationStatus"] = status

        # 7. Validate Legal References
        for lp in analysis_data.get("legalReferences", []):
            act_name = lp.get("actOrAgreementName", "").upper()
            sec_num = str(lp.get("sectionOrClause", ""))
            # Check historical colonial statutes
            if "PENAL" in act_name or "IPC" in act_name or "CRIMINAL PROCEDURE" in act_name or "CRPC" in act_name or "EVIDENCE ACT" in act_name or "IEA" in act_name:
                lp["isHistorical"] = True

            src = lp.get("source", {})
            evidence = src.get("evidence", "")
            page_num = src.get("pageNumber", 1)
            status = self.base_validator.validate_provenance(evidence, page_num, paragraphs, pages)
            src["validationStatus"] = status
            lp["validationStatus"] = status

        # 8. Validate Threatened Consequences
        for cq in analysis_data.get("threatenedConsequences", []):
            src = cq.get("source", {})
            evidence = src.get("evidence", "")
            page_num = src.get("pageNumber", 1)
            status = self.base_validator.validate_provenance(evidence, page_num, paragraphs, pages)
            src["validationStatus"] = status
            cq["validationStatus"] = status

        # 9. Validate Evidence & Materials
        for ev in analysis_data.get("evidenceAndMaterials", []):
            src = ev.get("source", {})
            evidence = src.get("evidence", "")
            page_num = src.get("pageNumber", 1)
            status = self.base_validator.validate_provenance(evidence, page_num, paragraphs, pages)
            src["validationStatus"] = status
            ev["validationStatus"] = status

        # 10. Validate Timeline
        for t in analysis_data.get("timeline", []):
            src = t.get("source", {})
            evidence = src.get("evidence", "")
            page_num = src.get("pageNumber", 1)
            status = self.base_validator.validate_provenance(evidence, page_num, paragraphs, pages)
            src["validationStatus"] = status
            t["validationStatus"] = status

        # 11. Validate Potential Inconsistencies (both statements must be supported)
        valid_inconsistencies = []
        for inc in analysis_data.get("potentialInconsistencies", []):
            s1 = inc.get("firstSource", {})
            s2 = inc.get("secondSource", {})
            status1 = self.base_validator.validate_provenance(s1.get("evidence", ""), s1.get("pageNumber", 1), paragraphs, pages)
            status2 = self.base_validator.validate_provenance(s2.get("evidence", ""), s2.get("pageNumber", 1), paragraphs, pages)
            s1["validationStatus"] = status1
            s2["validationStatus"] = status2

            if status1 in ("SUPPORTED", "PARTIALLY_SUPPORTED") and status2 in ("SUPPORTED", "PARTIALLY_SUPPORTED"):
                inc["validationStatus"] = "SUPPORTED"
                valid_inconsistencies.append(inc)

        analysis_data["potentialInconsistencies"] = valid_inconsistencies

        # 12. Validate Completeness Items
        for ci in analysis_data.get("completenessAnalysis", []):
            if ci.get("source"):
                c_src = ci["source"]
                c_status = self.base_validator.validate_provenance(c_src.get("evidence", ""), c_src.get("pageNumber", 1), paragraphs, pages)
                c_src["validationStatus"] = c_status

        return analysis_data


default_notice_validator = LegalNoticeValidator()
