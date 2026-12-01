import re
from typing import List, Dict, Any
from app.schemas.contract_analysis import ContractImportantProvisionItem, SourceCoordinates

PROVISION_DEFINITIONS = [
    {
        "type": "CONFIDENTIALITY",
        "keywords": [r'\bconfidential(?:ity)?\b', r'\bnon-disclosure\b', r'\bproprietary\s+information\b'],
        "name": "Confidentiality & Non-Disclosure",
    },
    {
        "type": "INTELLECTUAL_PROPERTY_OWNERSHIP",
        "keywords": [r'\bintellectual\s+property\s+ownership\b', r'\bip\s+rights\b', r'\bwork\s+made\s+for\s+hire\b', r'\bvest\s+in\b'],
        "name": "Intellectual Property Ownership",
    },
    {
        "type": "INTELLECTUAL_PROPERTY_LICENSING",
        "keywords": [r'\blicense\s+grant\b', r'\blicensed\s+software\b', r'\bnon-exclusive\s+license\b'],
        "name": "Intellectual Property Licensing",
    },
    {
        "type": "REPRESENTATIONS_AND_WARRANTIES",
        "keywords": [r'\brepresentations?\s+(?:and|&)\s+warranties\b', r'\bwarrants\s+that\b'],
        "name": "Representations & Warranties",
    },
    {
        "type": "INDEMNIFICATION",
        "keywords": [r'\bindemnif(?:y|ication|ies)\b', r'\bhold\s+harmless\b'],
        "name": "Indemnification",
    },
    {
        "type": "LIMITATION_OF_LIABILITY",
        "keywords": [r'\blimitation\s+of\s+liability\b', r'\bconsequential\s+damages\b', r'\bliability\s+cap\b', r'\baggregate\s+liability\b'],
        "name": "Limitation of Liability",
    },
    {
        "type": "TERMINATION",
        "keywords": [r'\btermination\b', r'\bterminate\s+this\s+agreement\b', r'\bevent\s+of\s+default\b'],
        "name": "Termination",
    },
    {
        "type": "TERMINATION_NOTICE",
        "keywords": [r'\bnotice\s+of\s+termination\b', r'\b([0-9]+\s+days?)\s+(?:written\s+)?notice\b', r'\bcure\s+period\b'],
        "name": "Termination Notice & Cure Period",
    },
    {
        "type": "RENEWAL",
        "keywords": [r'\brenewal\b', r'\bauto(?:matic)?-renew(?:al)?\b', r'\bextended\s+upon\b'],
        "name": "Renewal",
    },
    {
        "type": "DISPUTE_RESOLUTION",
        "keywords": [r'\bdispute\s+resolution\b', r'\bamical(?:e|bly)\s+settle\b', r'\bescalation\b'],
        "name": "Dispute Resolution",
    },
    {
        "type": "ARBITRATION",
        "keywords": [r'\barbitrat(?:ion|or)\b', r'\barbitration\s+and\s+conciliation\s+act\b', r'\bseat\s+of\s+arbitration\b'],
        "name": "Arbitration",
    },
    {
        "type": "MEDIATION",
        "keywords": [r'\bmediation\b', r'\bmediator\b'],
        "name": "Mediation",
    },
    {
        "type": "GOVERNING_LAW",
        "keywords": [r'\bgoverning\s+law\b', r'\blaws\s+of\s+India\b', r'\bconstrued\s+in\s+accordance\s+with\b'],
        "name": "Governing Law",
    },
    {
        "type": "JURISDICTION",
        "keywords": [r'\bjurisdiction\b', r'\bcourts\s+(?:at|in)\b', r'\bexclusive\s+jurisdiction\b'],
        "name": "Jurisdiction",
    },
    {
        "type": "FORCE_MAJEURE",
        "keywords": [r'\bforce\s+majeure\b', r'\bact\s+of\s+god\b', r'\bwar,\s+epidemic,\s+strike\b'],
        "name": "Force Majeure",
    },
    {
        "type": "ASSIGNMENT_AND_TRANSFER",
        "keywords": [r'\bassignment\b', r'\bassign\s+(?:or\s+transfer\s+)?this\s+agreement\b'],
        "name": "Assignment & Transfer",
    },
    {
        "type": "AMENDMENTS",
        "keywords": [r'\bamendment\b', r'\bmodif(?:y|ication)\s+in\s+writing\b'],
        "name": "Amendments",
    },
    {
        "type": "WAIVERS",
        "keywords": [r'\bwaiver\b', r'\bfailure\s+to\s+exercise\s+any\s+right\b'],
        "name": "Waivers",
    },
    {
        "type": "NOTICES_AND_COMMUNICATION",
        "keywords": [r'\bnotices\b', r'\bnotices\s+under\s+this\s+agreement\b', r'\bwritten\s+notice\b'],
        "name": "Notices & Communication",
    },
    {
        "type": "NON_COMPETE_OR_EXCLUSIVITY",
        "keywords": [r'\bnon-compete\b', r'\bexclusiv(?:e|ity)\b', r'\brestraint\s+of\s+trade\b', r'\bnon-solicit(?:ation)?\b'],
        "name": "Non-Compete & Exclusivity",
    },
    {
        "type": "DATA_PROTECTION_AND_PRIVACY",
        "keywords": [r'\bdata\s+protection\b', r'\bpersonal\s+data\b', r'\bprivacy\s+policy\b', r'\bdpdpa\b'],
        "name": "Data Protection & Privacy",
    },
    {
        "type": "SUBCONTRACTING",
        "keywords": [r'\bsubcontract(?:ing|or)?\b', r'\bdelegate\s+obligations\b'],
        "name": "Subcontracting",
    },
    {
        "type": "INSURANCE",
        "keywords": [r'\binsurance\b', r'\bcomprehensive\s+general\s+liability\b', r'\bpolicy\b'],
        "name": "Insurance",
    },
    {
        "type": "AUDIT_AND_INSPECTION_RIGHTS",
        "keywords": [r'\baudit\b', r'\binspection\s+rights\b', r'\bbooks\s+and\s+records\b'],
        "name": "Audit & Inspection Rights",
    },
]


