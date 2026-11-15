import re
import json
import time
import logging
from datetime import datetime, timezone
from typing import Dict, Any, List, Optional, Tuple, Set

from fastapi import HTTPException
from app.core.config import settings
from app.schemas.legal_notice_analysis import (
    LegalNoticeAnalysisRequest,
    LegalNoticeAnalysisResult,
    LegalNoticeAnalysisResponse,
    NoticeIdentification,
    NoticeParty,
    NoticeSubjectBackground,
    NoticeClaimItem,
    NoticeDemandItem,
    NoticeDeadlineItem,
    NoticeFinancialClaimItem,
    NoticeLegalReferenceItem,
    NoticeThreatenedConsequenceItem,
    NoticeEvidenceItem,
    NoticeTimelineEvent,
    NoticeReplyDetails,
    NoticeReplyComparisonItem,
    NoticeCompletenessItem,
    NoticePotentialInconsistencyItem,
    SourceCoordinates,
)
from app.schemas.document_summary import DocumentCoverage
from app.services.legal_notice_prompts import (
    LEGAL_NOTICE_DISCLAIMER,
    LEGAL_NOTICE_SYSTEM_PROMPT,
    build_legal_notice_prompt,
)
from app.services.legal_notice_validator import default_notice_validator
from app.services.legal_notice_demand_extractor import default_notice_demand_extractor
from app.services.legal_notice_timeline import default_notice_timeline_extractor
from app.services.legal_notice_completeness import default_notice_completeness_analyzer
from app.services.legal_notice_inconsistency import default_notice_inconsistency_detector
from app.services.legal_notice_reply_comparator import default_notice_reply_comparator
from app.services.metadata_validation import clean_text, normalize_date

logger = logging.getLogger("nyaya.legal_notice_analyzer")


