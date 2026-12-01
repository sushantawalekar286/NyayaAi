import re
import json
import time
import logging
from datetime import datetime, timezone
from typing import Dict, Any, List, Optional, Tuple, Set

from app.core.config import settings
from app.schemas.document_summary import (
    DocumentSummaryRequest,
    DocumentSummaryResult,
    DocumentSummaryResponse,
    DocumentCoverage,
    SummarySection,
    FactItem,
    PartyEntity,
    TimelineEvent,
    LegalProvisionSummary,
    ObligationDemandItem,
)
from app.services.document_summary_prompts import (
    LEGAL_SUMMARY_DISCLAIMER,
    build_document_summary_prompt,
    build_chunk_summary_prompt,
    build_consolidation_prompt,
)
from app.services.document_summary_validator import default_summary_validator
from app.services.document_chunk_summarizer import default_chunk_summarizer
from app.services.metadata_validation import clean_text, normalize_date

logger = logging.getLogger("nyaya.document_summarizer")


class DocumentSummarizer:
    """
    AI-Powered Legal Document Summarization and Understanding Engine.
    Uses Google Gemini (gemini-3.8-flash) with category-aware prompts,
    long-document chunking, and substantive source-grounded validation.
    """

    def __init__(
        self,
        model_name: Optional[str] = None,
        api_key: Optional[str] = None,
        mock_mode: bool = False,
    ):
        self.model_name = model_name or settings.NVIDIA_CHAT_MODEL
        self.api_key = api_key if api_key is not None else settings.NVIDIA_API_KEY
        self.mock_mode = mock_mode
        self._nvidia_service = None
        self.validator = default_summary_validator
        self.chunker = default_chunk_summarizer

    @property
    def is_live_ready(self) -> bool:
        from app.services.nvidia import NvidiaClient
        return not self.mock_mode and NvidiaClient(api_key=self.api_key).is_configured

    def _get_client(self):
        if self._nvidia_service is not None:
            return self._nvidia_service

        from app.services.nvidia import NvidiaClient, NvidiaGenerationService
        client = NvidiaClient(api_key=self.api_key)
        if not client.is_configured:
            return None
        self._nvidia_service = NvidiaGenerationService(client)
        return self._nvidia_service

    def summarize_document(
        self, request: DocumentSummaryRequest
    ) -> DocumentSummaryResponse:
        """
        Main pipeline orchestrator for document summarization.
        Handles precondition verification, chunking, LLM execution,
        grounding validation, and honest coverage reporting.
        """
        start_time = time.time()
        doc_id = request.document_id
        file_name = request.file_name
        paragraphs = request.paragraphs or []
        pages = request.pages or []
        segments = request.segments or []

        # 1. Precondition checks
        total_pages = len(pages) if pages else 1
        total_segments = len(segments) if segments else len(paragraphs)

        full_text = " \n\n ".join([p.get("text", "") for p in paragraphs]).strip()
        if not full_text:
            full_text = " \n\n ".join([p.get("text", "") for p in pages]).strip()

        if not full_text:
            raise ValueError(
                "Document contains no extractable text. Step 4 extraction must be completed before summarization."
            )

        # Retrieve Step 5 intelligence context
        classification = request.classification or {}
        doc_type = classification.get("documentType") or classification.get("document_type") or "UNKNOWN"
        doc_cat = classification.get("documentCategory") or classification.get("document_category") or "UNKNOWN"
        common_meta = request.common_metadata or {}
        cat_meta = request.category_metadata or {}
        legal_refs = request.legal_references or []

        # 2. Determine execution strategy: Direct vs Long-Document Map-Reduce
        char_count = len(full_text)
        client = None if self.mock_mode else self._get_client()

        summary_dict = None
        is_live = False
        gemini_success = False
        fallback_reason = None
        model_used = None
        generation_mode = "NVIDIA_NEMOTRON"
        processed_pages = set([p.get("pageNumber", 1) for p in pages]) if pages else {1}
        processed_segments = total_segments
        partial_map_reduce = False

        if client is not None and self.is_live_ready:
            try:
                if char_count <= 25000:
                    # Direct single-pass summarization
                    summary_dict = self._generate_gemini_summary(
                        client=client,
                        text=full_text,
                        file_name=file_name,
                        doc_type=doc_type,
                        doc_cat=doc_cat,
                        common_meta=common_meta,
                        cat_meta=cat_meta,
                        legal_refs=legal_refs,
                    )
                    is_live = True
                    gemini_success = False
                    generation_mode = "NVIDIA_NEMOTRON"
                    model_used = self.model_name
                else:
                    # Hierarchical Map-Reduce summarization for long documents
                    summary_dict, processed_pages, processed_segments, partial_map_reduce = self._generate_hierarchical_summary(
                        client=client,
                        paragraphs=paragraphs,
                        pages=pages,
                        file_name=file_name,
                        doc_type=doc_type,
                        doc_cat=doc_cat,
                        common_meta=common_meta,
                        cat_meta=cat_meta,
                        legal_refs=legal_refs,
                    )
                    is_live = True
                    gemini_success = False
                    generation_mode = "NVIDIA_NEMOTRON"
                    model_used = self.model_name
            except Exception as e:
                from app.services.nvidia import classify_nvidia_exception
                fallback_reason = classify_nvidia_exception(e)
                logger.warning(f"NVIDIA Nemotron live invocation failed: {fallback_reason}. Falling back to deterministic synthesis.")
                summary_dict = None
        elif self.mock_mode:
            fallback_reason = "MOCK_MODE_ENABLED"
        else:
            fallback_reason = "NVIDIA_NOT_CONFIGURED"

        # Fallback to grounded deterministic synthesis when client is unavailable or failed
        if not summary_dict:
            summary_dict = self._synthesize_grounded_summary(
                doc_id=doc_id,
                file_name=file_name,
                doc_type=doc_type,
                doc_cat=doc_cat,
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
                fallback_reason = "NVIDIA_NOT_CONFIGURED"

        # 3. Substantive Evidence Validation & Provenance Verification
        validated_summary = self.validator.validate_summary(
            summary_data=summary_dict,
            pages=pages,
            paragraphs=paragraphs,
            extracted_legal_refs=legal_refs,
        )

        # 4. Compute Coverage Metrics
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

        # Enforce rule: Incomplete page or segment coverage must NEVER be reported as completed
        if partial_map_reduce or not coverage_metrics.get("isFullyCovered", False) or coverage_metrics["coveragePercentage"] < 100.0:
            summary_status = "partial"
        else:
            summary_status = "completed"

        duration_ms = int((time.time() - start_time) * 1000)

        # 5. Build Final Response Model
        detailed_sections = [
            SummarySection(
                heading=s.get("heading", "Overview"),
                content=s.get("content", ""),
                sourcePages=s.get("sourcePages") or [1],
            )
            for s in validated_summary.get("detailedSummary", [])
        ]

        important_facts = [
            FactItem(
                fact=f.get("fact", ""),
                factType=f.get("factType", "UNKNOWN"),
                source=f.get("source"),
                confidence=float(f.get("confidence", 0.90)),
                validationStatus=f.get("validationStatus", "SUPPORTED"),
            )
            for f in validated_summary.get("importantFacts", [])
        ]

        parties_list = [
            PartyEntity(
                name=p.get("name", ""),
                role=p.get("role", "Party"),
                source=p.get("source"),
                confidence=float(p.get("confidence", 0.90)),
            )
            for p in validated_summary.get("partiesInvolved", [])
        ]

        dates_list = [
            TimelineEvent(
                date=d.get("date", ""),
                normalizedDate=d.get("normalizedDate"),
                event=d.get("event", ""),
                eventType=d.get("eventType", "EVENT"),
                source=d.get("source"),
            )
            for d in validated_summary.get("importantDates", [])
        ]

        legal_provisions = [
            LegalProvisionSummary(
                referenceText=lp.get("referenceText", ""),
                actName=lp.get("actName", "Statute"),
                sectionNumber=lp.get("sectionNumber"),
                isHistorical=bool(lp.get("isHistorical", False)),
                contextSummary=lp.get("contextSummary"),
                source=lp.get("source"),
            )
            for lp in validated_summary.get("legalProvisions", [])
        ]

        key_obligations = [
            ObligationDemandItem(
                description=ob.get("description", ""),
                type=ob.get("type", "OBLIGATION"),
                party=ob.get("party"),
                deadline=ob.get("deadline"),
                source=ob.get("source"),
            )
            for ob in validated_summary.get("keyObligationsOrDemands", [])
        ]

        result = DocumentSummaryResult(
            documentId=doc_id,
            documentTitle=validated_summary.get("documentTitle") or file_name,
            documentType=doc_type,
            documentCategory=doc_cat,
            executiveSummary=validated_summary.get("executiveSummary", ""),
            detailedSummary=detailed_sections,
            importantFacts=important_facts,
            partiesInvolved=parties_list,
            importantDates=dates_list,
            legalProvisions=legal_provisions,
            keyObligationsOrDemands=key_obligations,
            unclearOrMissingInformation=validated_summary.get("unclearOrMissingInformation", []),
            status=summary_status,
            generationMode=generation_mode,
            coverage=DocumentCoverage(**coverage_metrics),
            modelUsed=model_used,
            isLiveGenerated=is_live,
            geminiSuccess=gemini_success,
            fallbackReason=fallback_reason,
            disclaimer=LEGAL_SUMMARY_DISCLAIMER,
            generatedAt=datetime.now(timezone.utc).isoformat(),
            processingDurationMs=duration_ms,
        )

        return DocumentSummaryResponse(
            success=True,
            documentId=doc_id,
            summary=result,
        )

    def _generate_gemini_summary(
        self,
        client: Any,
        text: str,
        file_name: str,
        doc_type: str,
        doc_cat: str,
        common_meta: Dict[str, Any],
        cat_meta: Dict[str, Any],
        legal_refs: List[Dict[str, Any]],
    ) -> Dict[str, Any]:
        """Calls NVIDIA Nemotron generation service with structured prompt and parses JSON response."""
        prompt = build_document_summary_prompt(
            text_content=text,
            file_name=file_name,
            document_type=doc_type,
            document_category=doc_cat,
            common_metadata=common_meta,
            category_metadata=cat_meta,
            legal_references=legal_refs,
        )

        res = client.generate_json(prompt=prompt, model=self.model_name, temperature=0.1)
        return res["data"]

    def _generate_hierarchical_summary(
        self,
        client: Any,
        paragraphs: List[Dict[str, Any]],
        pages: List[Dict[str, Any]],
        file_name: str,
        doc_type: str,
        doc_cat: str,
        common_meta: Dict[str, Any],
        cat_meta: Dict[str, Any],
        legal_refs: List[Dict[str, Any]],
    ) -> Tuple[Dict[str, Any], Set[int], int, bool]:
        """Map-Reduce pipeline for documents exceeding direct context window."""
        chunks = self.chunker.partition_into_chunks(paragraphs, pages)
        chunk_summaries = []
        processed_pages: Set[int] = set()
        processed_segments = 0
        partial_failure = False

        # Map phase
        for c in chunks:
            try:
                chunk_prompt = build_chunk_summary_prompt(
                    chunk_text=c["text"],
                    chunk_index=c["chunkIndex"],
                    total_chunks=len(chunks),
                    page_numbers=c["pageNumbers"],
                    document_type=doc_type,
                )
                res = client.generate_json(prompt=chunk_prompt, model=self.model_name, temperature=0.1)
                parsed = res["data"]
                parsed["pageNumbers"] = c["pageNumbers"]
                chunk_summaries.append(parsed)
                processed_pages.update(c["pageNumbers"])
                processed_segments += c.get("paragraphCount", 1)
            except Exception as ex:
                logger.warning(f"Chunk {c['chunkIndex']} processing failed: {ex}")
                partial_failure = True

        if not chunk_summaries:
            raise RuntimeError("All chunks failed in map stage.")

        # Reduce / consolidation phase
        consolidation_prompt = build_consolidation_prompt(
            chunk_summaries=chunk_summaries,
            document_type=doc_type,
            document_category=doc_cat,
            common_metadata=common_meta,
            legal_references=legal_refs,
        )

        final_res = client.generate_json(prompt=consolidation_prompt, model=self.model_name, temperature=0.1)
        return final_res["data"], processed_pages, processed_segments, partial_failure

    def _clean_and_parse_json(self, raw_str: str) -> Dict[str, Any]:
        """Strips markdown code fences and parses JSON safely."""
        cleaned = raw_str.strip()
        cleaned = re.sub(r"^```(?:json)?\s*", "", cleaned)
        cleaned = re.sub(r"\s*```$", "", cleaned)
        try:
            return json.loads(cleaned)
        except json.JSONDecodeError:
            # Fallback regex extraction of first outer JSON object
            m = re.search(r"(\{.*\})", cleaned, re.DOTALL)
            if m:
                return json.loads(m.group(1))
            raise

    def _synthesize_grounded_summary(
        self,
        doc_id: str,
        file_name: str,
        doc_type: str,
        doc_cat: str,
        paragraphs: List[Dict[str, Any]],
        pages: List[Dict[str, Any]],
        common_meta: Dict[str, Any],
        cat_meta: Dict[str, Any],
        legal_refs: List[Dict[str, Any]],
    ) -> Dict[str, Any]:
        """
        Deterministic, verifiable summary synthesis based directly on
        extracted paragraphs, pages, and Step 5 metadata. Zero hallucination.
        """
        # Determine Title
        title_val = None
        if "documentTitle" in common_meta and isinstance(common_meta["documentTitle"], dict):
            title_val = common_meta["documentTitle"].get("value")
        if not title_val:
            title_val = f"{doc_type.replace('_', ' ').title()}" if doc_type != "UNKNOWN" else file_name

        # Extract Core Entities
        parties_found = []
        if "parties" in common_meta and isinstance(common_meta["parties"], dict):
            p_val = common_meta["parties"].get("value", {})
            p_src = common_meta["parties"].get("source")
            if isinstance(p_val, dict):
                for k, v in p_val.items():
                    if k in ["primaryParty", "party1", "petitioner", "plaintiff", "complainant"]:
                        parties_found.append({
                            "name": v,
                            "role": "Primary Party / Complainant / Petitioner",
                            "source": p_src,
                            "confidence": 0.92,
                        })
                    elif k in ["secondaryParty", "party2", "respondent", "defendant", "accused"]:
                        parties_found.append({
                            "name": v,
                            "role": "Secondary Party / Respondent / Accused",
                            "source": p_src,
                            "confidence": 0.90,
                        })

        if "complainant" in cat_meta and isinstance(cat_meta["complainant"], dict):
            parties_found.append({
                "name": cat_meta["complainant"].get("value"),
                "role": "Complainant / Informant",
                "source": cat_meta["complainant"].get("source"),
                "confidence": 0.94,
            })
        if "accused" in cat_meta and isinstance(cat_meta["accused"], dict):
            parties_found.append({
                "name": cat_meta["accused"].get("value"),
                "role": "Accused (Named in FIR/Complaint)",
                "source": cat_meta["accused"].get("source"),
                "confidence": 0.92,
            })
        if "senderName" in cat_meta and isinstance(cat_meta["senderName"], dict):
            parties_found.append({
                "name": cat_meta["senderName"].get("value"),
                "role": "Sender (Issuing Party)",
                "source": cat_meta["senderName"].get("source"),
                "confidence": 0.92,
            })
        if "recipientName" in cat_meta and isinstance(cat_meta["recipientName"], dict):
            parties_found.append({
                "name": cat_meta["recipientName"].get("value"),
                "role": "Recipient (Addressee)",
                "source": cat_meta["recipientName"].get("source"),
                "confidence": 0.92,
            })

        # Dates & Events
        dates_found = []
        if "importantDates" in common_meta and isinstance(common_meta["importantDates"], list):
            for dt in common_meta["importantDates"]:
                v = dt.get("value", {})
                dates_found.append({
                    "date": v.get("raw") or dt.get("source", {}).get("evidence", "Mentioned Date"),
                    "normalizedDate": v.get("isoDate"),
                    "event": "Significant date referenced in document",
                    "eventType": "EVENT",
                    "source": dt.get("source"),
                })
        elif "documentDate" in common_meta and isinstance(common_meta["documentDate"], dict):
            d_val = common_meta["documentDate"].get("value", {})
            dates_found.append({
                "date": d_val.get("rawDate", "Document Date"),
                "normalizedDate": d_val.get("isoDate"),
                "event": "Execution or issuance date of document",
                "eventType": "GENERAL",
                "source": common_meta["documentDate"].get("source"),
            })

        # Important Facts
        facts_found = []
        fact_types = {
            "CRIMINAL": "ALLEGATION",
            "LEGAL_NOTICE": "DEMAND",
            "CONTRACT": "CONTRACTUAL_OBLIGATION",
            "CIVIL": "PARTY_STATEMENT",
        }
        default_ftype = fact_types.get(doc_cat, "DOCUMENTARY_ASSERTION")

        # Pick first 4 substantive paragraphs
        for idx, p in enumerate(paragraphs[:6]):
            text = clean_text(p.get("text", ""))
            if len(text) > 40 and not any(kw in text.upper() for kw in ["FIRST INFORMATION REPORT", "LEGAL NOTICE", "IN THE HIGH COURT"]):
                facts_found.append({
                    "fact": text[:180] + ("..." if len(text) > 180 else ""),
                    "factType": default_ftype,
                    "source": {
                        "pageNumber": p.get("pageNumber", 1),
                        "paragraphIndex": p.get("paragraphIndex", idx),
                        "evidence": text[:120],
                    },
                    "confidence": 0.92,
                })
            if len(facts_found) >= 3:
                break

        # Legal Provisions
        provisions_found = []
        for ref in (legal_refs or [])[:6]:
            provisions_found.append({
                "referenceText": ref.get("referenceText", ""),
                "actName": ref.get("actName", "Statutory Act"),
                "sectionNumber": ref.get("sectionNumber"),
                "isHistorical": ref.get("isHistorical", False),
                "contextSummary": f"Invoked in connection with {ref.get('actName', 'the applicable statutory framework')}",
                "source": {
                    "pageNumber": ref.get("pageNumber", 1),
                    "paragraphIndex": ref.get("paragraphIndex", 0),
                    "evidence": ref.get("referenceText", ""),
                },
            })

        # Key Obligations or Demands
        obligations_found = []
        if "responseDeadline" in cat_meta and isinstance(cat_meta["responseDeadline"], dict):
            val = cat_meta["responseDeadline"].get("value", {})
            obligations_found.append({
                "description": f"Recipient must reply or comply within {val.get('text', 'stated timeframe')}.",
                "type": "DEMAND",
                "party": "Recipient / Addressee",
                "deadline": val.get("text"),
                "source": cat_meta["responseDeadline"].get("source"),
            })
        if "claimedAmount" in cat_meta and isinstance(cat_meta["claimedAmount"], dict):
            val = cat_meta["claimedAmount"].get("value", {})
            obligations_found.append({
                "description": f"Demand for payment of {val.get('formatted', 'claimed amount')}.",
                "type": "DEMAND",
                "party": "Recipient / Debtor",
                "source": cat_meta["claimedAmount"].get("source"),
            })
        if "clausesDetected" in cat_meta and isinstance(cat_meta["clausesDetected"], dict):
            clauses = cat_meta["clausesDetected"].get("value", {})
            for c_name, c_info in clauses.items():
                if isinstance(c_info, dict) and c_info.get("present"):
                    obligations_found.append({
                        "description": f"Includes enforceable {c_name.replace('_', ' ').title()} provisions.",
                        "type": "OBLIGATION",
                        "party": "All Contracting Parties",
                        "source": {
                            "pageNumber": c_info.get("pageNumber", 1),
                            "paragraphIndex": c_info.get("paragraphIndex", 0),
                            "evidence": c_info.get("evidence", c_name),
                        },
                    })

        # Construct Executive Summary
        exec_parts = [
            f"This document is classified as **{title_val}** (Category: {doc_cat.title()}).",
        ]
        if parties_found:
            party_names = [f"{p['name']} ({p['role']})" for p in parties_found[:3]]
            exec_parts.append(f"Identified parties include: {', '.join(party_names)}.")
        if dates_found:
            exec_parts.append(f"Key timeline mentions include: {dates_found[0]['date']} ({dates_found[0]['event']}).")
        if provisions_found:
            ref_names = [r['referenceText'] for r in provisions_found[:4]]
            exec_parts.append(f"Statutory authorities invoked include: {', '.join(ref_names)}.")
        if obligations_found:
            exec_parts.append(f"Primary demand/obligation: {obligations_found[0]['description']}.")

        exec_summary = " ".join(exec_parts)

        # Detailed Summary Sections
        detailed_sections = [
            {
                "heading": "Document Overview & Legal Nature",
                "content": f"The document functions as a {doc_type.replace('_', ' ').title()} under Indian law. It sets forth the formal declarations and procedural context.",
                "sourcePages": [1],
            },
            {
                "heading": "Factual Background & Assertions",
                "content": " ".join([f["fact"] for f in facts_found]) if facts_found else "The document records the factual assertions and claims presented by the initiating party.",
                "sourcePages": [1],
            },
        ]
        if provisions_found:
            detailed_sections.append({
                "heading": "Applicable Statutory Provisions",
                "content": f"The matter references {len(provisions_found)} statutory citations including " + ", ".join([p["referenceText"] for p in provisions_found[:3]]) + ".",
                "sourcePages": [p.get("source", {}).get("pageNumber", 1) for p in provisions_found[:3]],
            })

        return {
            "documentTitle": title_val,
            "documentType": doc_type,
            "documentCategory": doc_cat,
            "executiveSummary": exec_summary,
            "detailedSummary": detailed_sections,
            "importantFacts": facts_found,
            "partiesInvolved": parties_found,
            "importantDates": dates_found,
            "legalProvisions": provisions_found,
            "keyObligationsOrDemands": obligations_found,
            "unclearOrMissingInformation": [
                "Detailed cross-examination of assertions requires reference to underlying case exhibits or trial records."
            ],
        }


default_document_summarizer = DocumentSummarizer()
