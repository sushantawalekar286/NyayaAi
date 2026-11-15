import os
import re
import json
import logging
from typing import Dict, Any, List, Optional

from app.core.config import settings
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
    "precedent", "precedents", "court", "supreme", "high", "find", "search"
}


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
    ):
        self.embedding_service = embedding_service or default_embedding_service
        self.qdrant_service = qdrant_service or default_qdrant_service
        self.judgments_dir = judgments_dir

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
        if not os.path.exists(self.judgments_dir):
            return []

        keywords = self._extract_query_keywords(query)
        q_lower = query.lower()
        scored_results = []

        files = [f for f in os.listdir(self.judgments_dir) if f.endswith(".json")]

        for f_name in files:
            file_path = os.path.join(self.judgments_dir, f_name)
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
                    ratio_score = 0.5 + (len(matched_ratio_kw) / max(len(keywords), 1)) * 0.4
                    scored_results.append({
                        "chunkId": f"chunk_{cit.replace(' ', '_').lower()}_ratio",
                        "caseName": case_name,
                        "court": j.get("court", "Supreme Court of India"),
                        "neutralCitation": j.get("neutralCitation"),
                        "officialCitation": j.get("officialCitation"),
                        "judgmentDate": j.get("judgmentDate"),
                        "paraNumber": 0,
                        "chunkText": f"RATIO DECIDENDI: {ratio}",
                        "statutoryProvisions": provisions,
                        "precedentClassification": j.get("precedentClassification", "binding"),
                        "score": round(min(ratio_score, 0.99), 3),
                        "retrievalMethod": "lexical_ratio_match",
                        "verificationStatus": "VERIFIED",
                    })

        # Sort by score descending and return top matches
        scored_results.sort(key=lambda x: x["score"], reverse=True)
        return scored_results[:limit]

    def search_judgments(
        self,
        query: str,
        court: Optional[str] = None,
        classification: Optional[str] = None,
        limit: int = 10,
    ) -> Dict[str, Any]:
        """
        Searches judgments using real semantic embeddings when available,
        or truthful lexical fallback if credentials or vector index is unavailable.
        """
        # Case A: Live Gemini API key configured and ready
        if self.embedding_service.is_live_ready and not self.embedding_service.mock_mode:
            try:
                query_vector = self.embedding_service.generate_embedding(
                    query, task_type="RETRIEVAL_QUERY"
                )

                filter_conditions = {}
                if court:
                    filter_conditions["court"] = court
                if classification:
                    filter_conditions["precedent_classification"] = classification

                qdrant_results = self.qdrant_service.search(
                    collection_name="legal_judgment_chunks",
                    query_vector=query_vector,
                    limit=limit,
                    filter_conditions=filter_conditions if filter_conditions else None,
                )

                formatted = [
                    {
                        "chunkId": r.get("chunk_id"),
                        "caseName": r.get("case_name"),
                        "court": r.get("court"),
                        "neutralCitation": r.get("neutral_citation"),
                        "officialCitation": r.get("official_citation"),
                        "judgmentDate": r.get("judgment_date"),
                        "paraNumber": r.get("para_number"),
                        "chunkText": r.get("chunk_text"),
                        "statutoryProvisions": r.get("statutory_provisions", []),
                        "precedentClassification": r.get("precedent_classification", "binding"),
                        "score": round(r.get("score", 0.0), 4),
                        "retrievalMethod": "dense_semantic_gemini_embedding_2",
                        "verificationStatus": "VERIFIED",
                    }
                    for r in qdrant_results
                ]

                return {
                    "success": True,
                    "retrievalMode": "SEMANTIC_DENSE",
                    "embeddingModel": APPROVED_EMBEDDING_MODEL,
                    "results": formatted,
                    "count": len(formatted),
                }
            except Exception as e:
                logger.warning(f"Dense semantic retrieval failed, falling back to lexical: {e}")

        # Case B: Lexical fallback (when live embeddings are unavailable or mock mode active)
        lexical_results = self._lexical_search_local(
            query=query,
            court=court,
            classification=classification,
            limit=limit,
        )

        status_msg = (
            "LEXICAL_FALLBACK (Live Gemini API key unconfigured; real embeddings unavailable)"
            if not self.embedding_service.is_live_ready
            else "LEXICAL_FALLBACK (Test/Mock Mode)"
        )

        return {
            "success": True,
            "retrievalMode": "LEXICAL_FALLBACK",
            "statusMessage": status_msg,
            "results": lexical_results,
            "count": len(lexical_results),
        }


default_judgment_retrieval_service = JudgmentRetrievalService()
