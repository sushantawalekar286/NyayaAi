import re
import logging
from typing import List, Dict, Any, Optional, Set, Tuple

from app.schemas.case_intelligence import (
    CasePartyExtraction,
    CasePartyClaim,
    PartyRole,
    PartyEntityType,
    CaseDocumentInput,
)

logger = logging.getLogger("nyaya.case_party_disambiguator")

# Common titles and honorifics to strip for canonical name matching
TITLES_PREFIX = [
    r"^shri\b\.?", r"^shree\b\.?", r"^smt\b\.?", r"^shrimati\b\.?", r"^srimati\b\.?",
    r"^mr\b\.?", r"^mrs\b\.?", r"^ms\b\.?", r"^dr\b\.?", r"^doctor\b\.?",
    r"^adv\b\.?", r"^advocate\b\.?", r"^prof\b\.?", r"^professor\b\.?",
    r"^hon'?ble\b\.?", r"^justice\b\.?", r"^judge\b\.?", r"^inspector\b\.?",
    r"^sub-inspector\b\.?", r"^si\b\.?", r"^psi\b\.?", r"^asi\b\.?", r"^dsp\b\.?",
    r"^acp\b\.?", r"^dcp\b\.?", r"^sp\b\.?", r"^io\b\.?", r"^m/s\b\.?", r"^messrs\b\.?",
]

TITLE_PATTERN = re.compile(r"|".join(TITLES_PREFIX), re.IGNORECASE)

# Keywords indicating institutional / state entities
POLICE_KEYWORDS = ["police", "police station", "investigating officer", "station house officer", "sho", "cbi", "cid", "nia", "anti-corruption bureau", "acb"]
GOV_KEYWORDS = ["state of", "union of india", "government", "govt", "ministry", "department of", "commissioner", "collector", "tehsildar", "municipal corporation", "panchayat", "authority"]
FIN_KEYWORDS = ["bank", "banking", "finance", "financial", "credit society", "housing finance", "nbfc"]
CORP_KEYWORDS = ["pvt ltd", "private limited", "limited", "ltd", "corp", "corporation", "enterprises", "solutions", "technologies", "llp", "inc"]
TRUST_KEYWORDS = ["trust", "society", "samiti", "foundation", "mandal", "sanstha"]