class LegalNoticeAnalyzer:
    """Orchestrates structured, source-grounded legal notice deep analysis."""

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
        self.validator = default_notice_validator
        self.demand_extractor = default_notice_demand_extractor
        self.timeline_extractor = default_notice_timeline_extractor
        self.completeness_analyzer = default_notice_completeness_analyzer
        self.inconsistency_detector = default_notice_inconsistency_detector
        self.reply_comparator = default_notice_reply_comparator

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

    def analyze_legal_notice(self, request: LegalNoticeAnalysisRequest) -> LegalNoticeAnalysisResponse:
        doc_id = request.document_id
        file_name = request.file_name
        paragraphs = request.paragraphs or []
        pages = request.pages or []
        segments = request.segments or []
        classification = request.classification or {}
        common_metadata = request.common_metadata or {}
        category_metadata = request.category_metadata or {}
        legal_refs = request.legal_references or []
        options = request.options or {}
        orig_doc = request.original_notice_document

        full_text = " ".join(p.get("text", "") for p in paragraphs)
        if not full_text.strip():
            raise HTTPException(status_code=400, detail="DOCUMENT_EMPTY: Extracted text contains no readable paragraphs.")

        # 1. Eligibility Check
        doc_type = (classification.get("documentType") or "").upper()
        doc_cat = (classification.get("documentCategory") or "").upper()

        is_notice_candidate = bool(
            re.search(
                r"\blegal\s+notice\b|\bnotice\s+under\s+section\b|\breply\s+to\s+(?:the\s+)?(?:legal\s+)?notice\b|\bunder\s+instructions\s+from\s+my\s+client\b|\bcall\s+upon\s+you\b|\bstatutory\s+notice\b",
                full_text[:4000],
                re.IGNORECASE,
            )
        )

        incompatible_types = {
            "CONTRACT", "AGREEMENT", "LEASE", "LEASE_AGREEMENT", "EMPLOYMENT_AGREEMENT",
            "RENTAL_AGREEMENT", "DEED", "STATUTE", "JUDGMENT", "ORDER", "AFFIDAVIT",
            "FIR", "FIRST_INFORMATION_REPORT", "BAIL_APPLICATION", "PETITION",
        }

        if (doc_type in incompatible_types or doc_cat in incompatible_types) and not is_notice_candidate:
            raise HTTPException(
                status_code=422,
                detail="DOCUMENT_TYPE_NOT_SUPPORTED: Only Legal Notices and Notice Replies are eligible for Legal Notice Deep Analysis.",
            )

        # Determine if this document is a reply
        is_reply = (
            doc_type == "NOTICE_REPLY"
            or bool(re.search(r"\breply\s+to\s+(?:the\s+)?(?:legal\s+)?notice\b|\breply\s+on\s+behalf\s+of\b", full_text[:2000], re.IGNORECASE))
        )

        # 2. Coverage calculation
        total_chars = sum(len(p.get("text", "")) for p in paragraphs)
        page_nums_in_paras = set(p.get("pageNumber", 1) for p in paragraphs)
        page_nums_in_pages = set(p.get("pageNumber", 1) for p in pages) if pages else page_nums_in_paras
        total_pages = max(len(pages), len(page_nums_in_pages), 1)
        processed_pages = max(len(page_nums_in_paras), 1)
        total_segments = max(len(segments), 1)
        processed_segments = len(segments) if segments else total_segments
        coverage_pct = round((processed_pages / total_pages) * 100.0, 1) if total_pages > 0 else 100.0

        coverage = DocumentCoverage(
            totalCharacters=total_chars,
            totalParagraphs=len(paragraphs),
            totalPages=total_pages,
            processedPages=processed_pages,
            processedSegments=processed_segments,
            totalSegments=total_segments,
            coveragePercentage=coverage_pct,
            unprocessedPages=[p for p in range(1, total_pages + 1) if p not in page_nums_in_paras],
        )

        # 3. Live Gemini or Fallback Synthesis
        analysis_dict: Optional[Dict[str, Any]] = None
        generation_mode = "DETERMINISTIC_FALLBACK"
        model_used = None
        fallback_reason = None
        is_live = False
        gemini_ok = False

        use_mock = options.get("mockMode", False) or self.mock_mode or getattr(settings, "APP_ENV", "") == "test"
        client = None if use_mock else self._get_client()

        if client is not None and self.is_live_ready:
            try:
                analysis_dict, model_used = self._invoke_gemini_legal_notice_analysis(
                    client=client,
                    doc_id=doc_id,
                    file_name=file_name,
                    full_text=full_text,
                    common_metadata=common_metadata,
                    category_metadata=category_metadata,
                    legal_references=legal_refs,
                    classification=classification,
                    is_reply=is_reply,
                    orig_doc=orig_doc,
                )
                generation_mode = "GEMINI"
                is_live = True
                gemini_ok = True
            except Exception as e:
                err_str = str(e).lower()
                if "403" in err_str or "policy" in err_str or "forbidden" in err_str:
                    fallback_reason = "GEMINI_ACCESS_RESTRICTED"
                elif "401" in err_str or "unauthorized" in err_str or "invalid" in err_str or "key" in err_str:
                    fallback_reason = "GEMINI_AUTH_FAILED"
                elif "503" in err_str or "unavailable" in err_str:
                    fallback_reason = "GEMINI_SERVICE_UNAVAILABLE"
                elif "timeout" in err_str or "timed out" in err_str:
                    fallback_reason = "GEMINI_TIMEOUT"
                else:
                    fallback_reason = "GEMINI_CLIENT_NOT_CONFIGURED"
                logger.warning("Gemini Legal Notice live invocation failed: %s. Falling back to deterministic synthesis.", fallback_reason)
        else:
            fallback_reason = "SANDBOXED_TEST_MODE" if use_mock else "GEMINI_CLIENT_NOT_CONFIGURED"

        # Deterministic synthesis if Gemini failed or mock mode
        if not analysis_dict:
            analysis_dict = self._synthesize_grounded_legal_notice_analysis(
                doc_id=doc_id,
                file_name=file_name,
                paragraphs=paragraphs,
                pages=pages,
                common_metadata=common_metadata,
                category_metadata=category_metadata,
                legal_refs=legal_refs,
                is_reply=is_reply,
                orig_doc=orig_doc,
            )
            model_used = model_used or "deterministic-legal-notice-pipeline-v1"

        # 4. Evidence Validation
        validated_analysis = self.validator.validate_legal_notice_analysis(
            analysis_data=analysis_dict,
            paragraphs=paragraphs,
            pages=pages,
        )

        # 5. Build Result Object
        notice_ident = NoticeIdentification(**validated_analysis["noticeIdentification"])
        parties = [NoticeParty(**p) for p in validated_analysis.get("parties", [])]
        subj_bg = NoticeSubjectBackground(**validated_analysis["subjectAndBackground"])
        claims = [NoticeClaimItem(**c) for c in validated_analysis.get("claims", [])]
        demands = [NoticeDemandItem(**d) for d in validated_analysis.get("demands", [])]
        deadlines = [NoticeDeadlineItem(**dl) for dl in validated_analysis.get("deadlines", [])]
        fin_claims = [NoticeFinancialClaimItem(**fc) for fc in validated_analysis.get("financialClaims", [])]
        legal_provisions = [NoticeLegalReferenceItem(**lp) for lp in validated_analysis.get("legalReferences", [])]
        threatened_cq = [NoticeThreatenedConsequenceItem(**cq) for cq in validated_analysis.get("threatenedConsequences", [])]
        evidence_items = [NoticeEvidenceItem(**ev) for ev in validated_analysis.get("evidenceAndMaterials", [])]
        timeline = [NoticeTimelineEvent(**ev) for ev in validated_analysis.get("timeline", [])]
        reply_det = NoticeReplyDetails(**validated_analysis["replyDetails"]) if validated_analysis.get("replyDetails") else None
        reply_cmps = [NoticeReplyComparisonItem(**rc) for rc in validated_analysis.get("replyComparisons", [])]
        completeness = [NoticeCompletenessItem(**c) for c in validated_analysis.get("completenessAnalysis", [])]
        inconsistencies = [NoticePotentialInconsistencyItem(**inc) for inc in validated_analysis.get("potentialInconsistencies", [])]

        final_status = "completed"
        if coverage.coverage_percentage < 100 or coverage.processed_pages < coverage.total_pages:
            final_status = "partial"

        result = LegalNoticeAnalysisResult(
            documentId=doc_id,
            status=final_status,
            generationMode=generation_mode,
            modelUsed=model_used,
            fallbackReason=fallback_reason,
            isLiveGenerated=is_live,
            geminiSuccess=gemini_ok,
            noticeIdentification=notice_ident,
            parties=parties,
            subjectAndBackground=subj_bg,
            claims=claims,
            demands=demands,
            deadlines=deadlines,
            financialClaims=fin_claims,
            legalReferences=legal_provisions,
            threatenedConsequences=threatened_cq,
            evidenceAndMaterials=evidence_items,
            timeline=timeline,
            replyDetails=reply_det,
            replyComparisons=reply_cmps,
            completenessAnalysis=completeness,
            potentialInconsistencies=inconsistencies,
            coverage=coverage,
            disclaimer=LEGAL_NOTICE_DISCLAIMER,
        )

        return LegalNoticeAnalysisResponse(
            success=True,
            documentId=doc_id,
            analysis=result,
        )

    def _invoke_gemini_legal_notice_analysis(
        self,
        client: Any,
        doc_id: str,
        file_name: str,
        full_text: str,
        common_metadata: Dict[str, Any],
        category_metadata: Dict[str, Any],
        legal_references: List[Dict[str, Any]],
        classification: Dict[str, Any],
        is_reply: bool,
        orig_doc: Optional[Dict[str, Any]],
    ) -> Tuple[Dict[str, Any], str]:
        """Calls Gemini API with structured prompt and parses JSON response."""
        from google.genai import types

        model_name = self.model_name or "gemini-3.8-flash"

        orig_text = None
        if orig_doc:
            orig_paras = orig_doc.get("paragraphs", [])
            orig_text = " ".join(p.get("text", "") for p in orig_paras)

        user_prompt = build_legal_notice_prompt(
            doc_id=doc_id,
            file_name=file_name,
            document_text=full_text,
            common_metadata=common_metadata,
            category_metadata=category_metadata,
            legal_references=legal_references,
            classification=classification,
            is_reply=is_reply,
            original_notice_text=orig_text,
        )

        response = client.models.generate_content(
            model=model_name,
            contents=[user_prompt],
            config=types.GenerateContentConfig(
                system_instruction=LEGAL_NOTICE_SYSTEM_PROMPT,
                response_mime_type="application/json",
                temperature=0.1,
            ),
        )

        raw_text = response.text or "{}"
        clean_json_str = re.sub(r"^```(?:json)?\s*|\s*```$", "", raw_text.strip(), flags=re.MULTILINE)
        parsed = json.loads(clean_json_str)
        return parsed, model_name

    def _synthesize_grounded_legal_notice_analysis(
        self,
        doc_id: str,
        file_name: str,
        paragraphs: List[Dict[str, Any]],
        pages: List[Dict[str, Any]],
        common_metadata: Dict[str, Any],
        category_metadata: Dict[str, Any],
        legal_refs: List[Dict[str, Any]],
        is_reply: bool,
        orig_doc: Optional[Dict[str, Any]],
    ) -> Dict[str, Any]:
        """Heuristic rule-based fallback synthesizing grounded legal notice analysis."""
        full_text = " ".join(p.get("text", "") for p in paragraphs)

        # 1. Notice Identification
        notice_date = None
        if "noticeDate" in category_metadata:
            val = category_metadata["noticeDate"].get("value", {})
            notice_date = val.get("isoDate") or val.get("raw")
        if not notice_date:
            d_m = re.search(r"\bDate(?:d)?\s*[:.-]?\s*([0-9]{1,2}[./-][0-9]{1,2}[./-][0-9]{2,4}|[0-9]{1,2}(?:st|nd|rd|th)?\s+[A-Za-z]+,?\s+[0-9]{4})\b", full_text, re.IGNORECASE)
            if d_m:
                iso, _ = normalize_date(d_m.group(1))
                notice_date = iso

        # Sender & Advocate
        sender_name = None
        if "senderName" in category_metadata:
            sender_name = category_metadata["senderName"].get("value")
        if not sender_name:
            m_send = re.search(r"(?:Under\s+instructions\s+from\s+and\s+on\s+behalf\s+of\s+(?:our|my)\s+client[,\s]+)([^\n,]+)", full_text, re.IGNORECASE)
            if m_send:
                sender_name = clean_text(m_send.group(1))

        advocate_name = None
        if "senderAdvocate" in category_metadata:
            advocate_name = category_metadata["senderAdvocate"].get("value")
        if not advocate_name:
            m_adv = re.search(r"\bAdvocate\s+([A-Za-z][a-zA-Z\s.]+?)(?:,|\.|\n|High\s+Court|Counsel|Bar|$)", full_text, re.IGNORECASE)
            if not m_adv:
                m_adv = re.search(r"\b(?:From\s*:\s*)?([A-Za-z][a-zA-Z\s.]+?),?\s*Advocate\b", full_text, re.IGNORECASE)
            if m_adv:
                advocate_name = clean_text(m_adv.group(1))

        # Recipient
        recipient_name = None
        if "recipientName" in category_metadata:
            recipient_name = category_metadata["recipientName"].get("value")
        if not recipient_name:
            m_rec = re.search(r"\bTo,?\s+([A-Za-z0-9][a-zA-Z0-9\s.&]+?)(?:,|\n|Address|through|$)", full_text, re.IGNORECASE)
            if not m_rec:
                m_rec = re.search(r"\bTo,?\s*\n\s*([A-Za-z0-9][a-zA-Z0-9\s.,&]+?)(?:\n|,|Address|$)", full_text, re.IGNORECASE)
            if m_rec:
                recipient_name = clean_text(m_rec.group(1))

        # Reference No.
        ref_no = None
        m_ref = re.search(r"\bRef(?:erence)?\s*(?:No\.?)?\s*[:.-]?\s*([A-Za-z0-9/_-]+)\b", full_text, re.IGNORECASE)
        if m_ref:
            ref_no = clean_text(m_ref.group(1))

        # Mode of service
        service_mode = None
        m_svc = re.search(r"\b(Speed\s+Post|Registered\s+Post\s+A\.?D\.?|Courier|E-?mail|Hand\s+Delivery|WhatsApp)\b", full_text, re.IGNORECASE)
        if m_svc:
            service_mode = clean_text(m_svc.group(1))

        # Subject
        subject = None
        m_sub = re.search(r"\b(?:Sub|Subject)\s*[:.-]\s*([^\n]+)", full_text, re.IGNORECASE)
        if m_sub:
            subject = clean_text(m_sub.group(1))

        # Determine Notice Type
        n_type = "GENERAL_LEGAL_NOTICE"
        if is_reply:
            n_type = "NOTICE_REPLY"
        elif re.search(r"\b138\b|\bcheque\b|\bdishonour\b", full_text, re.IGNORECASE):
            n_type = "CHEQUE_DISHONOUR"
        elif re.search(r"\bpay\b|\boutstanding\b|\bdues\b|\binvoice\b|\brecovery\b", full_text, re.IGNORECASE):
            n_type = "PAYMENT_DEMAND"
        elif re.search(r"\bvacate\b|\btenan(?:t|cy)\b|\brent\b|\bevict\b", full_text, re.IGNORECASE):
            n_type = "EVICTION_NOTICE"
        elif re.search(r"\bbreach\b|\bterminat\b", full_text, re.IGNORECASE):
            n_type = "CONTRACTUAL_BREACH"
        elif re.search(r"\bconsumer\b|\bdeficiency\b", full_text, re.IGNORECASE):
            n_type = "CONSUMER_DISPUTE"
        elif re.search(r"\bdefamat\b", full_text, re.IGNORECASE):
            n_type = "GENERAL_LEGAL_NOTICE"

        notice_ident = {
            "titleOrSubject": subject or ("Reply to Legal Notice" if is_reply else "Legal Notice"),
            "noticeDate": notice_date,
            "dateOfIssuance": notice_date,
            "senderName": sender_name,
            "senderAddress": None,
            "senderDesignation": "Client" if sender_name else None,
            "advocateName": advocate_name,
            "advocateEnrollment": None,
            "lawFirm": None,
            "recipientName": recipient_name,
            "recipientAddress": None,
            "referenceNumber": ref_no,
            "modeOfService": service_mode,
            "deliveryDate": None,
            "documentLanguage": "English",
            "noticeType": n_type,
            "isReply": is_reply,
            "sourceCoordinates": {
                "noticeTitle": {
                    "pageNumber": 1,
                    "paragraphIndex": 0,
                    "evidence": clean_text(paragraphs[0].get("text", "")[:100]) if paragraphs else "Legal Notice",
                    "validationStatus": "SUPPORTED",
                }
            },
        }

        # 2. Parties
        parties = []
        if sender_name:
            parties.append({
                "name": sender_name,
                "role": "CLIENT",
                "organization": None,
                "address": None,
                "designation": "Instructing Client",
                "contactDetails": None,
                "relationshipToNotice": "Instructed the issuance of this legal notice.",
                "source": {
                    "pageNumber": 1,
                    "paragraphIndex": 0,
                    "evidence": clean_text(sender_name),
                    "validationStatus": "SUPPORTED",
                },
                "confidence": 0.92,
                "validationStatus": "SUPPORTED",
            })
        if advocate_name:
            parties.append({
                "name": advocate_name,
                "role": "ADVOCATE",
                "organization": None,
                "address": None,
                "designation": "Legal Counsel",
                "contactDetails": None,
                "relationshipToNotice": "Drafted and signed notice under instructions from client.",
                "source": {
                    "pageNumber": 1,
                    "paragraphIndex": 0,
                    "evidence": clean_text(advocate_name),
                    "validationStatus": "SUPPORTED",
                },
                "confidence": 0.94,
                "validationStatus": "SUPPORTED",
            })
        if recipient_name:
            parties.append({
                "name": recipient_name,
                "role": "RECIPIENT",
                "organization": None,
                "address": None,
                "designation": "Addressee",
                "contactDetails": None,
                "relationshipToNotice": "Notice addressee called upon to respond or comply.",
                "source": {
                    "pageNumber": 1,
                    "paragraphIndex": 1,
                    "evidence": clean_text(recipient_name),
                    "validationStatus": "SUPPORTED",
                },
                "confidence": 0.90,
                "validationStatus": "SUPPORTED",
            })

        # 3. Subject and Background
        subject_bg = {
            "subject": subject,
            "disputeOverview": f"Notice concerning {subject or 'disputed claims and obligations between the parties'}.",
            "backgroundEvents": [clean_text(p.get("text", "")[:150]) for p in paragraphs[1:4]],
            "relationshipBetweenParties": "Commercial / Legal relationship as described in notice.",
            "transactionOrAgreementDetails": None,
            "priorCommunicationsMentioned": [],
            "source": {
                "pageNumber": 1,
                "paragraphIndex": 1 if len(paragraphs) > 1 else 0,
                "evidence": clean_text(paragraphs[min(1, len(paragraphs) - 1)].get("text", "")[:120]),
                "validationStatus": "SUPPORTED",
            },
        }

        # 4. Claims and Allegations
        claims = []
        for idx in range(len(paragraphs)):
            p = paragraphs[idx]
            text = p.get("text", "")
            page_num = p.get("pageNumber", 1)
            para_idx = p.get("paragraphIndex", idx)

            is_allegation = bool(
                re.search(r"\bfailed\s+to\b|\bbreached\b|\bdefaulted\b|\bdishonoured\b|\bneglected\b|\bunpaid\b|\bdefamatory\b", text, re.IGNORECASE)
            )
            if is_allegation:
                c_cat = "OTHER"
                if "cheque" in text.lower():
                    c_cat = "CHEQUE_DISHONOUR"
                elif "breach" in text.lower():
                    c_cat = "CONTRACTUAL_BREACH"
                elif "pay" in text.lower() or "unpaid" in text.lower():
                    c_cat = "PAYMENT_DEFAULT"

                claims.append({
                    "claimId": f"clm-{len(claims) + 1}",
                    "description": clean_text(text[:200]),
                    "claimCategory": c_cat,
                    "claimant": sender_name or "Sender",
                    "againstParty": recipient_name or "Recipient",
                    "relevantDateOrEvent": None,
                    "claimedLossOrDamage": None,
                    "supportingDocumentMentioned": None,
                    "isProvenFact": False,
                    "confidence": 0.92,
                    "validationStatus": "SUPPORTED",
                    "source": {
                        "pageNumber": page_num,
                        "paragraphIndex": para_idx,
                        "evidence": clean_text(text[:120]),
                        "validationStatus": "SUPPORTED",
                    },
                })
                if len(claims) >= 6:
                    break

        # 5. Demands, Deadlines, Financial Claims, Consequences
        demands = self.demand_extractor.extract_demands(paragraphs, sender_name, recipient_name)
        deadlines = self.demand_extractor.extract_deadlines(paragraphs)
        financial_claims = self.demand_extractor.extract_financial_claims(paragraphs, sender_name)
        threatened_cq = self.demand_extractor.extract_threatened_consequences(paragraphs, sender_name)

        # 6. Legal References
        legal_provisions = []
        for ref in legal_refs:
            sec = ref.get("sectionNumber") or ref.get("clause") or "Provision"
            act = ref.get("actName") or ref.get("actShortCode") or "Applicable Law"
            is_hist = bool(ref.get("isHistorical", False))
            legal_provisions.append({
                "referenceId": f"ref-{len(legal_provisions) + 1}",
                "sourceWording": ref.get("rawCitation") or f"Section {sec} {act}",
                "actOrAgreementName": act,
                "sectionOrClause": str(sec),
                "referenceType": "STATUTE",
                "description": ref.get("description"),
                "isHistorical": is_hist,
                "modernSuccessor": ref.get("modernSuccessor"),
                "verificationStatus": "VERIFIED",
                "source": {
                    "pageNumber": ref.get("pageNumber", 1),
                    "paragraphIndex": ref.get("paragraphIndex", 0),
                    "evidence": clean_text(ref.get("rawCitation") or act[:80]),
                    "validationStatus": "SUPPORTED",
                },
                "validationStatus": "SUPPORTED",
            })

        # Check in paragraphs for explicit contract clauses or statutory sections if legal_refs was empty
        if not legal_provisions:
            for idx, p in enumerate(paragraphs):
                text = p.get("text", "")
                page_num = p.get("pageNumber", 1)
                para_idx = p.get("paragraphIndex", idx)

                m_ni = re.search(r"\bSection\s+138\s+(?:of\s+)?(?:the\s+)?(?:Negotiable\s+Instruments\s+Act|NI\s+Act)\b", text, re.IGNORECASE)
                if m_ni:
                    legal_provisions.append({
                        "referenceId": f"ref-{len(legal_provisions) + 1}",
                        "sourceWording": clean_text(m_ni.group(0)),
                        "actOrAgreementName": "Negotiable Instruments Act, 1881",
                        "sectionOrClause": "Section 138",
                        "referenceType": "STATUTE",
                        "description": "Dishonour of cheque for insufficiency of funds in account.",
                        "isHistorical": False,
                        "modernSuccessor": None,
                        "verificationStatus": "VERIFIED",
                        "source": {
                            "pageNumber": page_num,
                            "paragraphIndex": para_idx,
                            "evidence": clean_text(m_ni.group(0)),
                            "validationStatus": "SUPPORTED",
                        },
                        "validationStatus": "SUPPORTED",
                    })

                m_cls = re.search(r"\bClause\s+(\d+(?:\.\d+)?)\s+(?:of\s+)?(?:the\s+)?(?:Agreement|Contract|Lease)\b", text, re.IGNORECASE)
                if m_cls:
                    legal_provisions.append({
                        "referenceId": f"ref-{len(legal_provisions) + 1}",
                        "sourceWording": clean_text(m_cls.group(0)),
                        "actOrAgreementName": "Commercial Agreement",
                        "sectionOrClause": f"Clause {m_cls.group(1)}",
                        "referenceType": "CONTRACT_CLAUSE",
                        "description": "Contractual clause cited in notice narrative.",
                        "isHistorical": False,
                        "modernSuccessor": None,
                        "verificationStatus": "VERIFIED",
                        "source": {
                            "pageNumber": page_num,
                            "paragraphIndex": para_idx,
                            "evidence": clean_text(m_cls.group(0)),
                            "validationStatus": "SUPPORTED",
                        },
                        "validationStatus": "SUPPORTED",
                    })

        # 7. Supporting Evidence & Documents
        evidence_items = []
        ev_patterns = [
            (r"\bagreement\s+dated\s+[^\n,]+", "AGREEMENT"),
            (r"\binvoice\s+no\.?\s*[A-Za-z0-9/_-]+", "INVOICE"),
            (r"\bcheque\s+no\.?\s*\d+", "CHEQUE"),
            (r"\bbank\s+statement\b", "BANK_STATEMENT"),
            (r"\be-?mails?\s+dated\s+[^\n,]+", "EMAIL"),
            (r"\bpostal\s+receipt\b|\breceipt\s+dated\s+[^\n,]+", "RECEIPT"),
        ]
        for idx, p in enumerate(paragraphs):
            text = p.get("text", "")
            page_num = p.get("pageNumber", 1)
            para_idx = p.get("paragraphIndex", idx)

            for pat, ev_type in ev_patterns:
                m = re.search(pat, text, re.IGNORECASE)
                if m:
                    ev_desc = clean_text(m.group(0))
                    status_stated = "ATTACHED" if "annex" in text.lower() or "enclos" in text.lower() else "MENTIONED"
                    evidence_items.append({
                        "itemId": f"ev-{len(evidence_items) + 1}",
                        "evidenceType": ev_type,
                        "description": ev_desc,
                        "statusAsStated": status_stated,
                        "issuingParty": sender_name or "Claimant",
                        "documentDate": None,
                        "isFoundInUpload": status_stated == "ATTACHED",
                        "source": {
                            "pageNumber": page_num,
                            "paragraphIndex": para_idx,
                            "evidence": ev_desc,
                            "validationStatus": "SUPPORTED",
                        },
                        "validationStatus": "SUPPORTED",
                    })
                    if len(evidence_items) >= 6:
                        break

        # 8. Timeline
        timeline_events = self.timeline_extractor.extract_timeline(paragraphs, notice_date)

        # 9. Reply details & comparison
        reply_details = None
        reply_comparisons = []
        if is_reply:
            reply_details = self.reply_comparator.extract_reply_details(
                paragraphs=paragraphs,
                original_doc_available=bool(orig_doc),
            ).model_dump(by_alias=True)

            if orig_doc:
                orig_paragraphs = orig_doc.get("paragraphs", [])
                cmps = self.reply_comparator.compare_notice_and_reply(orig_paragraphs, paragraphs)
                reply_comparisons = [c.model_dump(by_alias=True) for c in cmps]

        # 10. Completeness Analysis
        completeness = self.completeness_analyzer.analyze_completeness(
            paragraphs=paragraphs,
            sender_name=sender_name,
            recipient_name=recipient_name,
            notice_date=notice_date,
            subject=subject,
            demands=demands,
            deadlines=deadlines,
            financial_claims=financial_claims,
            legal_provisions=legal_provisions,
            evidence_items=evidence_items,
        )

        # 11. Potential Inconsistencies
        inconsistencies = self.inconsistency_detector.detect_inconsistencies(
            paragraphs=paragraphs,
            deadlines=deadlines,
            financial_claims=financial_claims,
        )

        return {
            "noticeIdentification": notice_ident,
            "parties": parties,
            "subjectAndBackground": subject_bg,
            "claims": claims,
            "demands": [d.model_dump(by_alias=True) for d in demands],
            "deadlines": [dl.model_dump(by_alias=True) for dl in deadlines],
            "financialClaims": [fc.model_dump(by_alias=True) for fc in financial_claims],
            "legalReferences": legal_provisions,
            "threatenedConsequences": [cq.model_dump(by_alias=True) for cq in threatened_cq],
            "evidenceAndMaterials": evidence_items,
            "timeline": [t.model_dump(by_alias=True) for t in timeline_events],
            "replyDetails": reply_details,
            "replyComparisons": reply_comparisons,
            "completenessAnalysis": [c.model_dump(by_alias=True) for c in completeness],
            "potentialInconsistencies": [inc.model_dump(by_alias=True) for inc in inconsistencies],
        }


default_legal_notice_analyzer = LegalNoticeAnalyzer()
