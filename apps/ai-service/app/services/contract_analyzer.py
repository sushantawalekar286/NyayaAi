import json
import logging
import re
from typing import Dict, Any, List, Optional
from fastapi import HTTPException

from app.schemas.contract_analysis import (
    ContractAnalysisRequest,
    ContractAnalysisResponse,
    ContractAnalysisResult,
    ContractIdentification,
    ContractLegalReference,
    SourceCoordinates,
)
from app.schemas.document_summary import DocumentCoverage
from app.services.contract_prompts import (
    build_contract_analysis_prompt,
    CONTRACT_DISCLAIMER,
)
from app.services.contract_clause_extractor import (
    extract_contract_identification,
    extract_contract_parties,
    extract_purpose_and_background,
    extract_contract_clauses,
    extract_signatures_and_attachments,
)
from app.services.contract_financial_extractor import extract_contract_financial_terms
from app.services.contract_provision_analyzer import analyze_contract_provisions
from app.services.contract_review_flag_detector import detect_contract_review_flags
from app.services.contract_validator import validate_contract_analysis_result
from app.core.config import settings

logger = logging.getLogger(__name__)

INCOMPATIBLE_CATEGORIES = {
    "FIR",
    "FIRST_INFORMATION_REPORT",
    "POLICE_COMPLAINT",
    "CHARGE_SHEET",
    "CRIMINAL_COMPLAINT",
    "BAIL_APPLICATION",
}


