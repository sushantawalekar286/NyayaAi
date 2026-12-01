import re
from typing import List, Dict, Any
from app.schemas.contract_analysis import ContractFinancialTermItem, SourceCoordinates

AMOUNT_PATTERNS = [
    re.compile(r'(?:Rs\.?|INR|₹)\s*([0-9]{1,3}(?:,[0-9]{2,3})*(?:\.[0-9]{2})?|\b[0-9]+(?:\.[0-9]{2})?)\s*(?:/-\s*|only)?', re.IGNORECASE),
    re.compile(r'\b([0-9]{1,3}(?:,[0-9]{2,3})*(?:\.[0-9]{2})?)\s*(?:Rupees|Lakhs?|Crores?)\b', re.IGNORECASE),
]

INTEREST_PATTERN = re.compile(r'\b([0-9]{1,2}(?:\.[0-9]{1,2})?)\s*%\s*(?:p\.?a\.?|per\s+annum)?', re.IGNORECASE)


def parse_numeric_amount(amount_str: str) -> float:
    clean = re.sub(r'[^0-9.]', '', amount_str)
    try:
        return float(clean)
    except Exception:
        return 0.0


def format_inr(amount: float) -> str:
    """Formats float as Indian Rupee string e.g. ₹10,00,000"""
    try:
        s = f"{int(amount)}"
        if len(s) <= 3:
            return f"₹{s}"
        last_three = s[-3:]
        remaining = s[:-3]
        groups = []
        while len(remaining) > 2:
            groups.insert(0, remaining[-2:])
            remaining = remaining[:-2]
        if remaining:
            groups.insert(0, remaining)
        groups.append(last_three)
        return f"₹{','.join(groups)}"
    except Exception:
        return f"₹{amount}"


def extract_contract_financial_terms(paragraphs: List[Dict[str, Any]]) -> List[ContractFinancialTermItem]:
    """
    Extracts financial terms, consideration, security deposits, fees, interest rates, and penalties.
    Strictly sets is_established_debt=False in accordance with legal standards.
    """
    terms: List[ContractFinancialTermItem] = []
    term_counter = 1

    for p in paragraphs:
        text = p.get("text", "")
        pg = p.get("pageNumber", 1)
        idx = p.get("paragraphIndex", 0)

        # Detect consideration / rent / fee / deposit
        for amt_pat in AMOUNT_PATTERNS:
            for m in amt_pat.finditer(text):
                raw_amt = m.group(1).strip()
                val = parse_numeric_amount(raw_amt)
                if val <= 0:
                    continue

                category = "FEE_OR_CHARGE"
                lower_text = text.lower()
                if "security deposit" in lower_text or "caution deposit" in lower_text:
                    category = "SECURITY_DEPOSIT"
                elif "rent" in lower_text or "monthly fee" in lower_text:
                    category = "PAYMENT_SCHEDULE"
                elif "advance" in lower_text:
                    category = "ADVANCE_PAYMENT"
                elif "penalty" in lower_text or "liquidated damages" in lower_text:
                    category = "PENALTY"
                elif "contract value" in lower_text or "total consideration" in lower_text:
                    category = "CONTRACT_VALUE"

                # Check interest rate nearby
                int_match = INTEREST_PATTERN.search(text)
                interest_note = f"Interest rate @ {int_match.group(1)}% p.a." if int_match else None

                terms.append(
                    ContractFinancialTermItem(
                        termId=f"fin-{term_counter}",
                        category=category,
                        description=text[:200],
                        monetaryAmount=val,
                        currency="INR",
                        formattedAmount=format_inr(val),
                        lateFeeOrInterest=interest_note,
                        isEstablishedDebt=False,
                        source=SourceCoordinates(
                            pageNumber=pg,
                            paragraphIndex=idx,
                            evidence=m.group(0),
                            validationStatus="SUPPORTED",
                        ),
                        validationStatus="SUPPORTED",
                    )
                )
                term_counter += 1

        # Check standalone interest rate without fixed principal
        if "interest" in text.lower() and not terms:
            int_m = INTEREST_PATTERN.search(text)
            if int_m:
                terms.append(
                    ContractFinancialTermItem(
                        termId=f"fin-{term_counter}",
                        category="INTEREST",
                        description=f"Interest provision: {text[:150]}",
                        currency="INR",
                        lateFeeOrInterest=f"{int_m.group(1)}% p.a.",
                        isEstablishedDebt=False,
                        source=SourceCoordinates(
                            pageNumber=pg,
                            paragraphIndex=idx,
                            evidence=int_m.group(0),
                            validationStatus="SUPPORTED",
                        ),
                        validationStatus="SUPPORTED",
                    )
                )
                term_counter += 1

    return terms
