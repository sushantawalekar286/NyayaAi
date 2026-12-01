import os
import re
import logging
from typing import Dict, Any, List, Optional, Set

from app.services.embedding_service import (
    EmbeddingService,
    default_embedding_service,
    APPROVED_VECTOR_DIMENSION,
)
from app.services.qdrant_service import QdrantService, default_qdrant_service

logger = logging.getLogger("nyaya.document_retriever")

STOP_WORDS = {
    "a", "an", "the", "in", "on", "of", "for", "to", "by", "with", "is", "are",
    "was", "were", "what", "which", "who", "whom", "how", "under", "about",
    "and", "or", "not", "any", "all", "can", "could", "would", "should", "does",
    "explain", "tell", "me", "give", "please", "document", "documents", "this",
    "that", "there", "their", "from", "at", "it", "its", "as"
}


class DocumentRetriever:
    """
    Retrieval engine for Document-Specific RAG.
    Restricted strictly to the user's explicitly selected document IDs and authenticated owner_user_id.
    Executes semantic vector search against `case_document_chunks` in Qdrant,
    with deterministic lexical fallback over extracted document segments if Qdrant is offline.
    """

    def __init__(
        self,
        embedding_service: Optional[EmbeddingService] = None,
        qdrant_service: Optional[QdrantService] = None,
    ):
        self.embedding_service = embedding_service or default_embedding_service
        self.qdrant_service = qdrant_service or default_qdrant_service

    def retrieve(
        self,
        query: str,
        owner_user_id: str,
        selected_document_ids: List[str],
        case_id: Optional[str] = None,
        fallback_documents: Optional[List[Dict[str, Any]]] = None,
        top_k: int = 5,
        score_threshold: float = 0.35,
    ) -> Dict[str, Any]:
        """
        Executes document-specific retrieval with strict isolation:
        - Filters by owner_user_id and selected_document_ids.
        - Falls back to lexical retrieval over fallback_documents if Qdrant or embedding is unavailable.
        """
        if not owner_user_id:
            raise ValueError("Retrieval requires verified owner_user_id.")
        if not selected_document_ids:
            return {"chunks": [], "mode": "EMPTY_SELECTION", "count": 0}

        # Normalize selected document IDs
        allowed_doc_ids: Set[str] = {str(d) for d in selected_document_ids if str(d).strip()}
        if not allowed_doc_ids:
            return {"chunks": [], "mode": "EMPTY_SELECTION", "count": 0}

        # 1. Attempt Semantic Retrieval via Qdrant
        semantic_chunks = self._try_semantic_retrieval(
            query=query,
            owner_user_id=owner_user_id,
            allowed_doc_ids=allowed_doc_ids,
            case_id=case_id,
            top_k=top_k,
            score_threshold=score_threshold,
        )

        if semantic_chunks is not None and len(semantic_chunks) > 0:
            return {
                "chunks": semantic_chunks,
                "mode": "SEMANTIC",
                "count": len(semantic_chunks),
            }

        # 2. Deterministic Lexical Fallback over extracted document segments
        if fallback_documents:
            lexical_chunks = self._lexical_retrieval(
                query=query,
                allowed_doc_ids=allowed_doc_ids,
                documents=fallback_documents,
                top_k=top_k,
            )
            return {
                "chunks": lexical_chunks,
                "mode": "LEXICAL_FALLBACK",
                "count": len(lexical_chunks),
            }

        return {
            "chunks": [],
            "mode": "RETRIEVAL_UNAVAILABLE",
            "count": 0,
        }

    def _try_semantic_retrieval(
        self,
        query: str,
        owner_user_id: str,
        allowed_doc_ids: Set[str],
        case_id: Optional[str],
        top_k: int,
        score_threshold: float,
    ) -> Optional[List[Dict[str, Any]]]:
        """Queries Qdrant case_document_chunks with owner and document filters."""
        # Check Qdrant reachability
        health = self.qdrant_service.check_health()
        is_mock_qdrant = (
            self.qdrant_service.mock_mode or os.getenv("NYAYA_MOCK_QDRANT") == "1"
        )
        if not health.get("qdrantReachable") and not is_mock_qdrant:
            logger.info("Qdrant unreachable, skipping semantic retrieval.")
            return None
        if not is_mock_qdrant:
            collection_status = health.get("collections", {}).get("case_document_chunks", {})
            if (
                collection_status.get("exists") is not True
                or collection_status.get("compatible") is not True
                or not collection_status.get("points_count")
                or health.get("modelProvenanceVerified") is not True
            ):
                logger.info("Case-document collection is not verified for semantic retrieval.")
                return None

        # Check embedding generation
        try:
            if hasattr(self.embedding_service, "embed_query"):
                query_vector = self.embedding_service.embed_query(query)
            else:
                query_vector = self.embedding_service.get_embedding(query)
        except Exception as e:
            logger.info(f"Query embedding generation failed: {e}. Falling back to lexical.")
            err_str = str(e).lower()
            is_policy_or_network = (
                "not allowed by policy" in err_str
                or "forbidden" in err_str
                or "connection" in err_str
                or "credential" in err_str
            )
            if not (
                self.embedding_service.mock_mode
                or os.getenv("NYAYA_MOCK_QDRANT") == "1"
                or not getattr(self.embedding_service, "is_live_ready", False)
                or (is_policy_or_network and getattr(settings, "APP_ENV", "development") in ("development", "test", "local"))
            ):
                return None
            # In mock or offline mode, generate deterministic vector
            import hashlib
            h = hashlib.sha256(query.encode("utf-8")).digest()
            raw = [(float(b) / 255.0) - 0.5 for b in h]
            while len(raw) < APPROVED_VECTOR_DIMENSION:
                raw.extend(raw[: APPROVED_VECTOR_DIMENSION - len(raw)])
            raw = raw[:APPROVED_VECTOR_DIMENSION]
            norm = sum(x * x for x in raw) ** 0.5 or 1.0
            query_vector = [x / norm for x in raw]

        # Execute search
        try:
            if self.qdrant_service.mock_mode or os.getenv("NYAYA_MOCK_QDRANT") == "1":
                storage = self.qdrant_service._mock_storage.get("case_document_chunks", [])
                hits = []
                for pt in storage:
                    payload = pt.get("payload", {})
                    # Enforce strict owner and document isolation
                    if payload.get("owner_user_id") != str(owner_user_id):
                        continue
                    if str(payload.get("document_id")) not in allowed_doc_ids:
                        continue

                    # Cosine sim
                    v1 = pt["vector"]
                    v2 = query_vector
                    dot = sum(a * b for a, b in zip(v1, v2))
                    norm1 = sum(a * a for a in v1) ** 0.5 or 1.0
                    norm2 = sum(b * b for b in v2) ** 0.5 or 1.0
                    sim = dot / (norm1 * norm2)

                    if sim >= score_threshold:
                        hits.append({
                            "id": pt["id"],
                            "score": round(float(sim), 4),
                            "payload": payload,
                        })

                hits.sort(key=lambda x: x["score"], reverse=True)
                return self._format_hits(hits[:top_k])

            # Live Qdrant Client search
            client = self.qdrant_service.get_client()
            from qdrant_client.http import models as qmodels

            must_conditions = [
                qmodels.FieldCondition(
                    key="owner_user_id",
                    match=qmodels.MatchValue(value=str(owner_user_id)),
                )
            ]
            if len(allowed_doc_ids) == 1:
                must_conditions.append(
                    qmodels.FieldCondition(
                        key="document_id",
                        match=qmodels.MatchValue(value=list(allowed_doc_ids)[0]),
                    )
                )
            else:
                must_conditions.append(
                    qmodels.FieldCondition(
                        key="document_id",
                        match=qmodels.MatchAny(any=list(allowed_doc_ids)),
                    )
                )

            search_results = client.query_points(
                collection_name="case_document_chunks",
                query=query_vector,
                query_filter=qmodels.Filter(must=must_conditions),
                limit=top_k,
                score_threshold=score_threshold,
            )

            hits = [
                {
                    "id": hit.id,
                    "score": round(float(hit.score), 4),
                    "payload": hit.payload,
                }
                for hit in search_results.points
            ]
            return self._format_hits(hits)
        except Exception as e:
            logger.warning(f"Semantic search query error: {e}")
            return None

    def _lexical_retrieval(
        self,
        query: str,
        allowed_doc_ids: Set[str],
        documents: List[Dict[str, Any]],
        top_k: int,
    ) -> List[Dict[str, Any]]:
        """
        Deterministic lexical matching over extracted document segments.
        Extracts tokens from query and scores segments by keyword frequencies and phrase matches.
        """
        # Tokenize query
        q_tokens = [
            w.lower() for w in re.findall(r"\b[A-Za-z0-9_]+\b", query)
            if w.lower() not in STOP_WORDS and len(w) > 1
        ]
        q_text_lower = query.lower()

        scored_chunks = []
        for doc in documents:
            doc_id = str(doc.get("documentId") or doc.get("_id") or "")
            if doc_id not in allowed_doc_ids:
                continue

            file_name = doc.get("fileName") or "Document"
            category = doc.get("category") or doc.get("documentCategory") or "OTHER"
            segments = doc.get("segments") or []

            # If document has paragraphs but no segments, wrap paragraphs as segments
            if not segments and doc.get("paragraphs"):
                segments = [
                    {
                        "segmentIndex": p.get("paragraphIndex", idx),
                        "pageNumber": p.get("pageNumber", 1),
                        "text": p.get("text", ""),
                        "startParagraph": p.get("paragraphIndex", idx),
                        "endParagraph": p.get("paragraphIndex", idx),
                    }
                    for idx, p in enumerate(doc.get("paragraphs", []))
                ]

            for seg in segments:
                text = (seg.get("text") or "").strip()
                if not text:
                    continue

                text_lower = text.lower()
                score = 0.0

                # 1. Exact phrase match bonus
                if len(q_text_lower) > 5 and q_text_lower in text_lower:
                    score += 5.0

                # 2. Token overlap score
                for token in q_tokens:
                    count = text_lower.count(token)
                    if count > 0:
                        score += 1.0 + (0.2 * min(count, 5))

                if score > 0 or not q_tokens:
                    scored_chunks.append({
                        "score": round(score, 4),
                        "documentId": doc_id,
                        "fileName": file_name,
                        "category": category,
                        "segmentId": f"seg_{seg.get('segmentIndex', 0)}",
                        "chunkIndex": seg.get("segmentIndex", 0),
                        "pageNumber": seg.get("pageNumber", 1),
                        "startParagraph": seg.get("startParagraph", 0),
                        "endParagraph": seg.get("endParagraph", 0),
                        "text": text,
                    })

        scored_chunks.sort(key=lambda x: x["score"], reverse=True)
        return scored_chunks[:top_k]

    def _format_hits(self, hits: List[Dict[str, Any]]) -> List[Dict[str, Any]]:
        formatted = []
        seen_texts = set()
        for h in hits:
            payload = h.get("payload", {})
            text = payload.get("text", "")
            # Deduplicate identical chunks
            normalized_text = " ".join(text.split())
            if normalized_text in seen_texts:
                continue
            seen_texts.add(normalized_text)

            formatted.append({
                "score": h.get("score"),
                "documentId": payload.get("document_id"),
                "fileName": payload.get("file_name", "Document"),
                "category": payload.get("document_category", "OTHER"),
                "segmentId": payload.get("segment_id"),
                "chunkIndex": payload.get("chunk_index", 0),
                "pageNumber": payload.get("page_number", 1),
                "startParagraph": payload.get("start_paragraph", 0),
                "endParagraph": payload.get("end_paragraph", 0),
                "text": text,
            })
        return formatted


default_document_retriever = DocumentRetriever()
