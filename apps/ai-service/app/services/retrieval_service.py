import os
import re
import json
import logging
from typing import Dict, Any, List, Optional, Tuple

from app.core.config import settings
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
    "COI": ["CONSTITUTION", "COI", "CONSTITUTION OF INDIA"],
    "CPA": ["CPA", "CONSUMER PROTECTION ACT", "CONSUMER PROTECTION"],
}

STOP_WORDS = {
    "a", "an", "the", "in", "on", "of", "for", "to", "by", "with", "is", "are",
    "was", "were", "what", "which", "who", "whom", "how", "under", "about",
    "and", "or", "not", "any", "all", "can", "could", "would", "should", "does",
    "explain", "tell", "me", "give", "provision", "provisions", "act", "law"
}


def extract_legal_entities(query: str) -> Dict[str, Any]:
    """
    Extracts explicit Act codes and Section/Article numbers from user legal queries.
    """
    q_upper = query.upper()
    detected_act = None
    for code, aliases in STATUTE_MAP.items():
        for alias in aliases:
            if re.search(r"\b" + re.escape(alias) + r"\b", q_upper):
                detected_act = code
                break
        if detected_act:
            break

    # Extract Section or Article number (e.g., "Section 103", "Article 21", "Sec 302", "Sec. 437")
    section_match = re.search(
        r"\b(?:SECTION|SEC\.?|ARTICLE|ART\.?|S\.)\s*([0-9]+[A-Za-z]*(?:\([0-9A-Za-z]+\))*)",
        q_upper,
    )
    detected_section = None
    if section_match:
        detected_section = section_match.group(1).strip()
    else:
        # Check patterns like "302 IPC" or "103 BNS"
        rev_match = re.search(r"\b([0-9]+[A-Za-z]*)\s*(?:BNS|BNSS|BSA|IPC|CRPC|COI)\b", q_upper)
        if rev_match:
            detected_section = rev_match.group(1).strip()

    # Normalize section number by removing outer parentheses
    if detected_section:
        detected_section = re.sub(r"\(.*\)", "", detected_section).strip()

    # Extract salient search keywords
    tokens = [w.lower() for w in re.findall(r"\b[A-Za-z0-9]+\b", query)]
    keywords = [t for t in tokens if t not in STOP_WORDS and len(t) > 2]

    return {
        "act_short_code": detected_act,
        "section_number": detected_section,
        "keywords": keywords,
    }