class CasePartyDisambiguator:
    """
    Extracts, normalizes, and disambiguates legal parties from case documents,
    Phase 8 artifacts (FIR, Legal Notice, Contract), and user-provided inputs.
    
    Ensures strict presumption of innocence (all allegations are tagged isProvenFact: False)
    and maintains distinct identities for co-parties while detecting aliases.
    """

    def normalize_name(self, name: str) -> str:
        """Strips titles and extra whitespace to form a canonical comparison key."""
        if not name:
            return ""
        cleaned = name.strip()
        # Remove common prefixes iteratively
        matched = True
        while matched:
            subbed = TITLE_PATTERN.sub("", cleaned).strip()
            if subbed == cleaned:
                matched = False
            else:
                cleaned = subbed
        # Clean special chars at start/end
        cleaned = re.sub(r"^[\s,.\-:\(\)]+|[\s,.\-:\(\)]+$", "", cleaned)
        return re.sub(r"\s+", " ", cleaned).strip()

    def infer_entity_type(self, name: str) -> PartyEntityType:
        low = name.lower()
        if any(k in low for k in POLICE_KEYWORDS):
            return PartyEntityType.POLICE
        if any(k in low for k in GOV_KEYWORDS):
            return PartyEntityType.GOVERNMENT_AUTHORITY
        if any(k in low for k in FIN_KEYWORDS):
            return PartyEntityType.FINANCIAL_INSTITUTION
        if any(k in low for k in CORP_KEYWORDS):
            return PartyEntityType.PRIVATE_CORPORATION
        if any(k in low for k in TRUST_KEYWORDS):
            return PartyEntityType.TRUST_SOCIETY
        return PartyEntityType.INDIVIDUAL

    def infer_role(self, raw_role: str, is_defense_context: bool = False) -> PartyRole:
        low = (raw_role or "").lower()
        if "petitioner" in low or "appellant" in low or "plaintiff" in low:
            return PartyRole.PETITIONER
        if "respondent" in low or "defendant" in low:
            return PartyRole.RESPONDENT
        if "complainant" in low or "informant" in low or "victim" in low:
            return PartyRole.COMPLAINANT
        if "accused" in low or "suspect" in low:
            return PartyRole.ACCUSED
        if "witness" in low:
            return PartyRole.WITNESS
        if "advocate" in low or "counsel" in low or "lawyer" in low:
            return PartyRole.ADVOCATE
        if "investigating officer" in low or "io" in low:
            return PartyRole.INVESTIGATING_OFFICER
        if "arbitrator" in low:
            return PartyRole.ARBITRATOR
        if "applicant" in low:
            return PartyRole.APPLICANT
        return PartyRole.OTHER

    def extract_parties(
        self,
        client_name: Optional[str] = None,
        opposing_party: Optional[str] = None,
        user_entered_parties: Optional[List[Dict[str, Any]]] = None,
        documents: Optional[List[CaseDocumentInput]] = None,
    ) -> List[CasePartyExtraction]:
        """
        Extracts all parties, performs disambiguation, and attaches source provenance.
        """
        parties: List[CasePartyExtraction] = []
        name_to_index: Dict[str, int] = {}

        def get_or_create_party(
            raw_name: str,
            role: PartyRole,
            entity_type: Optional[PartyEntityType] = None,
            source: str = "ai_extracted",
            source_doc_id: Optional[str] = None,
            source_page: Optional[int] = None,
            source_excerpt: Optional[str] = None,
            confidence: float = 1.0,
            is_verified: bool = False,
            represented_by: Optional[str] = None,
        ) -> CasePartyExtraction:
            norm = self.normalize_name(raw_name).lower()
            if not norm:
                norm = raw_name.lower().strip()

            # Check if this party already exists under this or an alias
            if norm in name_to_index:
                existing = parties[name_to_index[norm]]
                # Add original name as alias if different
                if raw_name.strip() != existing.name and raw_name.strip() not in existing.aliases:
                    existing.aliases.append(raw_name.strip())
                if represented_by and not existing.representedBy:
                    existing.representedBy = represented_by
                # Refine generic role if specific FIR/notice role arrives
                if existing.role in [PartyRole.RESPONDENT, PartyRole.OTHER] and role in [PartyRole.ACCUSED, PartyRole.COMPLAINANT]:
                    existing.role = role
                    if role == PartyRole.ACCUSED:
                        existing.isVerified = False
                return existing

            # Check for partial fuzzy/token overlap for potential duplicate
            potential_dup = None
            norm_tokens = set(norm.split())
            if len(norm_tokens) >= 2:
                for existing_norm, idx in name_to_index.items():
                    existing_party = parties[idx]
                    existing_tokens = set(existing_norm.split())
                    # If high token overlap but not exact, record potential duplicate without unsafe merge
                    overlap = norm_tokens.intersection(existing_tokens)
                    if len(overlap) >= 2 and (len(overlap) == len(norm_tokens) or len(overlap) == len(existing_tokens)):
                        potential_dup = existing_party.name
                        break

            actual_entity_type = entity_type or self.infer_entity_type(raw_name)
            new_party = CasePartyExtraction(
                name=raw_name.strip(),
                role=role,
                entityType=actual_entity_type,
                source=source,  # type: ignore
                sourceDocumentId=source_doc_id,
                sourcePageNumber=source_page,
                sourceExcerpt=source_excerpt,
                confidence=confidence,
                isVerified=is_verified,
                isProvenFact=False,  # Strictly maintained presumption of innocence
                representedBy=represented_by,
                potentialDuplicateOf=potential_dup,
            )
            parties.append(new_party)
            name_to_index[norm] = len(parties) - 1
            return new_party

        # 1. Process client and opposing party if provided
        if client_name and client_name.strip():
            get_or_create_party(
                raw_name=client_name.strip(),
                role=PartyRole.PETITIONER,
                source="user_entered",
                confidence=1.0,
                is_verified=True,
            )

        if opposing_party and opposing_party.strip():
            get_or_create_party(
                raw_name=opposing_party.strip(),
                role=PartyRole.RESPONDENT,
                source="user_entered",
                confidence=1.0,
                is_verified=True,
            )

        # 2. Process user entered parties
        if user_entered_parties:
            for uep in user_entered_parties:
                name = str(uep.get("name") or "").strip()
                if not name:
                    continue
                role_str = str(uep.get("role") or "Other")
                role = self.infer_role(role_str)
                etype_str = uep.get("entityType")
                etype = PartyEntityType(etype_str) if etype_str in PartyEntityType._value2member_map_ else self.infer_entity_type(name)
                
                party = get_or_create_party(
                    raw_name=name,
                    role=role,
                    entity_type=etype,
                    source="user_entered",
                    confidence=1.0,
                    is_verified=bool(uep.get("isVerified", True)),
                    represented_by=uep.get("representedBy"),
                )
                if uep.get("contactInfo"):
                    party.contactInfo = uep.get("contactInfo")
                if uep.get("description"):
                    party.description = uep.get("description")

        # 3. Extract from documents & Phase 8 intelligence artifacts
        if documents:
            for doc in documents:
                doc_id = doc.documentId
                artifact = doc.intelligenceArtifact or {}

                # A. FIR Artifact
                if artifact.get("firNumber") or artifact.get("complainant") or artifact.get("accused"):
                    complainant = artifact.get("complainant") or {}
                    c_name = complainant.get("name") or complainant.get("fullName")
                    if c_name and isinstance(c_name, str) and c_name.strip():
                        p = get_or_create_party(
                            raw_name=c_name.strip(),
                            role=PartyRole.COMPLAINANT,
                            source="ai_extracted",
                            source_doc_id=doc_id,
                            confidence=0.95,
                            is_verified=False,
                        )
                        # Attach FIR allegation claim
                        allegation = artifact.get("allegationsSummary") or artifact.get("incidentDetails", {}).get("description")
                        if allegation:
                            p.associatedClaims.append(
                                CasePartyClaim(
                                    summary=str(allegation)[:300],
                                    documentId=doc_id,
                                    isProvenFact=False,  # FIR allegations are NOT proven facts
                                )
                            )

                    # Accused persons list
                    accused_list = artifact.get("accused") or artifact.get("accusedPersons") or []
                    if isinstance(accused_list, list):
                        for acc in accused_list:
                            acc_name = acc.get("name") if isinstance(acc, dict) else str(acc)
                            if acc_name and isinstance(acc_name, str) and acc_name.strip():
                                acc_party = get_or_create_party(
                                    raw_name=acc_name.strip(),
                                    role=PartyRole.ACCUSED,
                                    source="ai_extracted",
                                    source_doc_id=doc_id,
                                    confidence=0.92,
                                    is_verified=False,
                                )
                                if isinstance(acc, dict) and acc.get("specificRole"):
                                    acc_party.description = acc.get("specificRole")

                    # Police Station / IO
                    ps_name = artifact.get("policeStation") or artifact.get("stationDetails", {}).get("stationName")
                    if ps_name and isinstance(ps_name, str) and ps_name.strip():
                        get_or_create_party(
                            raw_name=f"Police Station {ps_name.strip()}",
                            role=PartyRole.INVESTIGATING_OFFICER,
                            entity_type=PartyEntityType.POLICE,
                            source="ai_extracted",
                            source_doc_id=doc_id,
                            confidence=0.90,
                            is_verified=False,
                        )

                # B. Legal Notice Artifact
                if artifact.get("sender") or artifact.get("recipient") or artifact.get("senderAdvocate"):
                    sender = artifact.get("sender") or {}
                    s_name = sender.get("name") if isinstance(sender, dict) else str(sender)
                    if s_name and isinstance(s_name, str) and s_name.strip():
                        sp = get_or_create_party(
                            raw_name=s_name.strip(),
                            role=PartyRole.PETITIONER,
                            source="ai_extracted",
                            source_doc_id=doc_id,
                            confidence=0.92,
                            is_verified=False,
                        )
                        demands = artifact.get("demands") or artifact.get("reliefSought")
                        if demands:
                            sp.associatedClaims.append(
                                CasePartyClaim(
                                    summary=str(demands)[:300],
                                    documentId=doc_id,
                                    isProvenFact=False,
                                )
                            )

                    recip = artifact.get("recipient") or {}
                    r_name = recip.get("name") if isinstance(recip, dict) else str(recip)
                    if r_name and isinstance(r_name, str) and r_name.strip():
                        get_or_create_party(
                            raw_name=r_name.strip(),
                            role=PartyRole.RESPONDENT,
                            source="ai_extracted",
                            source_doc_id=doc_id,
                            confidence=0.92,
                            is_verified=False,
                        )

                    adv = artifact.get("senderAdvocate") or artifact.get("advocateDetails", {}).get("name")
                    if adv and isinstance(adv, str) and adv.strip():
                        get_or_create_party(
                            raw_name=adv.strip(),
                            role=PartyRole.ADVOCATE,
                            source="ai_extracted",
                            source_doc_id=doc_id,
                            confidence=0.90,
                            is_verified=False,
                        )

                # C. Contract Artifact
                if artifact.get("parties") and isinstance(artifact.get("parties"), list):
                    for cp in artifact.get("parties"):
                        cp_name = cp.get("name") if isinstance(cp, dict) else str(cp)
                        if cp_name and isinstance(cp_name, str) and cp_name.strip():
                            cp_role_str = cp.get("role") if isinstance(cp, dict) else "Other"
                            cp_role = self.infer_role(cp_role_str)
                            get_or_create_party(
                                raw_name=cp_name.strip(),
                                role=cp_role,
                                source="ai_extracted",
                                source_doc_id=doc_id,
                                confidence=0.88,
                                is_verified=False,
                            )

                # D. Raw Document Text Fallback Scanning
                raw_text = doc.extractedText or ""
                if raw_text and len(parties) <= 2:
                    self._scan_parties_from_text(raw_text, doc_id, get_or_create_party)

        return parties

    def _scan_parties_from_text(self, text: str, doc_id: str, get_or_create_func):
        """Regex scanner for legal headings like 'Party A ... Versus ... Party B'"""
        vs_pattern = re.compile(
            r"([A-Z][A-Za-z0-9\s,\.]{3,60}?)\s+(?:VERSUS|VS\.?|V\/S|V\.)\s+([A-Z][A-Za-z0-9\s,\.]{3,60}?)[\n\r]",
            re.IGNORECASE,
        )
        match = vs_pattern.search(text[:3000])
        if match:
            p1 = match.group(1).strip()
            p2 = match.group(2).strip()
            # Clean trailing roles if present
            p1 = re.sub(r"\s*\b(Petitioner|Appellant|Plaintiff|Complainant)\b.*$", "", p1, flags=re.IGNORECASE).strip()
            p2 = re.sub(r"\s*\b(Respondent|Defendant|Accused)\b.*$", "", p2, flags=re.IGNORECASE).strip()
            if len(p1) > 2 and not p1.lower().startswith("in the court"):
                get_or_create_func(
                    raw_name=p1,
                    role=PartyRole.PETITIONER,
                    source="ai_extracted",
                    source_doc_id=doc_id,
                    confidence=0.80,
                    is_verified=False,
                )
            if len(p2) > 2:
                get_or_create_func(
                    raw_name=p2,
                    role=PartyRole.RESPONDENT,
                    source="ai_extracted",
                    source_doc_id=doc_id,
                    confidence=0.80,
                    is_verified=False,
                )


default_party_disambiguator = CasePartyDisambiguator()
