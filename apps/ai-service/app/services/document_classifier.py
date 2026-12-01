import re
from typing import List, Dict, Any, Optional, Tuple
from app.schemas.document_intelligence import ClassificationResult

# Categories according to Part 4.1 of NyayaAI Architecture
DOCUMENT_TAXONOMY = {
    # A. Criminal Law Documents
    "FIR": {"category": "CRIMINAL", "subcategory": "POLICE_RECORD"},
    "POLICE_COMPLAINT": {"category": "CRIMINAL", "subcategory": "POLICE_RECORD"},
    "CHARGE_SHEET": {"category": "CRIMINAL", "subcategory": "INVESTIGATION_RECORD"},
    "ARREST_MEMO": {"category": "CRIMINAL", "subcategory": "PROCEDURAL_RECORD"},
    "BAIL_APPLICATION": {"category": "CRIMINAL", "subcategory": "COURT_PLEADING"},
    "BAIL_ORDER": {"category": "CRIMINAL", "subcategory": "JUDICIAL_ORDER"},
    "CRIMINAL_PETITION": {"category": "CRIMINAL", "subcategory": "COURT_PLEADING"},
    "CRIMINAL_JUDGMENT": {"category": "CRIMINAL", "subcategory": "JUDICIAL_DISPOSITION"},
    "CRIMINAL_ORDER": {"category": "CRIMINAL", "subcategory": "JUDICIAL_ORDER"},
    "INVESTIGATION_REPORT": {"category": "CRIMINAL", "subcategory": "INVESTIGATION_RECORD"},

    # B. Civil Law Documents
    "CIVIL_SUIT": {"category": "CIVIL", "subcategory": "COURT_PLEADING"},
    "WRITTEN_STATEMENT": {"category": "CIVIL", "subcategory": "COURT_PLEADING"},
    "CIVIL_APPLICATION": {"category": "CIVIL", "subcategory": "COURT_PLEADING"},
    "AFFIDAVIT": {"category": "CIVIL", "subcategory": "SWORN_STATEMENT"},
    "CIVIL_JUDGMENT": {"category": "CIVIL", "subcategory": "JUDICIAL_DISPOSITION"},
    "CIVIL_ORDER": {"category": "CIVIL", "subcategory": "JUDICIAL_ORDER"},
    "INJUNCTION_APPLICATION": {"category": "CIVIL", "subcategory": "INTERLOCUTORY_PLEADING"},
    "EXECUTION_PETITION": {"category": "CIVIL", "subcategory": "ENFORCEMENT_PLEADING"},

    # C. Legal Notices & Correspondence
    "LEGAL_NOTICE": {"category": "LEGAL_NOTICE", "subcategory": "PRE_LITIGATION_DEMAND"},
    "NOTICE_REPLY": {"category": "LEGAL_NOTICE", "subcategory": "REPLY_CORRESPONDENCE"},
    "DEMAND_NOTICE": {"category": "LEGAL_NOTICE", "subcategory": "STATUTORY_DEMAND"},
    "ADVOCATE_CORRESPONDENCE": {"category": "LEGAL_NOTICE", "subcategory": "LEGAL_CORRESPONDENCE"},
    "GOVERNMENT_NOTICE": {"category": "LEGAL_NOTICE", "subcategory": "ADMINISTRATIVE_NOTICE"},

    # D. Agreements & Contracts
    "EMPLOYMENT_AGREEMENT": {"category": "CONTRACT", "subcategory": "LABOUR_CONTRACT"},
    "RENTAL_AGREEMENT": {"category": "CONTRACT", "subcategory": "TENANCY_CONTRACT"},
    "LEASE_AGREEMENT": {"category": "CONTRACT", "subcategory": "PROPERTY_LEASE"},
    "SALE_AGREEMENT": {"category": "CONTRACT", "subcategory": "CONVEYANCE_CONTRACT"},
    "PARTNERSHIP_AGREEMENT": {"category": "CONTRACT", "subcategory": "COMMERCIAL_DEED"},
    "SERVICE_AGREEMENT": {"category": "CONTRACT", "subcategory": "COMMERCIAL_CONTRACT"},
    "NON_DISCLOSURE_AGREEMENT": {"category": "CONTRACT", "subcategory": "CONFIDENTIALITY_DEED"},
    "GENERAL_CONTRACT": {"category": "CONTRACT", "subcategory": "COMMERCIAL_CONTRACT"},

    # E. Legal Authorities & Legislation
    "ACT_STATUTE": {"category": "LEGISLATION", "subcategory": "PRIMARY_LEGISLATION"},
    "RULES_REGULATIONS": {"category": "LEGISLATION", "subcategory": "SUBORDINATE_LEGISLATION"},
    "GOVERNMENT_NOTIFICATION": {"category": "LEGISLATION", "subcategory": "EXECUTIVE_NOTIFICATION"},
    "GAZETTE_NOTIFICATION": {"category": "LEGISLATION", "subcategory": "OFFICIAL_GAZETTE"},
    "CONSTITUTIONAL_DOCUMENT": {"category": "LEGISLATION", "subcategory": "CONSTITUTIONAL_PROVISION"},

    # F. Other
    "IDENTITY_DOCUMENT": {"category": "OTHER", "subcategory": "IDENTIFICATION"},
    "PROPERTY_DOCUMENT": {"category": "OTHER", "subcategory": "LAND_RECORD"},
    "COURT_FILING": {"category": "OTHER", "subcategory": "COURT_DOCUMENT"},
    "OTHER_LEGAL_DOCUMENT": {"category": "OTHER", "subcategory": "GENERAL_LEGAL"},
    "UNKNOWN": {"category": "UNKNOWN", "subcategory": "UNIDENTIFIED"},
}


