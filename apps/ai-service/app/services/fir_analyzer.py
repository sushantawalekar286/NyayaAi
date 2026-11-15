import re
import json
import time
import logging
from datetime import datetime, timezone
from typing import Dict, Any, List, Optional, Tuple, Set

from app.core.config import settings
from app.schemas.fir_analysis import (
    FIRAnalysisRequest,
    FIRAnalysisResult,
    FIRAnalysisResponse,
    FIRIdentification,
    PersonInvolved,
    AllegationItem,
    FIRTimelineEvent,
    WitnessItem,
    EvidenceMaterialItem,
    LegalProvisionItem,
    InvestigationDetailItem,
    CompletenessItem,
    PotentialInconsistencyItem,
    SourceCoordinates,
)
from app.schemas.document_summary import DocumentCoverage
from app.services.fir_analysis_prompts import (
    FIR_LEGAL_DISCLAIMER,
    build_fir_analysis_prompt,
)
from app.services.fir_analysis_validator import default_fir_analysis_validator
from app.services.fir_completeness_analyzer import default_fir_completeness_analyzer
from app.services.fir_timeline_extractor import default_fir_timeline_extractor
from app.services.fir_evidence_analyzer import default_fir_evidence_analyzer
from app.services.document_chunk_summarizer import default_chunk_summarizer
from app.services.metadata_validation import clean_text

logger = logging.getLogger("nyaya.fir_analyzer")