class ContractAnalyzer:
    """
    Orchestrates deep, source-grounded analysis of contracts, agreements, NDAs, and leases.
    Supports live Gemini generation and safe deterministic fallback synthesis.
    """

    def __init__(self):
        self.disclaimer = CONTRACT_DISCLAIMER

    def _is_contract_candidate(self, classification: Dict[str, Any], text: str) -> bool:
        doc_type = (classification.get("documentType") or "").upper()
        doc_cat = (classification.get("documentCategory") or "").upper()

        if doc_type in INCOMPATIBLE_CATEGORIES or doc_cat in INCOMPATIBLE_CATEGORIES:
            # Check if text contains explicit contract indicators
            has_contract_text = bool(
                re.search(
                    r'\b(?:COMMERCIAL\s+LEASE|LEASE\s+AGREEMENT|SERVICE\s+AGREEMENT|EMPLOYMENT\s+AGREEMENT|NON-DISCLOSURE\s+AGREEMENT|NOW\s+THEREFORE\s+IT\s+IS\s+AGREED|IN\s+WITNESS\s+WHEREOF)\b',
                    text,
                    re.IGNORECASE,
                )
            )
            return has_contract_text

        return True

    def _categorize_error(self, err_msg: str) -> str:
        lower = (err_msg or "").lower()
        if "403" in lower or "forbidden" in lower or "policy" in lower or "restricted" in lower:
            return "GEMINI_ACCESS_RESTRICTED"
        if "auth" in lower or "api_key" in lower or "unauthorized" in lower or "401" in lower:
            return "GEMINI_AUTH_FAILED"
        if "timeout" in lower or "timed out" in lower or "deadline" in lower:
            return "GEMINI_TIMEOUT"
        if "503" in lower or "unavailable" in lower or "overloaded" in lower:
            return "GEMINI_SERVICE_UNAVAILABLE"
        if "client" in lower and "not configured" in lower:
            return "GEMINI_CLIENT_NOT_CONFIGURED"
        return "GEMINI_ERROR"

    def _extract_legal_references(self, paragraphs: List[Dict[str, Any]], extracted_refs: Optional[List[Dict[str, Any]]]) -> List[ContractLegalReference]:
        refs: List[ContractLegalReference] = []
        ref_counter = 1
        seen_keys = set()

        # Check existing references from Step 5 if provided
        if extracted_refs:
            for r in extracted_refs:
                act = r.get("actName") or r.get("statute") or "Indian Contract Act, 1872"
                sec = r.get("sectionNumber") or r.get("section")
                key = f"{act}_{sec}"
                if key not in seen_keys:
                    seen_keys.add(key)
                    refs.append(
                        ContractLegalReference(
                            referenceId=f"lref-{ref_counter}",
                            actName=act,
                            sectionNumber=str(sec) if sec else None,
                            relevance=r.get("relevance") or f"Statutory reference to {act} Section {sec}",
                            isHistorical=bool(r.get("isHistorical", False)),
                            modernSuccessor=r.get("modernSuccessor"),
                            resolutionStatus="VERIFIED",
                            source=SourceCoordinates(
                                pageNumber=r.get("pageNumber", 1),
                                paragraphIndex=r.get("paragraphIndex", 0),
                                evidence=r.get("evidence") or act,
                                validationStatus="SUPPORTED",
                            ),
                            validationStatus="SUPPORTED",
                        )
                    )
                    ref_counter += 1

        # Scan text for common contract statutes
        statute_patterns = [
            (r'Indian\s+Contract\s+Act(?:,\s*1872)?', "Indian Contract Act, 1872", False, None),
            (r'Arbitration\s+and\s+Conciliation\s+Act(?:,\s*1996)?', "Arbitration and Conciliation Act, 1996", False, None),
            (r'Specific\s+Relief\s+Act(?:,\s*1963)?', "Specific Relief Act, 1963", False, None),
            (r'Transfer\s+of\s+Property\s+Act(?:,\s*1882)?', "Transfer of Property Act, 1882", False, None),
            (r'Registration\s+Act(?:,\s*1908)?', "Registration Act, 1908", False, None),
            (r'Indian\s+Stamp\s+Act(?:,\s*1899)?', "Indian Stamp Act, 1899", False, None),
            (r'Information\s+Technology\s+Act(?:,\s*2000)?', "Information Technology Act, 2000", False, None),
            (r'Digital\s+Personal\s+Data\s+Protection\s+Act(?:,\s*2023)?', "Digital Personal Data Protection Act, 2023", False, None),
            (r'Indian\s+Penal\s+Code(?:,\s*1860)?', "Indian Penal Code, 1860", True, "Bharatiya Nyaya Sanhita, 2023"),
            (r'Bharatiya\s+Nyaya\s+Sanhita(?:,\s*2023)?', "Bharatiya Nyaya Sanhita, 2023", False, None),
        ]

        for p in paragraphs:
            text = p.get("text", "")
            pg = p.get("pageNumber", 1)
            idx = p.get("paragraphIndex", 0)

            for pat, act_name, is_hist, successor in statute_patterns:
                m = re.search(pat, text, re.IGNORECASE)
                if m:
                    # Look for Section nearby
                    sec_match = re.search(r'\b(?:Section|Sec\.?|u/s)\s+([0-9]+[A-Za-z]*)', text, re.IGNORECASE)
                    sec_num = sec_match.group(1) if sec_match else None
                    key = f"{act_name}_{sec_num}"

                    if key not in seen_keys:
                        seen_keys.add(key)
                        refs.append(
                            ContractLegalReference(
                                referenceId=f"lref-{ref_counter}",
                                actName=act_name,
                                sectionNumber=sec_num,
                                relevance=f"Governing statutory framework cited in agreement ({act_name})",
                                isHistorical=is_hist,
                                modernSuccessor=successor,
                                resolutionStatus="VERIFIED",
                                source=SourceCoordinates(
                                    pageNumber=pg,
                                    paragraphIndex=idx,
                                    evidence=m.group(0),
                                    validationStatus="SUPPORTED",
                                ),
                                validationStatus="SUPPORTED",
                            )
                        )
                        ref_counter += 1

        return refs

    def _synthesize_deterministic_analysis(
        self,
        request: ContractAnalysisRequest,
        fallback_reason: str,
    ) -> ContractAnalysisResult:
        """
        Synthesizes a structured contract analysis result deterministically
        from extracted document text without external LLM dependencies.
        """
        paragraphs = request.paragraphs or []
        pages = request.pages or []
        segments = request.segments or []

        # 1. Identification
        ident = extract_contract_identification(paragraphs, request.file_name)

        # 2. Parties
        parties = extract_contract_parties(paragraphs)

        # 3. Purpose & Background
        bg = extract_purpose_and_background(paragraphs)

        # 4. Clauses & Obligations
        clauses, obligations = extract_contract_clauses(paragraphs)

        # 5. Financial Terms
        financial_terms = extract_contract_financial_terms(paragraphs)

        # 6. Important Provisions (24 Standard Provisions)
        provisions = analyze_contract_provisions(paragraphs)

        # 7. Signatures & Attachments / Cross References
        sig_att, cross_refs = extract_signatures_and_attachments(paragraphs)

        # 8. Neutral Review Flags
        review_flags = detect_contract_review_flags(paragraphs, clauses, provisions)

        # 9. Legal References
        legal_refs = self._extract_legal_references(paragraphs, request.legal_references)

        # 10. Coverage Calculation
        total_pages = len(pages) if pages else 1
        processed_pages = total_pages
        total_paragraphs = len(paragraphs)
        processed_paragraphs = total_paragraphs
        total_segments = len(segments) if segments else 1
        processed_segments = total_segments
        coverage_pct = 100.0

        if request.options and request.options.get("simulate_partial"):
            processed_pages = max(1, total_pages - 1)
            coverage_pct = round((processed_pages / total_pages) * 100, 1)

        coverage = DocumentCoverage(
            processedPages=processed_pages,
            totalPages=total_pages,
            processedParagraphs=processed_paragraphs,
            totalParagraphs=total_paragraphs,
            processedSegments=processed_segments,
            totalSegments=total_segments,
            coveragePercentage=coverage_pct,
        )

        final_status = "partial" if (coverage_pct < 100 or processed_pages < total_pages) else "completed"

        result = ContractAnalysisResult(
            documentId=request.document_id,
            status=final_status,
            generationMode="DETERMINISTIC_FALLBACK",
            modelUsed="deterministic-contract-pipeline-v1",
            fallbackReason=fallback_reason,
            isLiveGenerated=False,
            geminiSuccess=False,
            contractIdentification=ident,
            parties=parties,
            purposeAndBackground=bg,
            clauses=clauses,
            obligations=obligations,
            financialTerms=financial_terms,
            importantProvisions=provisions,
            signaturesAndAttachments=sig_att,
            crossReferences=cross_refs,
            reviewFlags=review_flags,
            legalReferences=legal_refs,
            coverage=coverage,
            disclaimer=self.disclaimer,
        )

        return validate_contract_analysis_result(result, paragraphs)

    def _invoke_gemini_contract_analysis(self, prompt: str) -> str:
        """Invokes Gemini LLM with prompt."""
        from google import genai
        client = genai.Client(api_key=settings.GEMINI_API_KEY)
        response = client.models.generate_content(
            model="gemini-2.5-pro",
            contents=prompt,
        )
        return response.text

    async def analyze_contract(self, request: ContractAnalysisRequest) -> ContractAnalysisResponse:
        """
        Executes deep contract analysis, attempting Gemini LLM execution first
        and gracefully falling back to deterministic extraction on failure.
        """
        all_text = " ".join(p.get("text", "") for p in (request.paragraphs or []))

        # Enforce category eligibility
        classification = request.classification or {}
        if not self._is_contract_candidate(classification, all_text):
            raise HTTPException(
                status_code=422,
                detail="DOCUMENT_TYPE_NOT_SUPPORTED: Only Contracts, Agreements, Leases, and Commercial Deeds are eligible for Contract Deep Analysis.",
            )

        fallback_reason = None
        gemini_result = None

        # Attempt Gemini live call if configured
        if getattr(settings, "GEMINI_API_KEY", None):
            try:
                prompt = build_contract_analysis_prompt(
                    document_id=request.document_id,
                    file_name=request.file_name,
                    paragraphs=request.paragraphs or [],
                    classification=request.classification or {},
                    common_metadata=request.common_metadata or {},
                    category_metadata=request.category_metadata or {},
                    legal_references=request.legal_references or [],
                    options=request.options or {},
                )

                response_text = self._invoke_gemini_contract_analysis(prompt)

                if response_text:
                    clean_json = response_text.strip()
                    if clean_json.startswith("```json"):
                        clean_json = clean_json[7:]
                    if clean_json.endswith("```"):
                        clean_json = clean_json[:-3]
                    clean_json = clean_json.strip()

                    parsed_dict = json.loads(clean_json)
                    parsed_dict["documentId"] = request.document_id
                    parsed_dict["generationMode"] = "GEMINI"
                    parsed_dict["modelUsed"] = "gemini-2.5-pro"
                    parsed_dict["fallbackReason"] = None
                    parsed_dict["isLiveGenerated"] = True
                    parsed_dict["geminiSuccess"] = True
                    parsed_dict["disclaimer"] = self.disclaimer

                    total_pages = len(request.pages) if request.pages else 1
                    coverage = DocumentCoverage(
                        processedPages=total_pages,
                        totalPages=total_pages,
                        processedParagraphs=len(request.paragraphs or []),
                        totalParagraphs=len(request.paragraphs or []),
                        processedSegments=len(request.segments or []) if request.segments else 1,
                        totalSegments=len(request.segments or []) if request.segments else 1,
                        coveragePercentage=100.0,
                    )
                    parsed_dict["coverage"] = coverage

                    gemini_result = ContractAnalysisResult.model_validate(parsed_dict)
                    gemini_result = validate_contract_analysis_result(gemini_result, request.paragraphs or [])
            except Exception as e:
                err_msg = str(e)
                fallback_reason = self._categorize_error(err_msg)
                logger.warning("Gemini Contract live invocation failed: %s. Falling back to deterministic synthesis.", fallback_reason)
        else:
            fallback_reason = "GEMINI_CLIENT_NOT_CONFIGURED"

        if gemini_result:
            return ContractAnalysisResponse(
                success=True,
                documentId=request.document_id,
                analysis=gemini_result,
            )

        # Fallback deterministic pipeline
        if not fallback_reason:
            fallback_reason = "DETERMINISTIC_FALLBACK"

        analysis = self._synthesize_deterministic_analysis(request, fallback_reason)
        return ContractAnalysisResponse(
            success=True,
            documentId=request.document_id,
            analysis=analysis,
        )


default_contract_analyzer = ContractAnalyzer()
