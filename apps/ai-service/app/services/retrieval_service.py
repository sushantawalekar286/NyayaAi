import os
import re
from pathlib import Path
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
from app.services.embedding_service import EmbeddingService, default_embedding_service
from app.services.qdrant_service import QdrantService, default_qdrant_service

logger = logging.getLogger("nyaya.retrieval")

# Known Indian statutory short codes
STATUTE_MAP = {
    "BNS": ["BNS", "BHARATIYA NYAYA SANHITA", "BHARATIYA NYAY SANHITA"],
    "BNSS": ["BNSS", "BHARATIYA NAGARIK SURAKSHA SANHITA", "BHARATIYA NAGRIK SURAKSHA SANHITA"],
    "BSA": ["BSA", "BHARATIYA SAKSHYA ADHINIYAM", "SAKSHYA ADHINIYAM"],
    "IPC": ["IPC", "INDIAN PENAL CODE"],
    "CRPC": ["CRPC", "CODE OF CRIMINAL PROCEDURE", "CRIMINAL PROCEDURE CODE"],
    "COI": ["CONSTITUTION OF INDIA", "CONSTITUTION", "COI"],
    "CPA": ["CONSUMER PROTECTION ACT", "CONSUMER PROTECTION", "CPA"],
}

STOP_WORDS = {
    "a", "an", "the", "in", "on", "of", "for", "to", "by", "with", "is", "are",
    "was", "were", "what", "which", "who", "whom", "how", "under", "about",
    "and", "or", "not", "any", "all", "can", "could", "would", "should", "does",
    "explain", "tell", "me", "give", "provision", "provisions", "act", "law",
    "section", "article", "sec", "art", "india", "bharatiya", "constitution",
    "sanhita", "adhiniyam", "code", "procedure", "penal", "sakshya", "suraksha",
    "nagarik", "nyaya", "difference", "between"
}


def extract_legal_entities(query: str) -> Dict[str, Any]:
    """
    Extracts explicit Act codes, Section/Article numbers, and multi-provision pairs
    (e.g., IPC 302 vs BNS 103) from user legal queries.
    """
    q_upper = query.upper()
    target_provisions = []

    # Pattern A: [Act] [Section/Article] [Number] e.g. "IPC Section 302", "BNS Section 103"
    for code, aliases in STATUTE_MAP.items():
        for alias in aliases:
            pattern_fwd = r'\b' + re.escape(alias) + r'\b\s*(?:SECTION|SEC\.?|ARTICLE|ART\.?|S\.)\s*([0-9]+[A-Za-z]*)'
            for m in re.finditer(pattern_fwd, q_upper):
                sec = m.group(1).strip()
                item = {"act_short_code": code, "section_number": sec}
                if item not in target_provisions:
                    target_provisions.append(item)

            # Pattern B: [Section/Article] [Number] of/in [Act] e.g. "Article 21 of the Constitution of India", "Section 103 of BNS"
            pattern_rev = r'\b(?:SECTION|SEC\.?|ARTICLE|ART\.?|S\.)\s*([0-9]+[A-Za-z]*)\s*(?:OF\s+(?:THE\s+)?)?\s*\b' + re.escape(alias) + r'\b'
            for m in re.finditer(pattern_rev, q_upper):
                sec = m.group(1).strip()
                item = {"act_short_code": code, "section_number": sec}
                if item not in target_provisions:
                    target_provisions.append(item)

    # Fallback single Act/Section detection if no compound pair matched
    detected_act = None
    if target_provisions:
        detected_act = target_provisions[0]["act_short_code"]
        detected_section = target_provisions[0]["section_number"]
    else:
        for code, aliases in STATUTE_MAP.items():
            for alias in aliases:
                if re.search(r"\b" + re.escape(alias) + r"\b", q_upper):
                    detected_act = code
                    break
            if detected_act:
                break

        section_match = re.search(
            r"\b(?:SECTION|SEC\.?|ARTICLE|ART\.?|S\.)\s*([0-9]+[A-Za-z]*(?:\([0-9A-Za-z]+\))*)",
            q_upper,
        )
        detected_section = None
        if section_match:
            detected_section = section_match.group(1).strip()
        else:
            rev_match = re.search(r"\b([0-9]+[A-Za-z]*)\s*(?:BNS|BNSS|BSA|IPC|CRPC|COI)\b", q_upper)
            if rev_match:
                detected_section = rev_match.group(1).strip()

        if detected_section:
            detected_section = re.sub(r"\(.*\)", "", detected_section).strip()
            if detected_act:
                target_provisions.append({"act_short_code": detected_act, "section_number": detected_section})

    tokens = [w.lower() for w in re.findall(r"\b[A-Za-z0-9]+\b", query)]
    keywords = [t for t in tokens if t not in STOP_WORDS and len(t) > 2]

    return {
        "act_short_code": detected_act,
        "section_number": detected_section,
        "target_provisions": target_provisions,
        "keywords": keywords,
    }