class FIRAnalyzer:
    """
    FIR Deep Analysis Engine.
    Produces structured, source-grounded legal analysis of First Information Reports.
    Strictly preserves the presumption of innocence and distinguishes allegations from findings.
    """

    SUPPORTED_DOC_TYPES = {"FIR", "POLICE_COMPLAINT"}
    SUPPORTED_DOC_CATEGORIES = {"CRIMINAL", "FIR"}

    def __init__(
        self,
        model_name: Optional[str] = None,
        api_key: Optional[str] = None,
        mock_mode: bool = False,
    ):
        self.model_name = model_name or settings.GEMINI_GENERATION_MODEL
        self.api_key = api_key or settings.GEMINI_API_KEY
        self.mock_mode = mock_mode
        self._genai_client = None
        self.validator = default_fir_analysis_validator
        self.completeness_analyzer = default_fir_completeness_analyzer
        self.timeline_extractor = default_fir_timeline_extractor
        self.evidence_analyzer = default_fir_evidence_analyzer
        self.chunker = default_chunk_summarizer

    @property
    def is_live_ready(self) -> bool:
        return bool(self.api_key and len(self.api_key) > 10 and not self.mock_mode)

    def _get_client(self):
        if self._genai_client is not None:
            return self._genai_client

        if not self.api_key or len(self.api_key) < 10:
            return None

        try:
            from google import genai
            self._genai_client = genai.Client(api_key=self.api_key)
            return self._genai_client
        except Exception as e:
            logger.warning(f"Could not initialize Google GenAI Client: {e}")
            return None

    def analyze_fir(self, request: FIRAnalysisRequest) -> FIRAnalysisResponse:
        """
        Main orchestration pipeline for FIR deep analysis.
        """
        start_time = time.time()
        doc_id = request.document_id
        file_name = request.file_name
        paragraphs = request.paragraphs or []
        pages = request.pages or []
        segments = request.segments or []

        # 1. Verify text presence
        total_pages = len(pages) if pages else 1
        total_segments = len(segments) if segments else len(paragraphs)

        full_text = " \n\n ".join([p.get("text", "") for p in paragraphs]).strip()
        if not full_text:
            full_text = " \n\n ".join([p.get("text", "") for p in pages]).strip()

        if not full_text:
            raise ValueError(
                "Document contains no extractable text. Step 4 extraction must be completed before FIR analysis."
            )

        # 2. Verify eligibility: Document MUST be an FIR or eligible Police Complaint
        classification = request.classification or {}
        doc_type = (classification.get("documentType") or classification.get("document_type") or "").upper()
        doc_cat = (classification.get("documentCategory") or classification.get("document_category") or "").upper()

        if doc_type and doc_type not in self.SUPPORTED_DOC_TYPES and doc_cat not in self.SUPPORTED_DOC_CATEGORIES:
            raise ValueError(
                f"DOCUMENT_TYPE_NOT_SUPPORTED: Document classified as '{doc_type}' / '{doc_cat}' is not an FIR or eligible police complaint."
            )

        common_meta = request.common_metadata or {}
        cat_meta = request.category_metadata or {}
        legal_refs = request.legal_references or []

        # 3. Determine execution strategy: Gemini AI vs Grounded Deterministic Fallback
        char_count = len(full_text)
        client = None if self.mock_mode else self._get_client()

        analysis_dict = None
        is_live = False
        gemini_success = False
        fallback_reason = None
        model_used = None
        generation_mode = "GEMINI"
        processed_pages: Set[int] = set([p.get("pageNumber", 1) for p in pages]) if pages else {1}
        processed_segments = total_segments
        partial_map_reduce = False

        if client is not None and self.is_live_ready:
            try:
                analysis_dict = self._generate_gemini_fir_analysis(
                    client=client,
                    text=full_text,
                    file_name=file_name,
                    common_meta=common_meta,
                    cat_meta=cat_meta,
                    legal_refs=legal_refs,
                )
                is_live = True
                gemini_success = True
                generation_mode = "GEMINI"
                model_used = self.model_name
            except Exception as e:
                ex_str = str(e)
                if "401" in ex_str or "API_KEY_INVALID" in ex_str or "UNAUTHENTICATED" in ex_str or "auth" in ex_str.lower():
                    fallback_reason = "GEMINI_AUTH_FAILED"
                elif "403" in ex_str or "Forbidden" in ex_str or "PERMISSION_DENIED" in ex_str or "policy" in ex_str:
                    fallback_reason = "GEMINI_ACCESS_RESTRICTED"
                elif "503" in ex_str or "429" in ex_str or "UNAVAILABLE" in ex_str or "RESOURCE_EXHAUSTED" in ex_str:
                    fallback_reason = "GEMINI_SERVICE_UNAVAILABLE"
                elif "timeout" in ex_str.lower() or "deadline" in ex_str.lower():
                    fallback_reason = "GEMINI_TIMEOUT"
                else:
                    fallback_reason = "GEMINI_EXECUTION_ERROR"
                logger.warning(f"Gemini FIR live invocation failed: {fallback_reason}. Falling back to deterministic synthesis.")
                analysis_dict = None
        elif self.mock_mode:
            fallback_reason = "MOCK_MODE_ENABLED"
        else:
            fallback_reason = "GEMINI_CLIENT_NOT_CONFIGURED"

        # Fallback to grounded deterministic synthesis
        if not analysis_dict:
            analysis_dict = self._synthesize_grounded_fir_analysis(
                doc_id=doc_id,
                file_name=file_name,
                paragraphs=paragraphs,
                pages=pages,
                common_meta=common_meta,
                cat_meta=cat_meta,
                legal_refs=legal_refs,
            )
            generation_mode = "DETERMINISTIC_FALLBACK"
            model_used = None
            is_live = False
            gemini_success = False
            if not fallback_reason:
                fallback_reason = "GEMINI_CLIENT_NOT_CONFIGURED"

        # 4. Source-grounded verification & Presumption of Innocence enforcement
        validated_analysis = self.validator.validate_fir_analysis(
            analysis_data=analysis_dict,
            pages=pages,
            paragraphs=paragraphs,
        )

        # 5. Coverage calculation & status
        options = request.options or {}
        if "processedPages" in options:
            processed_pages = set(options["processedPages"])
        if "processedSegments" in options:
            processed_segments = int(options["processedSegments"])

        coverage_metrics = self.chunker.calculate_coverage(
            total_pages=total_pages,
            processed_page_set=processed_pages,
            total_segments=total_segments,
            processed_segments=processed_segments,
        )

        # Incomplete coverage must NEVER be reported as completed
        if partial_map_reduce or not coverage_metrics.get("isFullyCovered", False) or coverage_metrics["coveragePercentage"] < 100.0:
            analysis_status = "partial"
        else:
            analysis_status = "completed"

        duration_ms = int((time.time() - start_time) * 1000)

        # 6. Build typed Pydantic models
        fir_id_obj = FIRIdentification(**validated_analysis.get("firIdentification", {}))

        people_list = [
            PersonInvolved(
                name=p.get("name", "Unknown Person"),
                role=p.get("role", "OTHER"),
                identifyingInfo=p.get("identifyingInfo"),
                relationshipToCase=p.get("relationshipToCase"),
                isAccusedProvenGuilty=False,
                source=SourceCoordinates(**p.get("source", {"pageNumber": 1, "evidence": p.get("name", ""), "validationStatus": "SUPPORTED"})),
                confidence=float(p.get("confidence", 0.90)),
                validationStatus=p.get("validationStatus", "SUPPORTED"),
            )
            for p in validated_analysis.get("peopleInvolved", [])
        ]

        allegations_list = [
            AllegationItem(
                allegationId=a.get("allegationId", f"alg-{idx+1}"),
                description=a.get("description", "Recorded allegation"),
                allegationType=a.get("allegationType", "GENERAL"),
                madeBy=a.get("madeBy"),
                madeAgainst=a.get("madeAgainst"),
                propertyAffected=a.get("propertyAffected"),
                injuriesOrDamage=a.get("injuriesOrDamage"),
                allegedMotive=a.get("allegedMotive"),
                isProvenFact=False,
                source=SourceCoordinates(**a.get("source", {"pageNumber": 1, "evidence": a.get("description", ""), "validationStatus": "SUPPORTED"})),
                confidence=float(a.get("confidence", 0.90)),
                validationStatus=a.get("validationStatus", "SUPPORTED"),
            )
            for idx, a in enumerate(validated_analysis.get("allegations", []))
        ]

        timeline_list = [
            FIRTimelineEvent(
                eventId=t.get("eventId", f"evt-{idx+1}"),
                dateText=t.get("dateText"),
                normalizedDate=t.get("normalizedDate"),
                timeText=t.get("timeText"),
                eventDescription=t.get("eventDescription", "Event"),
                eventCategory=t.get("eventCategory", "INCIDENT"),
                source=SourceCoordinates(**t.get("source", {"pageNumber": 1, "evidence": t.get("eventDescription", ""), "validationStatus": "SUPPORTED"})),
                validationStatus=t.get("validationStatus", "SUPPORTED"),
            )
            for idx, t in enumerate(validated_analysis.get("timeline", []))
        ]

        witnesses_list = [
            WitnessItem(
                name=w.get("name", "Witness"),
                witnessType=w.get("witnessType", "OTHER"),
                attributedStatement=w.get("attributedStatement"),
                relationship=w.get("relationship"),
                source=SourceCoordinates(**w.get("source", {"pageNumber": 1, "evidence": w.get("name", ""), "validationStatus": "SUPPORTED"})),
                confidence=float(w.get("confidence", 0.90)),
                validationStatus=w.get("validationStatus", "SUPPORTED"),
            )
            for w in validated_analysis.get("witnesses", [])
        ]

        evidence_list = [
            EvidenceMaterialItem(
                evidenceType=e.get("evidenceType", "PHYSICAL_OBJECT"),
                description=e.get("description", "Material mentioned"),
                status=e.get("status", "MENTIONED"),
                associatedPersonOrAuthority=e.get("associatedPersonOrAuthority"),
                source=SourceCoordinates(**e.get("source", {"pageNumber": 1, "evidence": e.get("description", ""), "validationStatus": "SUPPORTED"})),
                validationStatus=e.get("validationStatus", "SUPPORTED"),
            )
            for e in validated_analysis.get("evidenceAndMaterials", [])
        ]

        provisions_list = [
            LegalProvisionItem(
                citationText=lp.get("citationText", ""),
                actName=lp.get("actName", "Statute"),
                actShortCode=lp.get("actShortCode", "OTHER"),
                sectionNumber=lp.get("sectionNumber"),
                isHistorical=bool(lp.get("isHistorical", False)),
                descriptionExplanation=lp.get("descriptionExplanation"),
                verificationStatus=lp.get("verificationStatus", "VERIFIED"),
                source=SourceCoordinates(**lp.get("source", {"pageNumber": 1, "evidence": lp.get("citationText", ""), "validationStatus": "SUPPORTED"})),
                validationStatus=lp.get("validationStatus", "SUPPORTED"),
            )
            for lp in validated_analysis.get("legalProvisions", [])
        ]

        investigation_list = [
            InvestigationDetailItem(
                actionType=inv.get("actionType", "OTHER"),
                description=inv.get("description", "Investigation detail"),
                statusAsStated=inv.get("statusAsStated", "Recorded"),
                officerName=inv.get("officerName"),
                source=SourceCoordinates(**inv.get("source", {"pageNumber": 1, "evidence": inv.get("description", ""), "validationStatus": "SUPPORTED"})),
                validationStatus=inv.get("validationStatus", "SUPPORTED"),
            )
            for inv in validated_analysis.get("investigationDetails", [])
        ]

        completeness_list = [
            CompletenessItem(**c) for c in validated_analysis.get("completenessAnalysis", [])
        ]

        inconsistencies_list = [
            PotentialInconsistencyItem(
                inconsistencyId=inc.get("inconsistencyId", f"inc-{idx+1}"),
                topic=inc.get("topic", "Observation"),
                firstStatement=inc.get("firstStatement", ""),
                firstSource=SourceCoordinates(**inc.get("firstSource", {"pageNumber": 1, "evidence": "", "validationStatus": "SUPPORTED"})),
                secondStatement=inc.get("secondStatement", ""),
                secondSource=SourceCoordinates(**inc.get("secondSource", {"pageNumber": 1, "evidence": "", "validationStatus": "SUPPORTED"})),
                explanation=inc.get("explanation", "Potential inconsistency requiring review"),
                severity=inc.get("severity", "MEDIUM"),
                validationStatus=inc.get("validationStatus", "SUPPORTED"),
            )
            for idx, inc in enumerate(validated_analysis.get("potentialInconsistencies", []))
        ]

        result = FIRAnalysisResult(
            documentId=doc_id,
            documentTitle=validated_analysis.get("documentTitle", "FIRST INFORMATION REPORT"),
            documentType="FIR",
            incidentOverview=validated_analysis.get("incidentOverview", "First Information Report registered for investigation."),
            firIdentification=fir_id_obj,
            peopleInvolved=people_list,
            allegations=allegations_list,
            timeline=timeline_list,
            witnesses=witnesses_list,
            evidenceAndMaterials=evidence_list,
            legalProvisions=provisions_list,
            investigationDetails=investigation_list,
            completenessAnalysis=completeness_list,
            potentialInconsistencies=inconsistencies_list,
            status=analysis_status,
            generationMode=generation_mode,
            modelUsed=model_used,
            isLiveGenerated=is_live,
            geminiSuccess=gemini_success,
            fallbackReason=fallback_reason,
            coverage=DocumentCoverage(**coverage_metrics),
            legalDisclaimer=FIR_LEGAL_DISCLAIMER,
            generatedAt=datetime.now(timezone.utc).isoformat(),
            processingDurationMs=duration_ms,
        )

        return FIRAnalysisResponse(
            success=True,
            documentId=doc_id,
            analysis=result,
        )

    def _generate_gemini_fir_analysis(
        self,
        client: Any,
        text: str,
        file_name: str,
        common_meta: Dict[str, Any],
        cat_meta: Dict[str, Any],
        legal_refs: List[Dict[str, Any]],
    ) -> Dict[str, Any]:
        """Calls Gemini API with adversarial-hardened FIR analysis prompt."""
        prompt = build_fir_analysis_prompt(
            text_content=text,
            file_name=file_name,
            common_metadata=common_meta,
            category_metadata=cat_meta,
            legal_references=legal_refs,
        )

        response = None
        for attempt in range(3):
            try:
                response = client.models.generate_content(
                    model=self.model_name,
                    contents=prompt,
                )
                break
            except Exception as e:
                ex_str = str(e)
                if ("503" in ex_str or "429" in ex_str or "UNAVAILABLE" in ex_str) and attempt < 2:
                    time.sleep(1.5 * (attempt + 1))
                    continue
                raise

        raw_text = response.text if hasattr(response, "text") and response.text else ""
        return self._clean_and_parse_json(raw_text)

    def _clean_and_parse_json(self, raw_str: str) -> Dict[str, Any]:
        cleaned = raw_str.strip()
        cleaned = re.sub(r"^```(?:json)?\s*", "", cleaned)
        cleaned = re.sub(r"\s*```$", "", cleaned)
        try:
            return json.loads(cleaned)
        except json.JSONDecodeError:
            m = re.search(r"(\{.*\})", cleaned, re.DOTALL)
            if m:
                return json.loads(m.group(1))
            raise

    def _synthesize_grounded_fir_analysis(
        self,
        doc_id: str,
        file_name: str,
        paragraphs: List[Dict[str, Any]],
        pages: List[Dict[str, Any]],
        common_meta: Dict[str, Any],
        cat_meta: Dict[str, Any],
        legal_refs: List[Dict[str, Any]],
    ) -> Dict[str, Any]:
        """
        Deterministic, verifiable FIR analysis synthesis based directly on
        extracted paragraphs, Step 5 metadata, and regex timeline/evidence rules.
        """
        # 1. FIR Identification
        fir_no = cat_meta.get("firNumber", {}).get("value")
        ps = cat_meta.get("policeStation", {}).get("value")
        dist = common_meta.get("districtAndState", {}).get("value", {}).get("district")
        st = common_meta.get("districtAndState", {}).get("value", {}).get("state")
        io = cat_meta.get("investigatingOfficer", {}).get("value")
        complainant_name = cat_meta.get("complainant", {}).get("value")
        accused_name = cat_meta.get("accused", {}).get("value")

        # Scan text for registration date & incident date if not in metadata
        reg_date = None
        inc_date = None
        inc_time = None
        inc_loc = None

        for p in paragraphs:
            t = p.get("text", "")
            if not reg_date:
                m_d = re.search(r"\b(?:Date\s*:\s*|Dated\s+)(\d{1,2}[/-]\d{1,2}[/-]\d{2,4})", t, re.IGNORECASE)
                if m_d:
                    reg_date = m_d.group(1)
            if not inc_date:
                m_inc = re.search(r"\b(?:on\s+)(\d{1,2}[/-]\d{1,2}[/-]\d{2,4})", t, re.IGNORECASE)
                if m_inc:
                    inc_date = m_inc.group(1)
            if not inc_time:
                m_t = re.search(r"\b(?:at\s+)?(\d{1,2}[:.]\d{2}\s*(?:AM|PM|hrs|hours)?)\b", t, re.IGNORECASE)
                if m_t and ("alleg" in t.lower() or "stole" in t.lower() or "occur" in t.lower()):
                    inc_time = m_t.group(1)
            if not inc_loc:
                m_l = re.search(r"\b(?:outside|at|near|residence|house|street|road)\s+([A-Za-z0-9\s,]+?)(?:\.|\n|$)", t, re.IGNORECASE)
                if m_l and ("parked" in t.lower() or "stole" in t.lower() or "occur" in t.lower()):
                    inc_loc = clean_text(m_l.group(0))

        fir_id_data = {
            "firNumber": fir_no,
            "registrationDate": reg_date,
            "registrationTime": None,
            "policeStation": ps,
            "district": dist,
            "state": st,
            "investigatingOfficer": io,
            "incidentDate": inc_date,
            "incidentTime": inc_time,
            "incidentLocation": inc_loc,
            "policeJurisdiction": f"{ps} jurisdiction" if ps else None,
            "documentLanguage": "English",
        }

        # 2. People Involved
        people = []
        if complainant_name:
            src = cat_meta.get("complainant", {}).get("source") or {"pageNumber": 1, "evidence": complainant_name}
            people.append({
                "name": complainant_name,
                "role": "COMPLAINANT",
                "identifyingInfo": "Complainant residing at jurisdiction",
                "relationshipToCase": "Informant who reported the incident to police",
                "isAccusedProvenGuilty": False,
                "source": src,
                "confidence": 0.94,
            })

        if accused_name:
            src = cat_meta.get("accused", {}).get("source") or {"pageNumber": 1, "evidence": accused_name}
            people.append({
                "name": accused_name,
                "role": "ACCUSED",
                "identifyingInfo": "Named in initial report",
                "relationshipToCase": "Individual named as accused (charges subject to investigation and trial)",
                "isAccusedProvenGuilty": False,
                "source": src,
                "confidence": 0.92,
            })

        if io:
            src = cat_meta.get("investigatingOfficer", {}).get("source") or {"pageNumber": 1, "evidence": io}
            people.append({
                "name": io,
                "role": "INVESTIGATING_OFFICER",
                "identifyingInfo": "Police Officer / Investigating Officer",
                "relationshipToCase": "Assigned officer conducting initial inquiry",
                "isAccusedProvenGuilty": False,
                "source": src,
                "confidence": 0.90,
            })

        # Scan paragraphs for witness names
        witnesses = []
        for idx, p in enumerate(paragraphs):
            t = p.get("text", "")
            m_w = re.search(r"\b(?:witness|eyewitness)\s*[:.-]?\s*([A-Za-z\s.]+?)(?:,|\n|residing|$)", t, re.IGNORECASE)
            if m_w:
                w_name = clean_text(m_w.group(1))
                if len(w_name) > 2 and not any(w["name"] == w_name for w in witnesses):
                    witnesses.append({
                        "name": w_name,
                        "witnessType": "EYEWITNESS" if "eyewitness" in t.lower() else "OTHER",
                        "attributedStatement": clean_text(t[:120]),
                        "relationship": "Witness mentioned in narrative",
                        "source": {
                            "pageNumber": p.get("pageNumber", 1),
                            "paragraphIndex": p.get("paragraphIndex", idx),
                            "evidence": m_w.group(0),
                        },
                        "confidence": 0.88,
                    })

        # 3. Allegations
        allegations = []
        for idx, p in enumerate(paragraphs):
            t = p.get("text", "")
            if any(term in t.lower() for term in ["alleg", "stole", "theft", "assault", "cheat", "threat", "fraud"]):
                allegations.append({
                    "allegationId": f"alg-{len(allegations)+1}",
                    "description": clean_text(t),
                    "allegationType": "THEFT" if "stole" in t.lower() or "theft" in t.lower() else "GENERAL",
                    "madeBy": complainant_name,
                    "madeAgainst": accused_name,
                    "propertyAffected": "Vehicle/Property" if "motorcycle" in t.lower() or "vehicle" in t.lower() else None,
                    "injuriesOrDamage": None,
                    "allegedMotive": None,
                    "isProvenFact": False,
                    "source": {
                        "pageNumber": p.get("pageNumber", 1),
                        "paragraphIndex": p.get("paragraphIndex", idx),
                        "evidence": clean_text(t[:100]),
                    },
                    "confidence": 0.92,
                })

        if not allegations and paragraphs:
            allegations.append({
                "allegationId": "alg-1",
                "description": clean_text(paragraphs[min(2, len(paragraphs)-1)].get("text", "")),
                "allegationType": "GENERAL",
                "madeBy": complainant_name,
                "madeAgainst": accused_name,
                "isProvenFact": False,
                "source": {
                    "pageNumber": paragraphs[0].get("pageNumber", 1),
                    "paragraphIndex": paragraphs[0].get("paragraphIndex", 0),
                    "evidence": clean_text(paragraphs[0].get("text", "")[:80]),
                },
                "confidence": 0.85,
            })

        # 4. Timeline
        timeline = self.timeline_extractor.extract_timeline(
            paragraphs=paragraphs,
            fir_reg_date=reg_date,
            incident_date=inc_date,
        )

        # 5. Evidence & Materials
        evidence = self.evidence_analyzer.extract_evidence_and_materials(paragraphs)

        # 6. Legal Provisions
        provisions = []
        for ref in legal_refs:
            provisions.append({
                "citationText": ref.get("referenceText", ""),
                "actName": ref.get("actName", "Statute"),
                "actShortCode": ref.get("actShortCode", "OTHER"),
                "sectionNumber": ref.get("sectionNumber"),
                "isHistorical": ref.get("isHistorical", False),
                "descriptionExplanation": f"Provisions under {ref.get('actName')}",
                "verificationStatus": "VERIFIED",
                "source": {
                    "pageNumber": ref.get("pageNumber", 1),
                    "paragraphIndex": ref.get("paragraphIndex"),
                    "evidence": ref.get("referenceText", ""),
                },
            })

        # 7. Investigation Details
        investigation = []
        if io:
            investigation.append({
                "actionType": "OFFICER_ASSIGNMENT",
                "description": f"Investigation entrusted to {io}",
                "statusAsStated": "Investigation taken up",
                "officerName": io,
                "source": cat_meta.get("investigatingOfficer", {}).get("source") or {"pageNumber": 1, "evidence": io},
            })

        for idx, p in enumerate(paragraphs):
            t = p.get("text", "")
            if any(k in t.lower() for k in ["site visit", "inspected the spot", "seized", "arrested", "memo"]):
                investigation.append({
                    "actionType": "SITE_INSPECTION" if "visit" in t.lower() or "spot" in t.lower() else "SEIZURE",
                    "description": clean_text(t[:120]),
                    "statusAsStated": "Recorded in preliminary memo",
                    "officerName": io,
                    "source": {
                        "pageNumber": p.get("pageNumber", 1),
                        "paragraphIndex": p.get("paragraphIndex", idx),
                        "evidence": clean_text(t[:80]),
                    },
                })

        # 8. Completeness Analysis
        completeness = self.completeness_analyzer.analyze_completeness(
            fir_id_data=fir_id_data,
            people=people,
            allegations=allegations,
            timeline=[t.model_dump(by_alias=True) for t in timeline],
            witnesses=witnesses,
            evidence=[e.model_dump(by_alias=True) for e in evidence],
            provisions=provisions,
            investigation=investigation,
        )

        # 9. Potential Inconsistencies Detection
        inconsistencies = []
        # Check if multiple conflicting dates appear
        dates_found = []
        for idx, p in enumerate(paragraphs):
            t = p.get("text", "")
            m = re.findall(r"\b(\d{1,2}[/-]\d{1,2}[/-]\d{2,4})\b", t)
            for d in m:
                dates_found.append((d, p.get("pageNumber", 1), idx, t[:80]))

        distinct_dates = list(set([d[0] for d in dates_found]))
        if len(distinct_dates) >= 2 and reg_date and any(d != reg_date and d != inc_date for d in distinct_dates):
            # Record potential date inconsistency if dates differ in ambiguous context
            d1 = dates_found[0]
            d2 = dates_found[1]
            if d1[0] != d2[0]:
                inconsistencies.append({
                    "inconsistencyId": "inc-1",
                    "topic": "Timeline & Occurrence Dates",
                    "firstStatement": f"Date referenced: {d1[0]}",
                    "firstSource": {
                        "pageNumber": d1[1],
                        "paragraphIndex": d1[2],
                        "evidence": d1[3],
                    },
                    "secondStatement": f"Different date referenced: {d2[0]}",
                    "secondSource": {
                        "pageNumber": d2[1],
                        "paragraphIndex": d2[2],
                        "evidence": d2[3],
                    },
                    "explanation": "Different dates recorded in narrative paragraphs; potential inconsistency requiring review against certified police diary.",
                    "severity": "MEDIUM",
                })

        # Overview
        overview = (
            f"First Information Report"
            + (f" (FIR No. {fir_no})" if fir_no else "")
            + (f" registered at Police Station {ps}" if ps else "")
            + (f" on {reg_date}" if reg_date else "")
            + (f" based on complaint by {complainant_name}" if complainant_name else "")
            + (f" against {accused_name}" if accused_name else "")
            + ". "
            + (f"The narrative alleges incident on {inc_date}." if inc_date else "Allegations pending investigation.")
        )

        return {
            "documentTitle": "FIRST INFORMATION REPORT",
            "documentType": "FIR",
            "incidentOverview": overview,
            "firIdentification": fir_id_data,
            "peopleInvolved": people,
            "allegations": allegations,
            "timeline": [t.model_dump(by_alias=True) for t in timeline],
            "witnesses": witnesses,
            "evidenceAndMaterials": [e.model_dump(by_alias=True) for e in evidence],
            "legalProvisions": provisions,
            "investigationDetails": investigation,
            "completenessAnalysis": [c.model_dump(by_alias=True) for c in completeness],
            "potentialInconsistencies": inconsistencies,
        }


default_fir_analyzer = FIRAnalyzer()
