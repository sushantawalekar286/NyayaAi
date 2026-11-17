import re
import logging
from typing import List, Dict, Any, Optional
from datetime import datetime

from app.schemas.case_intelligence import StatutoryProvisionRef, StatutoryVersion
from app.services.legal_reference_extractor import default_legal_reference_extractor, ACT_METADATA

logger = logging.getLogger("nyaya.case_statutory_mapper")

# Canonical Transition Date for Indian Criminal Law Overhaul
CRIMINAL_LAW_TRANSITION_DATE = datetime(2024, 7, 1)

# Verified Cross-Walk Tables
IPC_TO_BNS_MAP = {
    "34": {"bns_section": "3(5)", "title": "Acts done by several persons in furtherance of common intention"},
    "120B": {"bns_section": "61", "title": "Criminal conspiracy"},
    "147": {"bns_section": "189(2)", "title": "Punishment for rioting"},
    "148": {"bns_section": "191(2)", "title": "Rioting, armed with deadly weapon"},
    "149": {"bns_section": "190", "title": "Every member of unlawful assembly guilty of offense"},
    "302": {"bns_section": "103(1)", "title": "Punishment for murder"},
    "304": {"bns_section": "105", "title": "Punishment for culpable homicide not amounting to murder"},
    "304B": {"bns_section": "80", "title": "Dowry death"},
    "307": {"bns_section": "109", "title": "Attempt to murder"},
    "323": {"bns_section": "115(2)", "title": "Punishment for voluntarily causing hurt"},
    "324": {"bns_section": "118(1)", "title": "Voluntarily causing hurt by dangerous weapons"},
    "325": {"bns_section": "116", "title": "Punishment for voluntarily causing grievous hurt"},
    "376": {"bns_section": "64", "title": "Punishment for rape"},
    "379": {"bns_section": "303(2)", "title": "Punishment for theft"},
    "380": {"bns_section": "305", "title": "Theft in dwelling house"},
    "406": {"bns_section": "316", "title": "Punishment for criminal breach of trust"},
    "409": {"bns_section": "316(5)", "title": "Criminal breach of trust by public servant, or by banker, merchant or agent"},
    "419": {"bns_section": "319", "title": "Punishment for cheating by personation"},
    "420": {"bns_section": "318(4)", "title": "Cheating and dishonestly inducing delivery of property"},
    "467": {"bns_section": "338", "title": "Forgery of valuable security, will, etc."},
    "468": {"bns_section": "336(3)", "title": "Forgery for purpose of cheating"},
    "471": {"bns_section": "340", "title": "Using as genuine a forged document or electronic record"},
    "498A": {"bns_section": "85", "title": "Husband or relative of husband of a woman subjecting her to cruelty"},
    "504": {"bns_section": "352", "title": "Intentional insult with intent to provoke breach of the peace"},
    "506": {"bns_section": "351", "title": "Punishment for criminal intimidation"},
}

BNS_TO_IPC_MAP = {v["bns_section"]: {"ipc_section": k, "title": v["title"]} for k, v in IPC_TO_BNS_MAP.items()}

CRPC_TO_BNSS_MAP = {
    "41A": {"bnss_section": "35", "title": "Notice of appearance before police officer"},
    "154": {"bnss_section": "173", "title": "Information in cognizable cases (First Information Report)"},
    "161": {"bnss_section": "180", "title": "Examination of witnesses by police"},
    "164": {"bnss_section": "183", "title": "Recording of confessions and statements"},
    "167": {"bnss_section": "187", "title": "Procedure when investigation cannot be completed in twenty-four hours"},
    "173": {"bnss_section": "193", "title": "Report of police officer on completion of investigation"},
    "200": {"bnss_section": "223", "title": "Examination of complainant"},
    "437": {"bnss_section": "480", "title": "When bail may be taken in case of non-bailable offense"},
    "438": {"bnss_section": "482", "title": "Direction for grant of bail to person apprehending arrest (Anticipatory Bail)"},
    "439": {"bnss_section": "483", "title": "Special powers of High Court or Court of Session regarding bail"},
    "482": {"bnss_section": "528", "title": "Saving of inherent powers of High Court"},
}

BNSS_TO_CRPC_MAP = {v["bnss_section"]: {"crpc_section": k, "title": v["title"]} for k, v in CRPC_TO_BNSS_MAP.items()}

IEA_TO_BSA_MAP = {
    "24": {"bsa_section": "21", "title": "Confession caused by inducement, threat or promise"},
    "27": {"bsa_section": "23", "title": "How much of information received from accused may be proved (Recovery)"},
    "45": {"bsa_section": "39", "title": "Opinions of experts"},
    "65B": {"bsa_section": "63", "title": "Admissibility of electronic records and mandatory certificate"},
    "114A": {"bsa_section": "119", "title": "Presumption as to absence of consent in certain prosecutions for rape"},
}

BSA_TO_IEA_MAP = {v["bsa_section"]: {"iea_section": k, "title": v["title"]} for k, v in IEA_TO_BSA_MAP.items()}