class RetrievalService:
    """
    Precision Indian Legal Retrieval Engine.
    Differentiates strictly between:
    1. Real dense semantic vector search via Qdrant (when credentials & points are active).
    2. Exact statutory section matching and keyword lexical lookups (from local verified corpus).
    Mock vectors are strictly quarantined and never represented as real semantic embeddings.
    """

    def __init__(
        self,
        embedding_service: Optional[EmbeddingService] = None,
        qdrant_service: Optional[QdrantService] = None,
        chunks_dir: str = "data/legal-corpus/processed/chunks",
    ):
        self.embedding_service = embedding_service or default_embedding_service
        self.qdrant_service = qdrant_service or default_qdrant_service
        chunks_path = Path(chunks_dir)
        if not chunks_path.is_absolute():
            repository_root = Path(__file__).resolve().parents[4]
            chunks_path = repository_root / chunks_path
        self.chunks_dir = str(chunks_path)
        self._local_chunks_cache: Optional[List[Dict[str, Any]]] = None

    def _load_local_chunks(self) -> List[Dict[str, Any]]:
        """Caches and returns all validated corpus chunks from disk."""
        if self._local_chunks_cache is not None:
            return self._local_chunks_cache

        chunks = []
        if os.path.exists(self.chunks_dir):
            for fname in sorted(os.listdir(self.chunks_dir)):
                if fname.endswith("_chunks.json"):
                    fpath = os.path.join(self.chunks_dir, fname)
                    try:
                        with open(fpath, "r", encoding="utf-8") as f:
                            data = json.load(f)
                            for c in data.get("chunks", []):
                                if c.get("chunk_text"):
                                    chunks.append({
                                        "chunk_id": c.get("chunk_id"),
                                        "source_id": data.get("source_id"),
                                        "act_name": data.get("act_name"),
                                        "act_short_code": c.get("act_short_code"),
                                        "section_number": str(c.get("section_number")),
                                        "section_heading": c.get("section_heading", ""),
                                        "chunk_text": c.get("chunk_text", ""),
                                        "page_number": c.get("page_number"),
                                        "source_file": c.get("source_file", fpath),
                                        "cross_mapped_provision": c.get("cross_mapped_provision"),
                                    })
                    except Exception as e:
                        logger.warning(f"Error loading {fpath}: {e}")

        self._local_chunks_cache = chunks
        return self._local_chunks_cache

    def _resolve_statute_collection(self, corpus_id: str) -> tuple[str, int, Dict[str, Any]]:
        primary = get_collection_for_corpus(corpus_id, "statutes")
        info = self.qdrant_service.inspect_collection(primary)
        pts = int(info.get("pointsCount") or 0)
        if info.get("exists") and info.get("isCompatible") and pts > 0:
            return primary, pts, info
        if corpus_id == CORPUS_COMMERCIAL:
            # Strict commercial isolation: never fall back to unreviewed legacy statute collection
            return primary, 0, info
        legacy = ACADEMIC_TO_LEGACY_FALLBACK.get(primary)
        if legacy:
            leg_info = self.qdrant_service.inspect_collection(legacy)
            leg_pts = int(leg_info.get("pointsCount") or 0)
            if leg_info.get("exists") and leg_info.get("isCompatible") and leg_pts > 0:
                return legacy, leg_pts, leg_info
        return primary, pts, info

    def retrieve(
        self,
        query: str,
        act_short_code: Optional[str] = None,
        section_number: Optional[str] = None,
        case_id: Optional[str] = None,
        user_id: Optional[str] = None,
        corpus_id: Optional[str] = None,
        limit: int = 5,
        score_threshold: float = 0.35,
        dense_weight: float = 0.65,
    ) -> List[Dict[str, Any]]:
        """
        Executes precision retrieval within the resolved corpus (`ACADEMIC_NON_COMMERCIAL` or `COMMERCIAL_ELIGIBLE`).
        In COMMERCIAL_ELIGIBLE mode, never falls back to academic collections or unreviewed local disk chunks.
        """
        active_corpus = get_active_corpus(corpus_id)
        parsed = extract_legal_entities(query)
        target_act = act_short_code or parsed["act_short_code"]
        target_section = section_number or parsed["section_number"]
        target_provisions = parsed.get("target_provisions", [])
        if act_short_code and section_number:
            target_provisions = [{"act_short_code": act_short_code, "section_number": section_number}]

        keywords = parsed["keywords"]

        # Check Qdrant reachability and resolved corpus collection status
        qdrant_health = self.qdrant_service.check_health()
        qdrant_reachable = qdrant_health.get("qdrantReachable", False)
        statute_col, col_points, col_info = self._resolve_statute_collection(active_corpus)
        collection_status = qdrant_health.get("collections", {}).get(statute_col, {
            "exists": col_info.get("exists"),
            "points_count": col_points,
            "compatible": col_info.get("isCompatible"),
            "status": col_info.get("status"),
        })
        is_mock_qdrant = (
            self.qdrant_service.mock_mode
            or os.getenv("NYAYA_MOCK_QDRANT") == "1"
        )
        collection_compatible = collection_status.get("compatible") is True or col_info.get("isCompatible") is True
        if is_mock_qdrant:
            collection_compatible = True

        semantic_search_status = qdrant_health.get("semanticSearchStatus", "not_verified")
        model_provenance_verified = qdrant_health.get("modelProvenanceVerified") is True
        if not qdrant_reachable:
            semantic_search_status = qdrant_health.get("semanticSearchStatus", "service_unavailable")
        elif is_mock_qdrant:
            semantic_search_status = "not_available_mock_vectors"
        elif qdrant_health.get("status") == "authentication_failed":
            semantic_search_status = "authentication_failed"
        elif not col_info.get("exists"):
            semantic_search_status = col_info.get("status", "collection_missing")
        elif not collection_compatible:
            semantic_search_status = col_info.get("status", "collection_incompatible")
        elif col_points == 0:
            semantic_search_status = "collection_uninitialized"
        elif statute_col in (qdrant_health.get("collections") or {}) and not model_provenance_verified:
            semantic_search_status = "embedding_model_provenance_unverified"
        elif not self.embedding_service.is_live_ready:
            semantic_search_status = "embedding_provider_unavailable"
        else:
            semantic_search_status = "operational" if model_provenance_verified else "not_verified_provider_probe_required"

        # Real semantic search is active only when credentials exist and resolved collection has points
        is_semantic_live = (
            self.embedding_service.is_live_ready and
            qdrant_reachable and
            collection_compatible and
            col_points > 0 and
            (is_mock_qdrant or statute_col not in (qdrant_health.get("collections") or {}) or model_provenance_verified)
        )

        candidates: List[Dict[str, Any]] = []

        # Branch A: Live Qdrant vector search or explicit mock test search
        if qdrant_reachable and (is_semantic_live or is_mock_qdrant):
            try:
                query_vector = self.embedding_service.embed_query(query)
                filter_dict: Dict[str, Any] = {}
                if target_act and not target_provisions:
                    filter_dict["act_short_code"] = target_act
                if active_corpus == CORPUS_COMMERCIAL:
                    filter_dict["corpus_id"] = CORPUS_COMMERCIAL
                    filter_dict["commercial_use_allowed"] = True

                if col_points > 0:
                    q_results = self.qdrant_service.search(
                        collection_name=statute_col,
                        query_vector=query_vector,
                        filter_dict=filter_dict or None,
                        limit=limit * 3,
                        score_threshold=0.2,
                    )
                    for hit in q_results:
                        payload = hit.get("payload", {})
                        lic_status = payload.get("license_status") or "REVIEW_REQUIRED"
                        if active_corpus == CORPUS_COMMERCIAL:
                            if payload.get("corpus_id") != CORPUS_COMMERCIAL or not payload.get("commercial_use_allowed") or lic_status not in COMMERCIAL_PERMITTED_LICENSE_STATUSES:
                                continue
                        candidates.append({
                            "chunk_id": payload.get("chunk_id", hit["id"]),
                            "source_id": payload.get("source_id"),
                            "document_id": payload.get("document_id"),
                            "act_name": payload.get("act_name", ""),
                            "act_short_code": payload.get("act_short_code", ""),
                            "section_number": str(payload.get("section_number", "")),
                            "section_heading": payload.get("section_heading", ""),
                            "chunk_text": payload.get("chunk_text", ""),
                            "page_number": payload.get("page_number"),
                            "source_file": payload.get("source_file", ""),
                            "source_authority": payload.get("source_authority") or payload.get("source_name"),
                            "source_url": payload.get("source_url"),
                            "corpus_id": payload.get("corpus_id") or active_corpus,
                            "license_status": lic_status,
                            "commercial_use_allowed": bool(payload.get("commercial_use_allowed", False)),
                            "effective_from": payload.get("effective_from"),
                            "effective_to": payload.get("effective_to"),
                            "validation_status": payload.get("validation_status", "VALIDATED"),
                            "cross_mapped_provision": payload.get("cross_mapped_provision"),
                            "dense_score": hit.get("score", 0.5),
                            "origin": "mock_qdrant_vector" if is_mock_qdrant else "qdrant_vector",
                        })

                # If tenant case documents search requested
                if case_id and user_id:
                    case_results = self.qdrant_service.search_with_tenant_isolation(
                        collection_name="case_document_chunks",
                        query_vector=query_vector,
                        owner_user_id=user_id,
                        case_id=case_id,
                        limit=limit,
                    )
                    for hit in case_results:
                        payload = hit.get("payload", {})
                        candidates.append({
                            "chunk_id": payload.get("chunk_id", hit["id"]),
                            "source_id": payload.get("source_id"),
                            "document_id": payload.get("document_id"),
                            "act_name": "Case Document",
                            "act_short_code": "CASE",
                            "section_number": "N/A",
                            "section_heading": payload.get("title", ""),
                            "chunk_text": payload.get("chunk_text", ""),
                            "page_number": payload.get("page_number"),
                            "source_file": payload.get("source_file", ""),
                            "corpus_id": active_corpus,
                            "license_status": "PRIVATE_CASE_DOCUMENT",
                            "commercial_use_allowed": False,
                            "cross_mapped_provision": None,
                            "dense_score": hit.get("score", 0.8),
                            "origin": "mock_qdrant_vector" if is_mock_qdrant else "qdrant_tenant_case",
                        })
                if not is_mock_qdrant:
                    semantic_search_status = "operational"
            except Exception as e:
                semantic_search_status = "semantic_search_failed"
                logger.warning(
                    "Vector search failed",
                    extra={"error_type": type(e).__name__, "status": qdrant_health.get("status")},
                )

        # Branch B (Academic/Dev Only): Lexical fallback from verified local corpus
        # Strictly disabled in COMMERCIAL_ELIGIBLE mode because local statute chunks carry REVIEW_REQUIRED provenance.
        if active_corpus != CORPUS_COMMERCIAL:
            local_chunks = self._load_local_chunks()
            target_acts = {p["act_short_code"] for p in target_provisions} if target_provisions else ({target_act} if target_act else set())

            for c in local_chunks:
                c_act = (c.get("act_short_code") or "").upper()
                c_sec = str(c.get("section_number") or "").strip()

                is_exact_target = any(
                    p["act_short_code"] == c_act and p["section_number"] == c_sec
                    for p in target_provisions
                )

                if is_exact_target:
                    candidates.append({
                        **c,
                        "corpus_id": CORPUS_ACADEMIC,
                        "license_status": "REVIEW_REQUIRED",
                        "commercial_use_allowed": False,
                        "dense_score": 0.0,
                        "origin": "local_lexical_exact",
                    })
                elif not target_acts or c_act in target_acts:
                    candidates.append({
                        **c,
                        "corpus_id": CORPUS_ACADEMIC,
                        "license_status": "REVIEW_REQUIRED",
                        "commercial_use_allowed": False,
                        "dense_score": 0.0,
                        "origin": "local_lexical_corpus",
                    })

        # Score candidates
        scored_results: List[Dict[str, Any]] = []
        seen_ids = {}

        for c in candidates:
            identity = (
                c.get("source_id") or c.get("document_id") or c.get("source_file") or "",
                c.get("act_short_code", ""),
                str(c.get("section_number", "")),
                c["chunk_id"],
            )
            duplicate_index = seen_ids.get(identity)

            chunk_text = (c.get("chunk_text") or "").lower()
            section_heading = (c.get("section_heading") or "").lower()
            chunk_sec = str(c.get("section_number") or "").strip().lower()
            chunk_act = str(c.get("act_short_code") or "").strip().upper()

            # Check if this chunk is an exact match for one of the target provisions
            exact_sec_match = False
            if target_provisions:
                for p in target_provisions:
                    p_act = p["act_short_code"].upper()
                    p_sec = p["section_number"].strip().lower()
                    if chunk_act == p_act and (chunk_sec == p_sec or chunk_sec.startswith(p_sec + "(") or chunk_sec.endswith(" " + p_sec)):
                        exact_sec_match = True
                        break
            elif target_section:
                clean_sec = target_section.lower().strip()
                if (not target_act or chunk_act == target_act.upper()) and (chunk_sec == clean_sec or chunk_sec.startswith(clean_sec + "(")):
                    exact_sec_match = True

            kw_hits = 0
            for kw in keywords:
                if kw in chunk_text or kw in section_heading:
                    kw_hits += 1

            kw_ratio = (kw_hits / max(len(keywords), 1)) if keywords else 0.0
            sparse_score = kw_ratio

            is_mock_vector_origin = c.get("origin") == "mock_qdrant_vector"
            is_vector_origin = c.get("origin") in (
                "qdrant_vector",
                "qdrant_tenant_case",
                "mock_qdrant_vector",
            )
            dense_score = c.get("dense_score", 0.0)

            if is_vector_origin:
                hybrid_score = (dense_weight * dense_score) + ((1.0 - dense_weight) * sparse_score)
                if is_mock_vector_origin:
                    retrieval_type = "mock_vector_test_only"
                elif exact_sec_match:
                    hybrid_score = min(1.0, hybrid_score + 0.35)
                    retrieval_type = "hybrid_exact_section"
                elif dense_score > 0.4 and kw_hits > 0:
                    retrieval_type = "hybrid_vector_lexical"
                else:
                    retrieval_type = "dense_semantic"
            else:
                # Strictly Lexical Scoring (No fake dense score claimed)
                if exact_sec_match:
                    # Guaranteed top placement for exact statutory section match (0.95 - 1.0)
                    hybrid_score = round(0.95 + (0.05 * kw_ratio), 4)
                    retrieval_type = "lexical_exact_section"
                else:
                    hybrid_score = round(min(0.70, kw_ratio * 0.70), 4)
                    retrieval_type = "lexical_keyword"

            if hybrid_score >= score_threshold:
                result = {
                    "chunk_id": c["chunk_id"],
                    "source_id": c.get("source_id"),
                    "act_name": c.get("act_name", ""),
                    "act_short_code": c.get("act_short_code", ""),
                    "section_number": c.get("section_number", ""),
                    "section_heading": c.get("section_heading", ""),
                    "chunk_text": c.get("chunk_text", ""),
                    "page_number": c.get("page_number"),
                    "source_file": c.get("source_file", ""),
                    "effective_from": c.get("effective_from"),
                    "effective_to": c.get("effective_to"),
                    "validation_status": c.get("validation_status", "VALIDATED"),
                    "cross_mapped_provision": c.get("cross_mapped_provision"),
                    "score": round(float(hybrid_score), 4),
                    "retrieval_type": retrieval_type,
                    "origin": c.get("origin"),
                    "is_semantic_vector": is_vector_origin and not is_mock_vector_origin,
                    "semantic_search_status": semantic_search_status,
                }
                if duplicate_index is not None:
                    if hybrid_score > scored_results[duplicate_index]["score"]:
                        scored_results[duplicate_index] = result
                    continue
                seen_ids[identity] = len(scored_results)
                scored_results.append(result)

        scored_results.sort(key=lambda x: x["score"], reverse=True)
        return scored_results[:limit]


# Default singleton instance
default_retrieval_service = RetrievalService()