def analyze_contract_provisions(paragraphs: List[Dict[str, Any]]) -> List[ContractImportantProvisionItem]:
    """
    Evaluates all 24 required standard provisions across contract paragraphs.
    Distinguishes EXPLICITLY_FOUND, MENTIONED_INDIRECTLY_OR_AMBIGUOUSLY, NOT_LOCATED_IN_UPLOADED_DOCUMENT.
    Note: Absence in uploaded file does not establish that the executed agreement lacks the provision.
    """
    provisions: List[ContractImportantProvisionItem] = []
    counter = 1

    for pdef in PROVISION_DEFINITIONS:
        ptype = pdef["type"]
        pname = pdef["name"]
        keywords = pdef["keywords"]

        found_match = None
        found_source = None
        is_explicit = False

        for p in paragraphs:
            text = p.get("text", "")
            pg = p.get("pageNumber", 1)
            idx = p.get("paragraphIndex", 0)

            for kw in keywords:
                m = re.search(kw, text, re.IGNORECASE)
                if m:
                    found_match = text
                    found_source = SourceCoordinates(
                        pageNumber=pg,
                        paragraphIndex=idx,
                        evidence=m.group(0),
                        validationStatus="SUPPORTED",
                    )
                    # Check if explicit heading or clear provision
                    if re.search(r'^(?:Clause|Section)?\s*[0-9.]*\s*' + kw, text, re.IGNORECASE) or len(text) > 80:
                        is_explicit = True
                    break
            if found_match and is_explicit:
                break

        if found_match:
            status = "EXPLICITLY_FOUND" if is_explicit else "MENTIONED_INDIRECTLY_OR_AMBIGUOUSLY"
            summary = f"{pname} clause identified: {found_match[:150]}..."
            provisions.append(
                ContractImportantProvisionItem(
                    provisionId=f"prov-{counter}",
                    provisionType=ptype,
                    status=status,
                    verbatimQuote=found_match[:300],
                    summaryExplanation=summary,
                    source=found_source,
                    validationStatus="SUPPORTED",
                )
            )
        else:
            provisions.append(
                ContractImportantProvisionItem(
                    provisionId=f"prov-{counter}",
                    provisionType=ptype,
                    status="NOT_LOCATED_IN_UPLOADED_DOCUMENT",
                    summaryExplanation=f"No explicit {pname.lower()} provision was located in the uploaded document text. Note: Absence from the uploaded document does not establish absence from the executed agreement.",
                    source=None,
                    validationStatus="SUPPORTED",
                )
            )
        counter += 1

    return provisions