class CaseStatutoryMapper:
    """
    Statutory mapping engine for Case Intelligence.
    Ensures strict temporal integrity between colonial codes (IPC, CrPC, IEA)
    and new statutory codes (BNS, BNSS, BSA) based on the incident/offense date.
    """

    def parse_incident_date(self, date_str: Optional[str]) -> Optional[datetime]:
        if not date_str:
            return None
        formats = ["%Y-%m-%d", "%d/%m/%Y", "%d-%m-%Y", "%Y/%m/%d", "%d.%m.%Y"]
        clean_str = date_str.strip().split("T")[0]
        for fmt in formats:
            try:
                return datetime.strptime(clean_str, fmt)
            except ValueError:
                continue
        return None

    def map_statutory_provision(
        self,
        statute_name: str,
        section_number: str,
        incident_date_str: Optional[str] = None,
        context: Optional[str] = None,
    ) -> StatutoryProvisionRef:
        """
        Maps a statutory provision, tracking temporal validity and transitional cross-references.
        """
        statute_upper = statute_name.upper()
        clean_sec = section_number.replace("Section", "").replace("Sec.", "").replace("S.", "").strip()

        incident_dt = self.parse_incident_date(incident_date_str)
        is_post_transition = incident_dt is not None and incident_dt >= CRIMINAL_LAW_TRANSITION_DATE
        is_pre_transition = incident_dt is not None and incident_dt < CRIMINAL_LAW_TRANSITION_DATE

        # 1. IPC Resolution
        if "PENAL" in statute_upper or statute_upper == "IPC":
            mapping = IPC_TO_BNS_MAP.get(clean_sec)
            if is_post_transition and mapping:
                return StatutoryProvisionRef(
                    statute="Bharatiya Nyaya Sanhita, 2023",
                    section=f"Section {mapping['bns_section']}",
                    title=mapping["title"],
                    statutoryVersion=StatutoryVersion.MODERN_CODE,
                    crossReference=f"Corresponding historical provision: Section {clean_sec} IPC",
                    applicabilityRationale="Incident occurred on or after July 1, 2024; governed primarily by BNS 2023.",
                    verificationStatus="VERIFIED",
                )
            return StatutoryProvisionRef(
                statute="Indian Penal Code, 1860",
                section=f"Section {clean_sec}",
                title=mapping["title"] if mapping else None,
                statutoryVersion=StatutoryVersion.COLONIAL_CODE,
                crossReference=f"Corresponding Section {mapping['bns_section']} Bharatiya Nyaya Sanhita, 2023 (BNS)" if mapping else "Cross-reference pending verification",
                applicabilityRationale=(
                    "Incident occurred prior to 01.07.2024; IPC 1860 applies substantive penal provisions."
                    if is_pre_transition
                    else "Subject to verification of date of offense."
                ),
                verificationStatus="VERIFIED" if mapping else "PENDING_VERIFICATION",
            )

        # 2. BNS Resolution
        if "BHARATIYA NYAYA" in statute_upper or statute_upper == "BNS":
            mapping = BNS_TO_IPC_MAP.get(clean_sec)
            return StatutoryProvisionRef(
                statute="Bharatiya Nyaya Sanhita, 2023",
                section=f"Section {clean_sec}",
                title=mapping["title"] if mapping else None,
                statutoryVersion=StatutoryVersion.MODERN_CODE,
                crossReference=f"Corresponding Section {mapping['ipc_section']} Indian Penal Code, 1860 (IPC)" if mapping else None,
                applicabilityRationale=(
                    "Incident occurred on or after 01.07.2024; governed by Bharatiya Nyaya Sanhita, 2023."
                    if is_post_transition
                    else "Modern penal code effective July 1, 2024."
                ),
                verificationStatus="VERIFIED" if mapping else "PENDING_VERIFICATION",
            )

        # 3. CrPC Resolution
        if "CRIMINAL PROCEDURE" in statute_upper or "CRPC" in statute_upper:
            mapping = CRPC_TO_BNSS_MAP.get(clean_sec)
            if is_post_transition and mapping:
                return StatutoryProvisionRef(
                    statute="Bharatiya Nagarik Suraksha Sanhita, 2023",
                    section=f"Section {mapping['bnss_section']}",
                    title=mapping["title"],
                    statutoryVersion=StatutoryVersion.MODERN_CODE,
                    crossReference=f"Corresponding Section {clean_sec} CrPC 1973",
                    applicabilityRationale="Investigation or proceeding initiated on or after July 1, 2024.",
                    verificationStatus="VERIFIED",
                )
            return StatutoryProvisionRef(
                statute="Code of Criminal Procedure, 1973",
                section=f"Section {clean_sec}",
                title=mapping["title"] if mapping else None,
                statutoryVersion=StatutoryVersion.COLONIAL_CODE,
                crossReference=f"Corresponding Section {mapping['bnss_section']} BNSS 2023" if mapping else "Cross-reference pending verification",
                applicabilityRationale="Colonial procedural code repealed by BNSS 2023; applies to pending investigations/proceedings.",
                verificationStatus="VERIFIED" if mapping else "PENDING_VERIFICATION",
            )

        # 4. BNSS Resolution
        if "BHARATIYA NAGARIK" in statute_upper or statute_upper == "BNSS":
            mapping = BNSS_TO_CRPC_MAP.get(clean_sec)
            return StatutoryProvisionRef(
                statute="Bharatiya Nagarik Suraksha Sanhita, 2023",
                section=f"Section {clean_sec}",
                title=mapping["title"] if mapping else None,
                statutoryVersion=StatutoryVersion.MODERN_CODE,
                crossReference=f"Corresponding Section {mapping['crpc_section']} CrPC 1973" if mapping else None,
                applicabilityRationale="Modern criminal procedure code effective July 1, 2024.",
                verificationStatus="VERIFIED" if mapping else "PENDING_VERIFICATION",
            )

        # 5. Evidence Act (IEA vs BSA)
        if "EVIDENCE" in statute_upper or statute_upper == "IEA":
            mapping = IEA_TO_BSA_MAP.get(clean_sec)
            return StatutoryProvisionRef(
                statute="Indian Evidence Act, 1872",
                section=f"Section {clean_sec}",
                title=mapping["title"] if mapping else None,
                statutoryVersion=StatutoryVersion.COLONIAL_CODE,
                crossReference=f"Corresponding Section {mapping['bsa_section']} BSA 2023" if mapping else None,
                applicabilityRationale="Repealed by Bharatiya Sakshya Adhiniyam, 2023.",
                verificationStatus="VERIFIED" if mapping else "PENDING_VERIFICATION",
            )

        if "SAKSHYA" in statute_upper or statute_upper == "BSA":
            mapping = BSA_TO_IEA_MAP.get(clean_sec)
            return StatutoryProvisionRef(
                statute="Bharatiya Sakshya Adhiniyam, 2023",
                section=f"Section {clean_sec}",
                title=mapping["title"] if mapping else None,
                statutoryVersion=StatutoryVersion.MODERN_CODE,
                crossReference=f"Corresponding Section {mapping['iea_section']} IEA 1872" if mapping else None,
                applicabilityRationale="Modern evidentiary law governing judicial proceedings in India.",
                verificationStatus="VERIFIED" if mapping else "PENDING_VERIFICATION",
            )

        # 6. Special Acts
        special_statutes = {
            "ARBITRATION": ("Arbitration and Conciliation Act, 1996", "Governs domestic and international arbitration and Section 34 challenge proceedings."),
            "NEGOTIABLE INSTRUMENTS": ("Negotiable Instruments Act, 1881", "Governs dishonor of cheques and commercial negotiable liabilities."),
            "NI ACT": ("Negotiable Instruments Act, 1881", "Governs Section 138 cheque bounce proceedings."),
            "CIVIL PROCEDURE": ("Code of Civil Procedure, 1908", "Governs civil litigation, suits, and execution."),
            "CPC": ("Code of Civil Procedure, 1908", "Governs civil court procedure."),
            "CONSTITUTION": ("Constitution of India, 1950", "Supreme legal framework governing fundamental rights and writ jurisdiction."),
            "CONSUMER": ("Consumer Protection Act, 2019", "Governs consumer disputes and redressal commissions."),
            "INSOLVENCY": ("Insolvency and Bankruptcy Code, 2016", "Governs corporate insolvency resolution process."),
            "SPECIFIC RELIEF": ("Specific Relief Act, 1963", "Governs specific performance and interim injunctions."),
        }

        for key, (canonical, rationale) in special_statutes.items():
            if key in statute_upper:
                return StatutoryProvisionRef(
                    statute=canonical,
                    section=f"Section {clean_sec}" if not clean_sec.startswith("Article") else clean_sec,
                    statutoryVersion=StatutoryVersion.SPECIAL_ACT,
                    crossReference=None,
                    applicabilityRationale=rationale,
                    verificationStatus="VERIFIED",
                )

        # Unknown / Unverified Statute
        return StatutoryProvisionRef(
            statute=statute_name.strip(),
            section=f"Section {clean_sec}",
            statutoryVersion=StatutoryVersion.UNKNOWN,
            crossReference=None,
            applicabilityRationale=context or "Statutory citation identified from case documents; pending legal verification.",
            verificationStatus="PENDING_VERIFICATION",
        )

    def extract_and_map_provisions(
        self, text: str, incident_date_str: Optional[str] = None
    ) -> List[StatutoryProvisionRef]:
        """
        Extracts all statutory references from text using legal_reference_extractor
        and enriches them with cross-walk and temporal validity data.
        """
        extracted = default_legal_reference_extractor.extract_references_from_text(text)
        results: List[StatutoryProvisionRef] = []
        seen = set()

        for item in extracted:
            act_name = item.get("actName", "")
            section = str(item.get("sectionNumber", ""))
            key = f"{act_name}:{section}"
            if key in seen:
                continue
            seen.add(key)

            mapped = self.map_statutory_provision(act_name, section, incident_date_str)
            results.append(mapped)

        return results


default_statutory_mapper = CaseStatutoryMapper()