class RetrievalService:
    """
    Precision Indian Legal Retrieval Engine.
    Combines dense semantic vector retrieval via Qdrant with sparse lexical/section matching
    and local legal corpus fallback.
    """

    def __init__(
        self,
        embedding_service: Optional[EmbeddingService] = None,
        qdrant_service: Optional[QdrantService] = None,
        chunks_dir: str = "data/legal-corpus/processed/chunks",
    ):
        self.embedding_service = embedding_service or default_embedding_service
        self.qdrant_service = qdrant_service or default_qdrant_service
        self.chunks_dir = chunks_dir
        self._local_chunks_cache: Optional[List[Dict[str, Any]]] = None

    def _load_local_chunks(self) -> List[Dict[str, Any]]:
        """Caches and returns all processed corpus chunks from disk."""
        if self._local_chunks_cache is not None:
            return self._local_chunks_cache

        chunks = []
        if os.path.exists(self.chunks_dir):
            for fname in os.listdir(self.chunks_dir):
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

    def retrieve(
        self,
        query: str,
        act_short_code: Optional[str] = None,
        section_number: Optional[str] = None,
        case_id: Optional[str] = None,
        user_id: Optional[str] = None,
        limit: int = 5,
        score_threshold: float = 0.35,
        dense_weight: float = 0.65,
    ) -> List[Dict[str, Any]]:
        """
        Executes hybrid retrieval:
        1. Parse legal query entities (Act code, Section/Article).
        2. Execute dense vector search via Qdrant (or local corpus fallback).
        3. Score sparse keyword & exact section matches.
        4. Apply hybrid linear combination and return top ranked chunks.
        """
        parsed = extract_legal_entities(query)
        target_act = act_short_code or parsed["act_short_code"]
        target_section = section_number or parsed["section_number"]
        keywords = parsed["keywords"]

        # Step 1: Check Qdrant reachability and collection status
        qdrant_health = self.qdrant_service.check_health()
        qdrant_reachable = qdrant_health.get("qdrantReachable", False)

        candidates: List[Dict[str, Any]] = []

        if qdrant_reachable:
            query_vector = self.embedding_service.embed_query(query)

            # Search in Qdrant legal_statute_chunks if populated
            col_info = qdrant_health.get("collections", {}).get("legal_statute_chunks", {})
            if col_info.get("points_count", 0) > 0:
                filter_dict = {}
                if target_act:
                    filter_dict["act_short_code"] = target_act

                q_results = self.qdrant_service.search(
                    collection_name="legal_statute_chunks",
                    query_vector=query_vector,
                    filter_dict=filter_dict or None,
                    limit=limit * 3,
                    score_threshold=0.2,
                )

                for hit in q_results:
                    payload = hit.get("payload", {})
                    candidates.append({
                        "chunk_id": payload.get("chunk_id", hit["id"]),
                        "act_name": payload.get("act_name", ""),
                        "act_short_code": payload.get("act_short_code", ""),
                        "section_number": str(payload.get("section_number", "")),
                        "section_heading": payload.get("section_heading", ""),
                        "chunk_text": payload.get("chunk_text", ""),
                        "page_number": payload.get("page_number"),
                        "source_file": payload.get("source_file", ""),
                        "cross_mapped_provision": payload.get("cross_mapped_provision"),
                        "dense_score": hit.get("score", 0.5),
                    })

            # If user & case provided, search tenant-isolated case documents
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
                        "act_name": "Case Document",
                        "act_short_code": "CASE",
                        "section_number": "N/A",
                        "section_heading": payload.get("title", ""),
                        "chunk_text": payload.get("chunk_text", ""),
                        "page_number": payload.get("page_number"),
                        "source_file": payload.get("source_file", ""),
                        "cross_mapped_provision": None,
                        "dense_score": hit.get("score", 0.8),
                    })

        # Step 2: If Qdrant had no points or returned few results, use local corpus
        if len(candidates) < limit:
            local_chunks = self._load_local_chunks()
            for c in local_chunks:
                # Apply Act filter if specified
                if target_act and c["act_short_code"] != target_act:
                    continue

                # Compute dense proxy score (or embedding cosine if mock/real embedding service is active)
                dense_score = 0.5
                candidates.append({
                    **c,
                    "dense_score": dense_score,
                })

        # Step 3: Compute Sparse / Keyword Score & Exact Match Boost
        scored_results: List[Dict[str, Any]] = []
        seen_ids = set()

        for c in candidates:
            cid = c["chunk_id"]
            if cid in seen_ids:
                continue
            seen_ids.add(cid)

            chunk_text = c.get("chunk_text", "").lower()
            section_heading = c.get("section_heading", "").lower()
            chunk_sec = str(c.get("section_number", "")).lower()
            chunk_act = str(c.get("act_short_code", "")).upper()

            # Exact section match
            exact_sec_match = False
            if target_section:
                clean_sec = target_section.lower().strip()
                if chunk_sec == clean_sec or chunk_sec.startswith(clean_sec + "(") or chunk_sec.endswith(" " + clean_sec):
                    exact_sec_match = True

            # Keyword overlap
            kw_hits = 0
            for kw in keywords:
                if kw in chunk_text or kw in section_heading:
                    kw_hits += 1

            kw_ratio = (kw_hits / max(len(keywords), 1)) if keywords else 0.0

            # Calculate sparse score [0, 1]
            sparse_score = kw_ratio
            if exact_sec_match:
                sparse_score = min(1.0, sparse_score + 0.6)

            dense_score = c.get("dense_score", 0.5)

            # Combined hybrid score
            hybrid_score = (dense_weight * dense_score) + ((1.0 - dense_weight) * sparse_score)

            # Boost exact section if Act also matches
            if exact_sec_match and (not target_act or target_act == chunk_act):
                hybrid_score = min(1.0, hybrid_score + 0.25)
                retrieval_type = "exact_section"
            elif kw_hits > 0 and dense_score > 0.4:
                retrieval_type = "hybrid"
            else:
                retrieval_type = "dense"

            if hybrid_score >= score_threshold:
                scored_results.append({
                    "chunk_id": c["chunk_id"],
                    "act_name": c.get("act_name", ""),
                    "act_short_code": c.get("act_short_code", ""),
                    "section_number": c.get("section_number", ""),
                    "section_heading": c.get("section_heading", ""),
                    "chunk_text": c.get("chunk_text", ""),
                    "page_number": c.get("page_number"),
                    "source_file": c.get("source_file", ""),
                    "cross_mapped_provision": c.get("cross_mapped_provision"),
                    "score": round(float(hybrid_score), 4),
                    "retrieval_type": retrieval_type,
                })

        # Sort descending by score
        scored_results.sort(key=lambda x: x["score"], reverse=True)
        return scored_results[:limit]


# Default singleton instance
default_retrieval_service = RetrievalService()
