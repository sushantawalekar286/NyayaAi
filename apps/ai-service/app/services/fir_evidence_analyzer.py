import re
from typing import Dict, Any, List, Optional
from app.services.metadata_validation import clean_text
from app.schemas.fir_analysis import EvidenceMaterialItem, SourceCoordinates


class FIREvidenceAnalyzer:
    """
    Identifies evidence, materials, and exhibits mentioned in an FIR narrative.
    Strictly preserves status (MENTIONED, REPORTEDLY_COLLECTED, SEIZED, ATTACHED, UNAVAILABLE)
    without assessing admissibility or proving evidentiary weight.
    """

    EVIDENCE_PATTERNS = [
        (r"\b(?:CCTV\s+(?:footage|camera|recording)|camera\s+recording)\b", "CCTV"),
        (r"\b(?:photograph|photos?|video|video\s+clip|recording)\b", "PHOTOGRAPH"),
        (r"\b(?:medical\s+report|MLC|injury\s+report|doctor\s+certificate|post-mortem)\b", "MEDICAL_REPORT"),
        (r"\b(?:knife|pistol|gun|weapon|iron\s+rod|lathi|blade)\b", "PHYSICAL_OBJECT"),
        (r"\b(?:motorcycle|car|vehicle|cash|jewell?ery|gold|mobile|phone|laptop|purse)\b", "PHYSICAL_OBJECT"),
        (r"\b(?:call\s+records?|CDR|call\s+detail|WhatsApp\s+chat|SMS|electronic\s+record)\b", "ELECTRONIC_RECORD"),
        (r"\b(?:agreement|receipt|bill|invoice|cheque|documentary\s+proof|papers)\b", "DOCUMENT"),
        (r"\b(?:seizure\s+memo|seized\s+under|panchnama|recovered)\b", "SEIZED_MATERIAL"),
    ]

    STATUS_RULES = [
        (r"\b(?:seized|recovered\s+from|taken\s+into\s+possession)\b", "SEIZED"),
        (r"\b(?:collected|obtained|preserved|secured)\b", "REPORTEDLY_COLLECTED"),
        (r"\b(?:attached|enclosed|produced\s+herewith|handed\s+over)\b", "ATTACHED"),
        (r"\b(?:not\s+available|missing|damaged|destroyed|could\s+not\s+be\s+found)\b", "UNAVAILABLE"),
    ]

    def extract_evidence_and_materials(
        self,
        paragraphs: List[Dict[str, Any]],
    ) -> List[EvidenceMaterialItem]:
        items: List[EvidenceMaterialItem] = []
        seen_items = set()

        for idx, p in enumerate(paragraphs):
            text = p.get("text", "")
            page_num = p.get("pageNumber", 1)
            p_idx = p.get("paragraphIndex", idx)

            for pat, ev_type in self.EVIDENCE_PATTERNS:
                for match in re.finditer(pat, text, re.IGNORECASE):
                    matched_term = clean_text(match.group(0))
                    key = (ev_type, matched_term.lower())
                    if key in seen_items:
                        continue
                    seen_items.add(key)

                    # Determine status
                    status = "MENTIONED"
                    for stat_pat, stat_val in self.STATUS_RULES:
                        if re.search(stat_pat, text, re.IGNORECASE):
                            status = stat_val
                            break

                    # Check for associated authority or person
                    assoc_auth = None
                    m_auth = re.search(r"\b(?:by|with|to)\s+(?:the\s+)?(police|I\.?O\.?|investigating\s+officer|complainant|hospital)\b", text, re.IGNORECASE)
                    if m_auth:
                        assoc_auth = clean_text(m_auth.group(0))

                    items.append(
                        EvidenceMaterialItem(
                            evidenceType=ev_type,
                            description=f"{matched_term.capitalize()} mentioned in paragraph text.",
                            status=status,
                            associatedPersonOrAuthority=assoc_auth,
                            source=SourceCoordinates(
                                pageNumber=page_num,
                                paragraphIndex=p_idx,
                                evidence=matched_term,
                                validationStatus="SUPPORTED",
                            ),
                            validationStatus="SUPPORTED",
                        )
                    )

        return items


default_fir_evidence_analyzer = FIREvidenceAnalyzer()
