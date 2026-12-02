import os
import re
import json
import logging
from typing import Dict, Any, List, Optional

from app.core.config import settings
from app.core.legal_corpus import (
    ACADEMIC_TO_LEGACY_FALLBACK,
    COMMERCIAL_PERMITTED_LICENSE_STATUSES,
    CORPUS_ACADEMIC,
    CORPUS_COMMERCIAL,
    get_active_corpus,
    get_collection_for_corpus,
)
from app.services.embedding_service import (
    EmbeddingService,
    default_embedding_service,
    APPROVED_EMBEDDING_MODEL,
    APPROVED_VECTOR_DIMENSION,
)
from app.services.qdrant_service import QdrantService, default_qdrant_service

logger = logging.getLogger("nyaya.judgment_retrieval")

STOP_WORDS = {
    "a", "an", "the", "in", "on", "of", "for", "to", "by", "with", "is", "are",
    "was", "were", "what", "which", "who", "whom", "how", "under", "about",
    "and", "or", "not", "any", "all", "can", "could", "would", "should", "does",
    "explain", "tell", "me", "give", "judgment", "judgments", "case", "cases",
    "precedent", "precedents", "court", "supreme", "high", "find", "search",
    "code", "act", "law", "laws", "regarding", "provision", "provisions",
}


# Calibrated cosine similarity threshold for NVIDIA nemotron-3.5-embed-1b (2048d)
# on legal_judgment_chunks. Documented rollback value: 0.50 (QdrantService.search default).
DEFAULT_JUDGMENT_SCORE_THRESHOLD = 0.28


