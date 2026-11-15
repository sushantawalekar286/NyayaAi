import re
from typing import List, Dict, Any
from app.schemas.contract_analysis import ContractReviewFlag, SourceCoordinates


def detect_contract_review_flags(
    paragraphs: List[Dict[str, Any]],
    clauses: List[Any],
    provisions: List[Any],
) -> List[ContractReviewFlag]:
    """
    Detects contractual wording that may benefit from closer human review.
    All outputs are strictly neutral observations, NOT legal conclusions.
    No risk scores, no enforceability determinations, no negotiation advice.
    """
    flags: List[ContractReviewFlag] = []
    counter = 1

    # 1. Check for conflicting dispute resolution (e.g., arbitration seat vs court jurisdiction)
    arbitration_text = ""
    arbitration_source = None
    jurisdiction_text = ""
    jurisdiction_source = None

    for p in paragraphs:
        txt = p.get("text", "")
        pg = p.get("pageNumber", 1)
        idx = p.get("paragraphIndex", 0)

        if re.search(r'\barbitration\s+(?:shall\s+be\s+held\s+at|in|seat)\s+([A-Za-z\s]+)', txt, re.IGNORECASE):
            arbitration_text = txt
            arbitration_source = SourceCoordinates(pageNumber=pg, paragraphIndex=idx, evidence=txt[:100], validationStatus="SUPPORTED")

        if re.search(r'\bcourts\s+(?:at|in)\s+([A-Za-z\s]+)\s+shall\s+have\s+exclusive\s+jurisdiction', txt, re.IGNORECASE):
            jurisdiction_text = txt
            jurisdiction_source = SourceCoordinates(pageNumber=pg, paragraphIndex=idx, evidence=txt[:100], validationStatus="SUPPORTED")

    if arbitration_text and jurisdiction_text:
        arb_city = re.search(r'arbitration\s+(?:shall\s+be\s+held\s+at|in|seat)\s+([A-Za-z]+)', arbitration_text, re.IGNORECASE)
        jur_city = re.search(r'courts\s+(?:at|in)\s+([A-Za-z]+)', jurisdiction_text, re.IGNORECASE)
        if arb_city and jur_city and arb_city.group(1).lower() != jur_city.group(1).lower():
            flags.append(
                ContractReviewFlag(
                    flagId=f"flag-{counter}",
                    category="CONFLICTING_DISPUTE_RESOLUTION",
                    observationText=(
                        f"The uploaded document specifies arbitration seat in {arb_city.group(1)} while also granting exclusive "
                        f"jurisdiction to courts in {jur_city.group(1)}. This wording may benefit from clarification regarding the "
                        "intended relationship between the arbitration clause and judicial supervision."
                    ),
                    severity="OBSERVATION",
                    verbatimExcerpt=f"{arbitration_text[:120]} ... {jurisdiction_text[:120]}",
                    source=arbitration_source,
                    validationStatus="SUPPORTED",
                )
            )
            counter += 1

    # 2. Check for broad or unilateral indemnity wording
    for p in paragraphs:
        txt = p.get("text", "")
        pg = p.get("pageNumber", 1)
        idx = p.get("paragraphIndex", 0)

        if re.search(r'\bshall\s+indemnify\s+(?:and\s+hold\s+harmless\s+)?against\s+any\s+and\s+all\s+(?:losses|claims|damages|liabilities)\b', txt, re.IGNORECASE):
            flags.append(
                ContractReviewFlag(
                    flagId=f"flag-{counter}",
                    category="BROAD_INDEMNITY",
                    observationText=(
                        "The uploaded document contains wording stating indemnity for 'any and all' claims or losses without express "
                        "qualifications for consequential damages or gross negligence. Parties may wish to review the scope of this provision."
                    ),
                    severity="OBSERVATION",
                    verbatimExcerpt=txt[:200],
                    source=SourceCoordinates(pageNumber=pg, paragraphIndex=idx, evidence=txt[:100], validationStatus="SUPPORTED"),
                    validationStatus="SUPPORTED",
                )
            )
            counter += 1
            break

    # 3. Check for unilateral or ambiguous termination provisions (e.g. without notice or immediate)
    for p in paragraphs:
        txt = p.get("text", "")
        pg = p.get("pageNumber", 1)
        idx = p.get("paragraphIndex", 0)

        if re.search(r'\bterminate\s+this\s+agreement\s+immediately\s+without\s+(?:any\s+)?notice\b', txt, re.IGNORECASE):
            flags.append(
                ContractReviewFlag(
                    flagId=f"flag-{counter}",
                    category="UNCLEAR_TERMINATION",
                    observationText=(
                        "The uploaded document contains wording permitting immediate termination without prior notice. Parties may benefit from "
                        "clarifying the exact procedural triggers and any applicable cure period."
                    ),
                    severity="OBSERVATION",
                    verbatimExcerpt=txt[:200],
                    source=SourceCoordinates(pageNumber=pg, paragraphIndex=idx, evidence=txt[:100], validationStatus="SUPPORTED"),
                    validationStatus="SUPPORTED",
                )
            )
            counter += 1
            break

    # 4. Check for unspecified payment trigger
    for p in paragraphs:
        txt = p.get("text", "")
        pg = p.get("pageNumber", 1)
        idx = p.get("paragraphIndex", 0)

        if re.search(r'\bpayment\s+shall\s+be\s+made\s+as\s+mutually\s+agreed\b', txt, re.IGNORECASE):
            flags.append(
                ContractReviewFlag(
                    flagId=f"flag-{counter}",
                    category="UNSPECIFIED_PAYMENT_TRIGGER",
                    observationText=(
                        "The uploaded document refers to payments being made 'as mutually agreed' without specifying a fixed milestone, "
                        "due date, or payment schedule. Clarification of exact payment timelines may be helpful."
                    ),
                    severity="OBSERVATION",
                    verbatimExcerpt=txt[:200],
                    source=SourceCoordinates(pageNumber=pg, paragraphIndex=idx, evidence=txt[:100], validationStatus="SUPPORTED"),
                    validationStatus="SUPPORTED",
                )
            )
            counter += 1
            break

    # 5. Check for missing duration or completion date
    first_few_text = " ".join(p.get("text", "") for p in paragraphs[:10]).lower()
    if "term" not in first_few_text and "duration" not in first_few_text and "effective date" not in first_few_text:
        flags.append(
            ContractReviewFlag(
                flagId=f"flag-{counter}",
                category="MISSING_DATE_OR_DURATION",
                observationText=(
                    "The uploaded document does not appear to contain an explicit duration or term clause in its introductory sections. "
                    "Parties may benefit from verifying the intended commencement and expiry periods."
                ),
                severity="OBSERVATION",
                verbatimExcerpt=None,
                source=None,
                validationStatus="SUPPORTED",
            )
        )
        counter += 1

    return flags