class DocumentClassifier:
    """
    Modular, deterministic legal document classification engine for Indian legal corpus.
    Evaluates title patterns, structural markers, heading structures, and terminology.
    Calculates transparent confidence scores and emits verifiable indicator reasoning.
    """

    def __init__(self):
        # Configuration thresholds
        self.high_confidence_threshold = 0.85
        self.medium_confidence_threshold = 0.60

    def classify_document(
        self,
        paragraphs: List[Dict[str, Any]],
        file_name: str = "",
        pages: Optional[List[Dict[str, Any]]] = None,
        tables: Optional[List[Dict[str, Any]]] = None,
    ) -> ClassificationResult:
        """
        Main entrypoint. Accepts Step 4 paragraphs and extracts classification indicators.
        Returns structured result with documentType, confidence, and reasoning.
        """
        if not paragraphs or len(paragraphs) == 0:
            return ClassificationResult(
                documentType="UNKNOWN",
                documentCategory="UNKNOWN",
                subcategory="UNIDENTIFIED",
                confidence=0.0,
                classificationMethod="RULE_BASED",
                alternativeTypes=[],
                reasoning=["Document contains no readable extracted text"],
                status="UNKNOWN",
            )

        # Combine first 15 paragraphs for header/title analysis, and full text for structural scan
        header_paras = paragraphs[:15]
        header_text = " \n ".join([p.get("text", "") for p in header_paras]).lower()
        full_text = " \n ".join([p.get("text", "") for p in paragraphs]).lower()
        f_name_lower = (file_name or "").lower()

        scores: Dict[str, float] = {doc_type: 0.0 for doc_type in DOCUMENT_TAXONOMY}
        reasoning_map: Dict[str, List[str]] = {doc_type: [] for doc_type in DOCUMENT_TAXONOMY}

        # =========================================================================
        # 1. CRIMINAL DOCUMENTS EVALUATION
        # =========================================================================

        # 1.1 First Information Report (FIR)
        fir_score = 0.0
        fir_reasons = []
        if re.search(r"\bfirst\s+information\s+report\b|\b(f\.?i\.?r\.?)\s*(?:no\.?|number)\b", header_text):
            fir_score += 0.50
            fir_reasons.append("Document header contains First Information Report / FIR Number declaration")
        if re.search(r"\bpolice\s+station\b|\bp\.?s\.?\b", header_text):
            fir_score += 0.20
            fir_reasons.append("Contains Police Station identification field")
        if re.search(r"\bcomplainant\b|\binformant\b", full_text):
            fir_score += 0.15
            fir_reasons.append("Contains Complainant / Informant section")
        if re.search(r"\bdetails\s+of\s+known\s*/\s*suspected\s*/\s*unknown\s+accused\b|\baccused\b", full_text):
            fir_score += 0.15
            fir_reasons.append("Contains Accused information block")
        if "fir" in f_name_lower:
            fir_score += 0.10
            fir_reasons.append("Filename references FIR")
        scores["FIR"] = fir_score
        reasoning_map["FIR"] = fir_reasons

        # 1.2 Police Complaint (distinct from registered FIR)
        comp_score = 0.0
        comp_reasons = []
        if re.search(r"\bpolice\s+complaint\b|\bcomplaint\s+to\s+(?:the\s+)?(?:station\s+house\s+officer|sho|police)\b", header_text):
            comp_score += 0.55
            comp_reasons.append("Contains direct Police Complaint salutation or heading")
        if re.search(r"\bto\s*,\s*(?:the\s+)?(?:sho|station\s+house\s+officer|inspector)\b", header_text):
            comp_score += 0.25
            comp_reasons.append("Addressed to Station House Officer / Police Inspector")
        if re.search(r"\bsir\b|\brespected\s+sir\b", header_text) and "complainant" in full_text:
            comp_score += 0.15
            comp_reasons.append("Follows petition/complaint epistolary structure")
        scores["POLICE_COMPLAINT"] = comp_score
        reasoning_map["POLICE_COMPLAINT"] = comp_reasons

        # 1.3 Charge Sheet / Final Report
        cs_score = 0.0
        cs_reasons = []
        if re.search(r"\bcharge\s*sheet\b|\bfinal\s+report\s+under\s+section\s+(?:173|193)\b", header_text):
            cs_score += 0.60
            cs_reasons.append("Heading states Charge Sheet / Final Report under Section 173 CrPC / 193 BNSS")
        if re.search(r"\bchargesheet\s+no\b|\bcharges\s+framed\b|\bprosecution\s+witnesses\b", full_text):
            cs_score += 0.30
            cs_reasons.append("Contains prosecution witness list or chargesheet serial identifier")
        scores["CHARGE_SHEET"] = cs_score
        reasoning_map["CHARGE_SHEET"] = cs_reasons

        # 1.4 Bail Application
        bail_app_score = 0.0
        bail_app_reasons = []
        if re.search(r"\bapplication\s+(?:for\s+)?(?:grant\s+of\s+)?(?:regular\s+|anticipatory\s+|interim\s+)?bail\b", header_text):
            bail_app_score += 0.55
            bail_app_reasons.append("Heading explicitly states Application for Bail")
        if re.search(r"\bunder\s+section\s+(?:437|438|439)\s+(?:of\s+cr\.?p\.?c\.?|crpc)|\bunder\s+section\s+(?:480|482|483)\s+(?:of\s+bnss|bnss)", header_text):
            bail_app_score += 0.30
            bail_app_reasons.append("Invokes statutory bail jurisdiction under CrPC (437/438/439) or BNSS (480/482/483)")
        if re.search(r"\bprayer\b|\bmay\s+graciously\s+be\s+pleased\s+to\s+enlarge\s+the\s+applicant\s+on\s+bail\b", full_text):
            bail_app_score += 0.15
            bail_app_reasons.append("Contains formal bail prayer clause")
        scores["BAIL_APPLICATION"] = bail_app_score
        reasoning_map["BAIL_APPLICATION"] = bail_app_reasons

        # 1.5 Bail Order
        bail_ord_score = 0.0
        bail_ord_reasons = []
        if re.search(r"\bbail\s+order\b|\border\s+on\s+bail\s+application\b", header_text):
            bail_ord_score += 0.50
            bail_ord_reasons.append("Header designates Bail Order")
        if re.search(r"\baccused\s+is\s+(?:hereby\s+)?(?:admitted|enlarged)\s+(?:to|on)\s+bail\b|\bbail\s+application\s+is\s+(?:allowed|rejected|dismissed)\b", full_text):
            bail_ord_score += 0.45
            bail_ord_reasons.append("Contains operative judicial direction disposing bail application")
        scores["BAIL_ORDER"] = bail_ord_score
        reasoning_map["BAIL_ORDER"] = bail_ord_reasons

        # =========================================================================
        # 2. CIVIL & PLEADING DOCUMENTS EVALUATION
        # =========================================================================

        # 2.1 Civil Suit / Plaint
        suit_score = 0.0
        suit_reasons = []
        if re.search(r"\bplaint\s+under\s+order\s+vii\b|\bsuit\s+(?:for\s+)?(?:declaration|recovery|injunction|partition|damages)\b", header_text):
            suit_score += 0.55
            suit_reasons.append("Title specifies Plaint under Order VII CPC or specific Civil Suit")
        if re.search(r"\bplaintiff\b", header_text) and re.search(r"\bdefendant\b", header_text):
            suit_score += 0.25
            suit_reasons.append("Features Plaintiff vs Defendant adversarial framing")
        if re.search(r"\bcause\s+of\s+action\b", full_text) and re.search(r"\bvaluation\s+and\s+court\s+fee\b|\bcourt\s+fee\b", full_text):
            suit_score += 0.20
            suit_reasons.append("Contains Cause of Action and Court Fee Valuation paragraphs")
        scores["CIVIL_SUIT"] = suit_score
        reasoning_map["CIVIL_SUIT"] = suit_reasons

        # 2.2 Written Statement
        ws_score = 0.0
        ws_reasons = []
        if re.search(r"\bwritten\s+statement\s+(?:on\s+behalf\s+of\s+defendant|under\s+order\s+viii)\b|\bwritten\s+statement\b", header_text):
            ws_score += 0.60
            ws_reasons.append("Heading states Written Statement under Order VIII CPC")
        if re.search(r"\bpreliminary\s+objections\b", full_text) and re.search(r"\bparawise\s+reply\b|\breply\s+on\s+merits\b", full_text):
            ws_score += 0.35
            ws_reasons.append("Structured into Preliminary Objections and Parawise Reply")
        scores["WRITTEN_STATEMENT"] = ws_score
        reasoning_map["WRITTEN_STATEMENT"] = ws_reasons

        # 2.3 Affidavit
        aff_score = 0.0
        aff_reasons = []
        if re.search(r"\baffidavit\b", header_text):
            aff_score += 0.50
            aff_reasons.append("Header declares Affidavit")
        if re.search(r"\bi\s*,\s*[^,]+,\s*(?:aged|s/o|d/o|w/o|resident\s+of)\b", full_text):
            aff_score += 0.25
            aff_reasons.append("Contains formal deponent identity solemn affirmation opening")
        if re.search(r"\bdeponent\b", full_text) and re.search(r"\bverification\b|\bverified\s+at\b|\bsolemnly\s+affirmed\b", full_text):
            aff_score += 0.25
            aff_reasons.append("Contains formal deponent verification / attestation clause")
        scores["AFFIDAVIT"] = aff_score
        reasoning_map["AFFIDAVIT"] = aff_reasons

        # =========================================================================
        # 3. LEGAL NOTICES & CORRESPONDENCE
        # =========================================================================

        # 3.1 Reply to Legal Notice (checked first to penalize generic notice)
        reply_score = 0.0
        reply_reasons = []
        if re.search(r"\breply\s+to\s+(?:the\s+)?legal\s+notice\b|\breply\s+on\s+behalf\s+of\b", header_text):
            reply_score += 0.65
            reply_reasons.append("Heading specifies Reply to Legal Notice")
        if re.search(r"\breference\s+(?:to\s+)?your\s+notice\s+dated\b|\breplying\s+to\s+your\s+notice\b", full_text):
            reply_score += 0.30
            reply_reasons.append("Explicitly cross-references an earlier received notice date")
        scores["NOTICE_REPLY"] = reply_score
        reasoning_map["NOTICE_REPLY"] = reply_reasons

        # 3.2 Legal Notice
        notice_score = 0.0
        notice_reasons = []
        if re.search(r"\blegal\s+notice\b|\bnotice\s+under\s+section\s+138\b|\bstatutory\s+notice\b", header_text):
            notice_score += 0.50
            notice_reasons.append("Heading designates Legal Notice / Statutory Notice under Section 138")
        if re.search(r"\bunder\s+instructions\s+from\s+my\s+client\b|\bon\s+behalf\s+of\s+my\s+client\b", full_text):
            notice_score += 0.25
            notice_reasons.append("Issued under advocate instructions on client's behalf")
        if re.search(r"\bcall\s+upon\s+you\s+to\b|\bpay\s+(?:the\s+said\s+amount|within\s+\d+\s+days)\b|\bfailing\s+which\b", full_text):
            notice_score += 0.20
            notice_reasons.append("Contains formal call-upon demand and litigation warning")
        if "notice" in f_name_lower and reply_score == 0:
            notice_score += 0.10
            notice_reasons.append("Filename designates Notice")
        # Penalize if it is clearly a reply
        if reply_score >= 0.50:
            notice_score = max(0.0, notice_score - 0.40)
        scores["LEGAL_NOTICE"] = notice_score
        reasoning_map["LEGAL_NOTICE"] = notice_reasons

        # =========================================================================
        # 4. AGREEMENTS & CONTRACTS
        # =========================================================================

        # 4.1 Non-Disclosure Agreement (NDA)
        nda_score = 0.0
        nda_reasons = []
        if re.search(r"\bnon[\s-]disclosure\s+agreement\b|\b(n\.?d\.?a\.?)\b|\bconfidentiality\s+agreement\b", header_text):
            nda_score += 0.60
            nda_reasons.append("Title designates Non-Disclosure Agreement / Confidentiality Agreement")
        if re.search(r"\bdisclosing\s+party\b", full_text) and re.search(r"\breceiving\s+party\b", full_text):
            nda_score += 0.35
            nda_reasons.append("Features Disclosing Party and Receiving Party definitions")
        scores["NON_DISCLOSURE_AGREEMENT"] = nda_score
        reasoning_map["NON_DISCLOSURE_AGREEMENT"] = nda_reasons

        # 4.2 Rental / Lease Agreement
        rent_score = 0.0
        rent_reasons = []
        if re.search(r"\brental\s+agreement\b|\btenancy\s+agreement\b|\blease\s+agreement\b|\blease\s+deed\b", header_text):
            rent_score += 0.55
            rent_reasons.append("Title specifies Rental / Tenancy / Lease Agreement")
        if (re.search(r"\blessor\b|\blandlord\b", full_text) and re.search(r"\blessee\b|\btenant\b", full_text)):
            rent_score += 0.30
            rent_reasons.append("Defines Landlord/Lessor and Tenant/Lessee covenants")
        if re.search(r"\bmonthly\s+rent\b|\bsecurity\s+deposit\b|\bpremises\b", full_text):
            rent_score += 0.15
            rent_reasons.append("Contains standard tenancy clauses (monthly rent, security deposit, premises)")
        # Distinguish short-term residential vs commercial lease
        if "lease" in header_text and rent_score >= 0.50:
            scores["LEASE_AGREEMENT"] = rent_score
            reasoning_map["LEASE_AGREEMENT"] = rent_reasons
        else:
            scores["RENTAL_AGREEMENT"] = rent_score
            reasoning_map["RENTAL_AGREEMENT"] = rent_reasons

        # 4.3 Employment Agreement
        emp_score = 0.0
        emp_reasons = []
        if re.search(r"\bemployment\s+agreement\b|\bappointment\s+letter\b|\bemployment\s+contract\b", header_text):
            emp_score += 0.55
            emp_reasons.append("Heading specifies Employment Agreement / Appointment Letter")
        if re.search(r"\bemployer\b", full_text) and re.search(r"\bemployee\b", full_text):
            emp_score += 0.25
            emp_reasons.append("Defines Employer and Employee party relationships")
        if re.search(r"\bsalary\b|\bcompensation\b|\bcost\s+to\s+company\b|\bprobation\b", full_text):
            emp_score += 0.20
            emp_reasons.append("Contains compensation, CTC, or probation provisions")
        scores["EMPLOYMENT_AGREEMENT"] = emp_score
        reasoning_map["EMPLOYMENT_AGREEMENT"] = emp_reasons

        # 4.4 General Contract / Agreement
        contract_score = 0.0
        contract_reasons = []
        if re.search(r"\bthis\s+agreement\s+is\s+made\b|\bthis\s+agreement\s+entered\s+into\b|\bmemorandum\s+of\s+understanding\b|\bmou\b", header_text):
            contract_score += 0.45
            contract_reasons.append("Opens with formal contractual preamble (This Agreement is made on...)")
        if re.search(r"\bwhereas\b", full_text) and re.search(r"\bnow\s*,?\s*therefore\b|\bnow\s+this\s+agreement\s+witnesseth\b", full_text):
            contract_score += 0.30
            contract_reasons.append("Contains standard Recitals (Whereas) and Operative Covenants")
        if re.search(r"\bgoverning\s+law\b|\bjurisdiction\b|\bdispute\s+resolution\b|\barbitration\b", full_text):
            contract_score += 0.20
            contract_reasons.append("Contains boilerplate governing law and dispute resolution clauses")
        scores["GENERAL_CONTRACT"] = contract_score
        reasoning_map["GENERAL_CONTRACT"] = contract_reasons

        # =========================================================================
        # 5. JUDICIAL DISPOSITIONS (JUDGMENTS & ORDERS)
        # =========================================================================
        jdg_score = 0.0
        jdg_reasons = []
        is_sc_india = bool(re.search(r"\bin\s+the\s+supreme\s+court\s+of\s+india\b", header_text))
        is_hc = bool(re.search(r"\bin\s+the\s+high\s+court\s+of\b", header_text))

        if is_sc_india:
            jdg_score += 0.40
            jdg_reasons.append("Originates from the Supreme Court of India")
        elif is_hc:
            jdg_score += 0.35
            jdg_reasons.append("Originates from a State High Court")
        elif re.search(r"\bin\s+the\s+court\s+of\b", header_text):
            jdg_score += 0.25
            jdg_reasons.append("Features formal In the Court of judicial header")

        if re.search(r"\bjudgment\b", header_text):
            jdg_score += 0.40
            jdg_reasons.append("Document designated as Judgment")
        elif re.search(r"\border\b", header_text):
            jdg_score += 0.30
            jdg_reasons.append("Document designated as Court Order")

        if re.search(r"\bhon['’]ble\s+mr\.?\s+justice\b|\bcoram\b", header_text):
            jdg_score += 0.20
            jdg_reasons.append("Specifies judicial Bench / Coram member names")

        if re.search(r"\boperative\s+order\b|\bappeal\s+is\s+(?:allowed|dismissed)\b|\bsuit\s+is\s+decreed\b", full_text):
            jdg_score += 0.15
            jdg_reasons.append("Contains final operative adjudication terms")

        if jdg_score >= 0.50:
            is_criminal = bool(re.search(r"\bcrl\.?\s*a\.?\b|\bcriminal\s+appeal\b|\bstate\s+of\b|\bprosecution\b", full_text))
            if is_criminal:
                scores["CRIMINAL_JUDGMENT"] = jdg_score
                reasoning_map["CRIMINAL_JUDGMENT"] = jdg_reasons
            else:
                scores["CIVIL_JUDGMENT"] = jdg_score
                reasoning_map["CIVIL_JUDGMENT"] = jdg_reasons

        # =========================================================================
        # 6. LEGISLATION & STATUTORY AUTHORITIES
        # =========================================================================
        stat_score = 0.0
        stat_reasons = []
        if re.search(r"\ban\s+act\s+to\b|\bact\s+no\.?\s+\d+\s+of\s+\d{4}\b", header_text):
            stat_score += 0.60
            stat_reasons.append("Contains official legislative enactment formula (An Act to... / Act No. of Year)")
        if re.search(r"\bbe\s+it\s+enacted\s+by\s+parliament\b", header_text):
            stat_score += 0.35
            stat_reasons.append("Features Parliamentary enacting formula")
        if stat_score >= 0.50:
            scores["ACT_STATUTE"] = stat_score
            reasoning_map["ACT_STATUTE"] = stat_reasons

        # =========================================================================
        # 7. RANKING & CONFIDENCE RESOLUTION
        # =========================================================================
        sorted_candidates = sorted(scores.items(), key=lambda x: x[1], reverse=True)
        top_type, top_score = sorted_candidates[0]
        top_score = min(0.98, top_score)

        # Build alternatives list for runner-ups
        alternatives = []
        for alt_type, alt_score in sorted_candidates[1:4]:
            if alt_score >= 0.40:
                alt_cat = DOCUMENT_TAXONOMY.get(alt_type, {}).get("category", "OTHER")
                alternatives.append({
                    "documentType": alt_type,
                    "documentCategory": alt_cat,
                    "confidence": round(min(0.95, alt_score), 2),
                })

        # Threshold evaluation
        if top_score >= self.high_confidence_threshold:
            status = "CLASSIFIED"
            final_type = top_type
        elif top_score >= self.medium_confidence_threshold:
            status = "CLASSIFIED"
            final_type = top_type
        elif top_score >= 0.40:
            status = "NEEDS_REVIEW"
            final_type = top_type
        else:
            status = "UNKNOWN"
            final_type = "UNKNOWN"
            top_score = round(top_score, 2)
            reasoning_map[final_type] = ["Insufficient characteristic legal indicators found to classify document"]

        taxonomy_info = DOCUMENT_TAXONOMY.get(final_type, {"category": "UNKNOWN", "subcategory": "UNIDENTIFIED"})

        return ClassificationResult(
            documentType=final_type,
            documentCategory=taxonomy_info["category"],
            subcategory=taxonomy_info["subcategory"],
            confidence=round(top_score, 2),
            classificationMethod="RULE_BASED",
            alternativeTypes=alternatives,
            reasoning=reasoning_map.get(final_type, []),
            status=status,
        )


default_document_classifier = DocumentClassifier()