class JudgmentRetrievalService:
    """
    Retrieval engine for Indian court judgments and precedents.
    Supports dual-mode retrieval:
      1. Dense semantic search via gemini-embedding-2 against Qdrant `legal_judgment_chunks`
      2. Lexical keyword & citation fallback retrieval over verified local judgment corpus.
    Maintains strict provenance, zero mock vector pollution, and tenant isolation.
    """

    def __init__(
        self,
        embedding_service: Optional[EmbeddingService] = None,
        qdrant_service: Optional[QdrantService] = None,
        judgments_dir: str = "data/legal-corpus/raw/supreme-court-judgments",
        judgments_dirs: Optional[List[str]] = None,
    ):
        self.embedding_service = embedding_service or default_embedding_service
        self.qdrant_service = qdrant_service or default_qdrant_service
        self.judgments_dir = judgments_dir
        self.judgments_dirs = judgments_dirs or [
            judgments_dir,
            "data/legal-corpus/raw/high-court-judgments",
        ]

    def _extract_query_keywords(self, query: str) -> List[str]:
        tokens = [w.lower() for w in re.findall(r"\b[A-Za-z0-9]+\b", query)]
        return [t for t in tokens if t not in STOP_WORDS and len(t) > 2]

    def _lexical_search_local(
        self,
        query: str,
        court: Optional[str] = None,
        classification: Optional[str] = None,
        limit: int = 10,
    ) -> List[Dict[str, Any]]:
        """
        High-precision lexical keyword and entity search across local judgment records.
        Used as fallback when live vector embeddings are unavailable.
        """
        keywords = self._extract_query_keywords(query)
        q_lower = query.lower()
        scored_results = []

        files_to_scan = []
        for d in self.judgments_dirs:
            if os.path.exists(d):
                for f_name in os.listdir(d):
                    if f_name.endswith(".json"):
                        files_to_scan.append(os.path.join(d, f_name))

        for file_path in files_to_scan:
            with open(file_path, "r", encoding="utf-8") as f:
                j = json.load(f)

            if court and j.get("court", "").lower() != court.lower():
                continue

            if classification and j.get("precedentClassification", "").lower() != classification.lower():
                continue

            case_name = j.get("caseName", "")
            cit = j.get("neutralCitation") or j.get("officialCitation", "")
            ratio = j.get("ratioDecidendi", "")
            reasoning = j.get("courtReasoning", "")
            provisions = j.get("statutoryProvisionsCited", [])

            # Check authoritative paragraphs
            for para in j.get("authoritativeParagraphs", []):
                p_text = para.get("text", "")
                p_num = para.get("paraNumber")
                text_lower = p_text.lower()

                # Calculate match score
                score = 0.0
                matched_kw = [kw for kw in keywords if kw in text_lower]

                if matched_kw:
                    score = len(matched_kw) / max(len(keywords), 1)

                # Direct provision or case name match bonus
                if any(prov.lower() in q_lower for prov in provisions):
                    score += 0.4
                if any(part.lower() in text_lower for part in case_name.split() if len(part) > 3):
                    score += 0.2

                if score > 0.15:
                    scored_results.append({
                        "chunkId": f"chunk_{cit.replace(' ', '_').lower()}_para_{p_num}",
                        "caseName": case_name,
                        "court": j.get("court", "Supreme Court of India"),
                        "neutralCitation": j.get("neutralCitation"),
                        "officialCitation": j.get("officialCitation"),
                        "judgmentDate": j.get("judgmentDate"),
                        "benchMembers": j.get("benchMembers", []),
                        "paraNumber": p_num,
                        "chunkText": p_text,
                        "statutoryProvisions": provisions,
                        "precedentClassification": j.get("precedentClassification", "binding"),
                        "score": round(min(score, 0.98), 3),
                        "retrievalMethod": "lexical_exact_match",
                        "verificationStatus": "VERIFIED",
                    })

            # Also score ratio decidendi
            if ratio:
                ratio_lower = ratio.lower()
                matched_ratio_kw = [kw for kw in keywords if kw in ratio_lower]
                if matched_ratio_kw:
                    match_frac = len(matched_ratio_kw) / max(len(keywords), 1)
                    if match_frac >= 0.25 or len(matched_ratio_kw) >= 2 or any(prov.lower() in q_lower for prov in provisions):
                        ratio_score = 0.35 + (match_frac * 0.6)
                    else:
                        ratio_score = match_frac * 0.4

                    if ratio_score >= 0.2:
                        scored_results.append({
                            "chunkId": f"chunk_{cit.replace(' ', '_').lower()}_ratio",
                            "caseName": case_name,
                            "court": j.get("court", "Supreme Court of India"),
                            "neutralCitation": j.get("neutralCitation"),
                            "officialCitation": j.get("officialCitation"),
                            "judgmentDate": j.get("judgmentDate"),
                            "benchMembers": j.get("benchMembers", []),
                            "paraNumber": 0,
                            "chunkText": f"RATIO DECIDENDI: {ratio}",
                            "statutoryProvisions": provisions,
                            "precedentClassification": j.get("precedentClassification", "binding"),
                            "score": round(min(ratio_score, 0.99), 3),
                            "retrievalMethod": "lexical_ratio_match",
                            "verificationStatus": "VERIFIED",
                        })

        # Also scan ingested Supreme Court KB sample index (if present) for offline lexical fallback
        repo_root = os.path.abspath(os.path.join(os.path.dirname(__file__), "..", "..", "..", ".."))
        sc_kb_index = os.path.join(repo_root, "data", "legal-corpus", "processed", "supreme-court-kb", "sample_chunks_index.jsonl")
        if os.path.isfile(sc_kb_index) and keywords:
            try:
                with open(sc_kb_index, "r", encoding="utf-8") as kf:
                    for line in kf:
                        if not line.strip():
                            continue
                        rec = json.loads(line)
                        if court and (rec.get("court") or "").lower() != court.lower():
                            continue
                        text = rec.get("chunk_text") or ""
                        text_lower = text.lower()
                        matched_kw = [kw for kw in keywords if kw in text_lower]
                        if not matched_kw:
                            continue
                        score = len(matched_kw) / max(len(keywords), 1)
                        case_name = rec.get("case_name") or ""
                        case_tokens = [part.lower() for part in case_name.split() if len(part) > 3]
                        case_hit = any(tok in keywords for tok in case_tokens)
                        if case_hit:
                            score += 0.15
                        min_kw_required = min(3, len(keywords))
                        if (len(matched_kw) >= min_kw_required and score >= 0.45) or (case_hit and len(matched_kw) >= 2):
                            scored_results.append({
                                "chunkId": rec.get("chunk_id"),
                                "sourceId": rec.get("source_id") or rec.get("internal_document_id") or "",
                                "caseName": case_name,
                                "court": rec.get("court", "Supreme Court of India"),
                                "neutralCitation": rec.get("neutral_citation"),
                                "officialCitation": rec.get("official_citation"),
                                "caseNumber": rec.get("case_number"),
                                "diaryNumber": rec.get("diary_number"),
                                "judgmentDate": rec.get("judgment_date"),
                                "benchMembers": rec.get("bench_members", []),
                                "paraNumber": rec.get("para_number"),
                                "pageNumber": rec.get("page_number"),
                                "pageRange": rec.get("page_range"),
                                "sectionHeading": rec.get("section_heading"),
                                "language": rec.get("language"),
                                "sourceDataset": rec.get("source_dataset", "kaggle_sc_judgments"),
                                "sourceLicense": rec.get("source_license", "CC BY-NC-SA 4.0"),
                                "chunkText": text,
                                "statutoryProvisions": [],
                                "precedentClassification": rec.get("precedent_classification", "binding"),
                                "score": round(min(score, 0.96), 3),
                                "retrievalMethod": "lexical_sc_kb_match",
                                "verificationStatus": rec.get("verification_status", "PENDING_PRIMARY_SOURCE_VERIFICATION"),
                            })
            except Exception as e:
                logger.warning("SC KB lexical fallback scan skipped: %s", e)

        # Sort by score descending and return top matches
        scored_results.sort(key=lambda x: x["score"], reverse=True)
        return scored_results[:limit]

    def _resolve_target_collection(self, corpus_id: str, domain: str) -> tuple[str, int, Optional[str]]:
        """
        Resolves physical collection with fail-closed commercial isolation.
        Returns (collection_name, points_count, block_reason).
        """
        primary_col = get_collection_for_corpus(corpus_id, domain)
        info = self.qdrant_service.inspect_collection(primary_col)
        if info.get("exists") and info.get("isCompatible") and (info.get("pointsCount") or 0) > 0:
            return primary_col, int(info.get("pointsCount") or 0), None

        if corpus_id == CORPUS_COMMERCIAL:
            # STRICT FAIL-CLOSED: Never fall back to academic or legacy collections in commercial mode
            if info.get("exists") is None:
                return primary_col, 0, "Commercial Qdrant service unavailable"
            return primary_col, 0, f"Commercial corpus collection '{primary_col}' contains zero verified commercially eligible records"

        # Academic mode may fall back only to legacy academic-equivalent collection when isolated collection is empty
        legacy_col = ACADEMIC_TO_LEGACY_FALLBACK.get(primary_col)
        if legacy_col:
            leg_info = self.qdrant_service.inspect_collection(legacy_col)
            if leg_info.get("exists") and leg_info.get("isCompatible") and (leg_info.get("pointsCount") or 0) > 0:
                return legacy_col, int(leg_info.get("pointsCount") or 0), None

            # Consult check_health() snapshot (covers unit-test mocks that stub check_health directly)
            health = self.qdrant_service.check_health()
            if health.get("qdrantReachable") is True:
                h_col = (health.get("collections") or {}).get(legacy_col)
                if isinstance(h_col, dict):
                    if h_col.get("exists") is not True:
                        return legacy_col, 0, f"Qdrant judgment collection missing ({h_col.get('status', 'collection_missing')})"
                    if h_col.get("compatible") is not True:
                        return legacy_col, 0, h_col.get("status", "Qdrant judgment collection incompatible")
                    if not h_col.get("points_count"):
                        return legacy_col, 0, "Qdrant judgment collection uninitialized"
                    if health.get("modelProvenanceVerified") is not True:
                        return legacy_col, 0, "Embedding model provenance unverified"
                    return legacy_col, int(h_col.get("points_count") or 0), None

        if info.get("exists") is None:
            return primary_col, 0, "Qdrant service unavailable"
        return primary_col, 0, f"Collection '{primary_col}' has zero initialized vectors"

    def search_judgments(
        self,
        query: str,
        court: Optional[str] = None,
        classification: Optional[str] = None,
        language: Optional[str] = None,
        source_dataset: Optional[str] = None,
        corpus_id: Optional[str] = None,
        limit: int = 10,
        score_threshold: float = DEFAULT_JUDGMENT_SCORE_THRESHOLD,
    ) -> Dict[str, Any]:
        """
        Searches judgments within the resolved corpus (`ACADEMIC_NON_COMMERCIAL` or `COMMERCIAL_ELIGIBLE`).
        In COMMERCIAL_ELIGIBLE mode, retrieval is strictly isolated to verified commercial records
        with zero fallback to academic collections or unreviewed local judgment files.
        """
        active_corpus = get_active_corpus(corpus_id)
        is_mock_mode = (
            self.embedding_service.mock_mode
            or self.qdrant_service.mock_mode
            or os.getenv("NYAYA_MOCK_QDRANT") == "1"
        )
        fallback_reason = "Test/Mock Mode" if is_mock_mode else None

        target_col, target_points, col_issue = self._resolve_target_collection(active_corpus, "judgments")

        if active_corpus == CORPUS_COMMERCIAL and col_issue:
            return {
                "success": True,
                "corpusId": CORPUS_COMMERCIAL,
                "collectionName": target_col,
                "retrievalMode": "INSUFFICIENT_COMMERCIAL_EVIDENCE",
                "embeddingModel": APPROVED_EMBEDDING_MODEL,
                "statusMessage": col_issue,
                "results": [],
                "count": 0,
            }

        if not is_mock_mode and not self.embedding_service.is_live_ready:
            fallback_reason = "Live embedding provider unavailable"

        if not is_mock_mode and self.embedding_service.is_live_ready:
            if col_issue:
                fallback_reason = col_issue
            else:
                health = self.qdrant_service.check_health()
                if not health.get("qdrantReachable"):
                    fallback_reason = "Qdrant service unavailable"
                elif target_col in (health.get("collections") or {}) and health.get("modelProvenanceVerified") is not True:
                    fallback_reason = "Embedding model provenance unverified"

        # Allow mock_mode tests against mock Qdrant commercial/academic collections seamlessly
        can_query_qdrant = (fallback_reason is None) or (
            is_mock_mode and target_points > 0
        )

        if can_query_qdrant:
            try:
                query_vector = self.embedding_service.generate_embedding(
                    query, task_type="RETRIEVAL_QUERY"
                )

                filter_conditions: Dict[str, Any] = {}
                if court:
                    filter_conditions["court"] = court
                if classification:
                    filter_conditions["precedent_classification"] = classification
                if language:
                    filter_conditions["language"] = language
                if source_dataset:
                    filter_conditions["source_dataset"] = source_dataset
                if active_corpus == CORPUS_COMMERCIAL:
                    filter_conditions["corpus_id"] = CORPUS_COMMERCIAL
                    filter_conditions["commercial_use_allowed"] = True

                qdrant_results = self.qdrant_service.search(
                    collection_name=target_col,
                    query_vector=query_vector,
                    limit=max(limit * 2, 10),
                    filter_dict=filter_conditions if filter_conditions else None,
                    score_threshold=score_threshold,
                )

                q_norm = re.sub(r"[^a-z0-9\s]", "", query.lower())
                formatted = []
                for result in qdrant_results:
                    payload = result.get("payload") or {}
                    lic_status = payload.get("license_status") or ("NON_COMMERCIAL_ONLY" if payload.get("source_dataset") == "kaggle_sc_judgments" else "REVIEW_REQUIRED")
                    if active_corpus == CORPUS_COMMERCIAL:
                        # Defense-in-depth post-filter against unreviewed or non-commercial records
                        if payload.get("corpus_id") != CORPUS_COMMERCIAL or not payload.get("commercial_use_allowed") or lic_status not in COMMERCIAL_PERMITTED_LICENSE_STATUSES:
                            continue

                    case_name = payload.get("case_name") or payload.get("caseName") or ""
                    neutral_cit = payload.get("neutral_citation") or payload.get("neutralCitation") or ""
                    official_cit = payload.get("official_citation") or payload.get("officialCitation") or ""
                    base_score = float(result.get("score", 0.0))

                    stem = re.sub(r"[^a-z0-9\s]", "", case_name.split(" v.")[0].split(" vs.")[0].lower()).strip()
                    stem_tokens = [t for t in stem.split() if len(t) > 2]
                    explicit_case_match = (
                        (stem_tokens and all(tok in q_norm for tok in stem_tokens))
                        or (neutral_cit and neutral_cit.lower() in query.lower())
                        or (official_cit and official_cit.lower() in query.lower())
                    )
                    adjusted_score = min(1.0, base_score + 0.15) if explicit_case_match else base_score

                    formatted.append({
                        "chunkId": payload.get("chunk_id", result.get("id")),
                        "sourceId": payload.get("source_id") or payload.get("sourceId") or "",
                        "caseName": case_name,
                        "court": payload.get("court"),
                        "neutralCitation": neutral_cit,
                        "officialCitation": official_cit,
                        "caseNumber": payload.get("case_number") or payload.get("caseNumber"),
                        "diaryNumber": payload.get("diary_number") or payload.get("diaryNumber"),
                        "judgmentDate": payload.get("judgment_date") or payload.get("judgmentDate"),
                        "benchMembers": payload.get("bench_members") or payload.get("benchMembers", []),
                        "paraNumber": payload.get("para_number") if payload.get("para_number") is not None else payload.get("paraNumber"),
                        "pageNumber": payload.get("page_number") if payload.get("page_number") is not None else payload.get("pageNumber"),
                        "pageRange": payload.get("page_range") or payload.get("pageRange"),
                        "sectionHeading": payload.get("section_heading") or payload.get("sectionHeading"),
                        "language": payload.get("language"),
                        "sourceDataset": payload.get("source_dataset") or payload.get("sourceDataset"),
                        "sourceAttribution": payload.get("attribution_text") or payload.get("source_name") or payload.get("court"),
                        "sourceLicense": payload.get("source_license") or payload.get("sourceLicense"),
                        "licenseStatus": lic_status,
                        "corpusId": payload.get("corpus_id") or active_corpus,
                        "commercialUseAllowed": bool(payload.get("commercial_use_allowed", False)),
                        "pdfSha256": payload.get("pdf_sha256") or payload.get("pdfSha256"),
                        "originalFilename": payload.get("original_filename") or payload.get("originalFilename"),
                        "chunkText": payload.get("chunk_text") or payload.get("chunkText"),
                        "statutoryProvisions": payload.get("statutory_provisions") or payload.get("statutoryProvisionsCited", []),
                        "precedentClassification": payload.get("precedent_classification") or payload.get("precedentClassification", "binding"),
                        "score": round(adjusted_score, 4),
                        "rawDenseScore": round(base_score, 4),
                        "retrievalMethod": "dense_semantic_nvidia_nemotron_embed_1b",
                        "verificationStatus": payload.get("verification_status", "PENDING_VERIFICATION"),
                    })

                formatted.sort(key=lambda item: item["score"], reverse=True)
                formatted = formatted[:limit]

                if active_corpus == CORPUS_COMMERCIAL and not formatted:
                    return {
                        "success": True,
                        "corpusId": CORPUS_COMMERCIAL,
                        "collectionName": target_col,
                        "retrievalMode": "INSUFFICIENT_COMMERCIAL_EVIDENCE",
                        "embeddingModel": APPROVED_EMBEDDING_MODEL,
                        "statusMessage": "No verified commercially eligible judgment chunks matched the query.",
                        "results": [],
                        "count": 0,
                    }

                return {
                    "success": True,
                    "corpusId": active_corpus,
                    "collectionName": target_col,
                    "retrievalMode": "SEMANTIC_DENSE" if not is_mock_mode else "MOCK_QDRANT",
                    "embeddingModel": APPROVED_EMBEDDING_MODEL,
                    "results": formatted,
                    "count": len(formatted),
                }
            except Exception as e:
                if active_corpus == CORPUS_COMMERCIAL:
                    return {
                        "success": True,
                        "corpusId": CORPUS_COMMERCIAL,
                        "collectionName": target_col,
                        "retrievalMode": "INSUFFICIENT_COMMERCIAL_EVIDENCE",
                        "statusMessage": f"Commercial retrieval unavailable ({type(e).__name__}); fallback to academic sources blocked.",
                        "results": [],
                        "count": 0,
                    }
                fallback_reason = f"Semantic search failed ({type(e).__name__})"
                logger.warning(
                    "Dense semantic retrieval failed; falling back to lexical",
                    extra={"error_type": type(e).__name__},
                )

        if active_corpus == CORPUS_COMMERCIAL:
            return {
                "success": True,
                "corpusId": CORPUS_COMMERCIAL,
                "collectionName": target_col,
                "retrievalMode": "INSUFFICIENT_COMMERCIAL_EVIDENCE",
                "statusMessage": fallback_reason or "Commercial judgment corpus unavailable; fallback blocked.",
                "results": [],
                "count": 0,
            }

        # Case B (Academic/Dev Only): Lexical fallback
        lexical_results = self._lexical_search_local(
            query=query,
            court=court,
            classification=classification,
            limit=limit,
        )
        for item in lexical_results:
            item.setdefault("corpusId", active_corpus)
            item.setdefault("licenseStatus", "REVIEW_REQUIRED")
            item.setdefault("commercialUseAllowed", False)
            item.setdefault("sourceAttribution", item.get("court") or "Supreme Court of India")

        return {
            "success": True,
            "corpusId": active_corpus,
            "retrievalMode": "LEXICAL_FALLBACK",
            "statusMessage": f"LEXICAL_FALLBACK ({fallback_reason or 'Semantic retrieval unavailable'})",
            "results": lexical_results,
            "count": len(lexical_results),
        }

    def search_legal_qa(
        self,
        query: str,
        limit: int = 3,
        score_threshold: float = 0.25,
        corpus_id: Optional[str] = None,
    ) -> Dict[str, Any]:
        """
        Searches IndicLegalQA secondary QA references within the isolated corpus.
        In COMMERCIAL_ELIGIBLE mode, never falls back to academic or unverified QA datasets.
        Explicitly marks all returned items as SECONDARY_QA_REFERENCE_NOT_PRIMARY_AUTHORITY.
        """
        active_corpus = get_active_corpus(corpus_id)
        target_col, target_points, col_issue = self._resolve_target_collection(active_corpus, "qa")

        if active_corpus == CORPUS_COMMERCIAL and col_issue:
            return {
                "success": True,
                "corpusId": CORPUS_COMMERCIAL,
                "collectionName": target_col,
                "retrievalMode": "INSUFFICIENT_COMMERCIAL_EVIDENCE",
                "statusMessage": col_issue,
                "results": [],
                "count": 0,
            }

        is_mock_mode = (
            self.embedding_service.mock_mode
            or self.qdrant_service.mock_mode
            or os.getenv("NYAYA_MOCK_QDRANT") == "1"
        )
        can_query = (
            (not is_mock_mode and self.embedding_service.is_live_ready and col_issue is None)
            or (is_mock_mode and target_points > 0)
        )
        if can_query:
            try:
                qvec = self.embedding_service.generate_embedding(query, task_type="RETRIEVAL_QUERY")
                filter_dict = (
                    {"corpus_id": CORPUS_COMMERCIAL, "commercial_use_allowed": True}
                    if active_corpus == CORPUS_COMMERCIAL
                    else None
                )
                hits = self.qdrant_service.search(
                    collection_name=target_col,
                    query_vector=qvec,
                    limit=limit,
                    filter_dict=filter_dict,
                    score_threshold=score_threshold,
                )
                results = []
                for h in hits:
                    pl = h.get("payload") or {}
                    lic_status = pl.get("license_status") or "REVIEW_REQUIRED"
                    if active_corpus == CORPUS_COMMERCIAL:
                        if pl.get("corpus_id") != CORPUS_COMMERCIAL or not pl.get("commercial_use_allowed") or lic_status not in COMMERCIAL_PERMITTED_LICENSE_STATUSES:
                            continue
                    results.append({
                        "qaId": pl.get("qa_id") or h.get("id"),
                        "caseName": pl.get("case_name"),
                        "judgmentDate": pl.get("judgment_date"),
                        "question": pl.get("question"),
                        "answer": pl.get("answer"),
                        "datasetVariant": pl.get("dataset_variant"),
                        "sourceDataset": pl.get("source_dataset") or "indic_legal_qa",
                        "sourceAttribution": pl.get("attribution_text") or "IndicLegalQA Dataset (CC BY 4.0 — secondary reference only)",
                        "sourceLicense": pl.get("source_license") or "CC BY 4.0",
                        "licenseStatus": lic_status,
                        "corpusId": pl.get("corpus_id") or active_corpus,
                        "commercialUseAllowed": bool(pl.get("commercial_use_allowed", False)),
                        "authorityType": "SECONDARY_QA_REFERENCE",
                        "verificationStatus": "SECONDARY_QA_REFERENCE_NOT_PRIMARY_AUTHORITY",
                        "score": h.get("score", 0.0),
                        "retrievalMethod": "dense_semantic_indic_legal_qa",
                    })
                if active_corpus == CORPUS_COMMERCIAL and not results:
                    return {
                        "success": True,
                        "corpusId": CORPUS_COMMERCIAL,
                        "collectionName": target_col,
                        "retrievalMode": "INSUFFICIENT_COMMERCIAL_EVIDENCE",
                        "results": [],
                        "count": 0,
                    }
                return {
                    "success": True,
                    "corpusId": active_corpus,
                    "collectionName": target_col,
                    "retrievalMode": "SEMANTIC_DENSE" if not is_mock_mode else "MOCK_QDRANT",
                    "results": results,
                    "count": len(results),
                }
            except Exception as e:
                if active_corpus == CORPUS_COMMERCIAL:
                    return {
                        "success": True,
                        "corpusId": CORPUS_COMMERCIAL,
                        "collectionName": target_col,
                        "retrievalMode": "INSUFFICIENT_COMMERCIAL_EVIDENCE",
                        "results": [],
                        "count": 0,
                    }
                logger.warning("IndicLegalQA Qdrant search fallback triggered: %s", e)

        if active_corpus == CORPUS_COMMERCIAL:
            return {
                "success": True,
                "corpusId": CORPUS_COMMERCIAL,
                "collectionName": target_col,
                "retrievalMode": "INSUFFICIENT_COMMERCIAL_EVIDENCE",
                "results": [],
                "count": 0,
            }

        # Lexical fallback (Academic/Dev only) over reconciled IndicLegalQA JSONL if present
        repo_root = os.path.abspath(os.path.join(os.path.dirname(__file__), "..", "..", "..", ".."))
        qa_jsonl = os.path.join(repo_root, "data", "legal-corpus", "processed", "supreme-court-kb", "indic_legal_qa_records.jsonl")
        keywords = self._extract_query_keywords(query)
        scored: List[Dict[str, Any]] = []
        if os.path.isfile(qa_jsonl) and keywords:
            with open(qa_jsonl, "r", encoding="utf-8") as f:
                for line in f:
                    if not line.strip():
                        continue
                    rec = json.loads(line)
                    hay = f"{rec.get('caseName', '')} {rec.get('question', '')} {rec.get('answer', '')}".lower()
                    matched = sum(1 for kw in keywords if kw in hay)
                    if matched == 0:
                        continue
                    score = matched / max(len(keywords), 1)
                    if score >= 0.25:
                        scored.append({
                            "qaId": rec.get("qaId"),
                            "caseName": rec.get("caseName"),
                            "judgmentDate": rec.get("judgmentDate"),
                            "question": rec.get("question"),
                            "answer": rec.get("answer"),
                            "datasetVariant": rec.get("datasetVariant"),
                            "sourceDataset": "indic_legal_qa",
                            "sourceAttribution": "IndicLegalQA Dataset (CC BY 4.0 — secondary reference only)",
                            "sourceLicense": "CC BY 4.0",
                            "licenseStatus": "REVIEW_REQUIRED",
                            "corpusId": CORPUS_ACADEMIC,
                            "commercialUseAllowed": False,
                            "authorityType": "SECONDARY_QA_REFERENCE",
                            "verificationStatus": "SECONDARY_QA_REFERENCE_NOT_PRIMARY_AUTHORITY",
                            "score": round(min(score, 0.95), 3),
                            "retrievalMethod": "lexical_indic_legal_qa",
                        })
        scored.sort(key=lambda x: x["score"], reverse=True)
        trimmed = scored[:limit]
        return {"success": True, "corpusId": CORPUS_ACADEMIC, "retrievalMode": "LEXICAL_FALLBACK", "results": trimmed, "count": len(trimmed)}

    def evaluate_with_indic_qa(self, sample_size: int = 10) -> Dict[str, Any]:
        """Evaluates legal retrieval quality against a controlled sample of IndicLegalQA pairs."""
        repo_root = os.path.abspath(os.path.join(os.path.dirname(__file__), "..", "..", "..", ".."))
        qa_jsonl = os.path.join(repo_root, "data", "legal-corpus", "processed", "supreme-court-kb", "indic_legal_qa_records.jsonl")
        if not os.path.isfile(qa_jsonl):
            return {"status": "no_qa_records", "evaluated": 0, "results": []}

        samples: List[Dict[str, Any]] = []
        seen_cases = set()
        with open(qa_jsonl, "r", encoding="utf-8") as f:
            for line in f:
                if not line.strip():
                    continue
                rec = json.loads(line)
                cn = rec.get("caseName") or ""
                if cn and cn not in seen_cases:
                    samples.append(rec)
                    seen_cases.add(cn)
                if len(samples) >= sample_size:
                    break

        eval_rows = []
        judgment_hits = 0
        qa_hits = 0
        case_name_matches = 0
        for item in samples:
            q = item.get("question", "")
            expected_case = (item.get("caseName") or "").lower()
            j_res = self.search_judgments(query=q, limit=5)
            qa_res = self.search_legal_qa(query=q, limit=3)
            j_items = j_res.get("results", [])
            qa_items = qa_res.get("results", [])
            if j_items:
                judgment_hits += 1
            if qa_items:
                qa_hits += 1
            stem = expected_case.split(" v.")[0].split(" vs.")[0].strip()
            matched_case = any(
                stem and stem in (r.get("caseName") or "").lower()
                for r in [*j_items, *qa_items]
            )
            if matched_case:
                case_name_matches += 1
            eval_rows.append({
                "qaId": item.get("qaId"),
                "expectedCaseName": item.get("caseName"),
                "question": q,
                "judgmentRetrievalMode": j_res.get("retrievalMode"),
                "judgmentResultsCount": len(j_items),
                "qaResultsCount": len(qa_items),
                "topJudgmentCase": j_items[0].get("caseName") if j_items else None,
                "topQaCase": qa_items[0].get("caseName") if qa_items else None,
                "matchedExpectedCase": matched_case,
            })

        return {
            "status": "completed",
            "evaluatedCount": len(samples),
            "judgmentNonEmptyRate": round(judgment_hits / max(1, len(samples)), 3),
            "qaNonEmptyRate": round(qa_hits / max(1, len(samples)), 3),
            "expectedCaseMatchRate": round(case_name_matches / max(1, len(samples)), 3),
            "samples": eval_rows,
        }


default_judgment_retrieval_service = JudgmentRetrievalService()
