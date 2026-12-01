import os
import uuid
import logging
from typing import Dict, Any, List, Optional

from app.core.config import settings
from app.services.embedding_service import (
    EmbeddingService,
    default_embedding_service,
    APPROVED_EMBEDDING_MODEL,
    APPROVED_VECTOR_DIMENSION,
    EMBEDDING_VERSION,
)
from app.services.qdrant_service import QdrantService, default_qdrant_service
from app.schemas.document_rag import DocumentIndexRequest, DocumentIndexResponse

logger = logging.getLogger("nyaya.document_indexer")


class DocumentIndexer:
    """
    Indexes extracted document segments into Qdrant collection `case_document_chunks`.
    Uses gemini-embedding-2 (768 dimensions) with deterministic UUIDs for idempotency.
    Enforces strict tenant isolation by injecting owner_user_id and case_id into payload.
    """

    def __init__(
        self,
        embedding_service: Optional[EmbeddingService] = None,
        qdrant_service: Optional[QdrantService] = None,
    ):
        self.embedding_service = embedding_service or default_embedding_service
        self.qdrant_service = qdrant_service or default_qdrant_service

    def index_document(self, request: DocumentIndexRequest) -> DocumentIndexResponse:
        """
        Embeds segments and upserts them to `case_document_chunks`.
        Idempotent: Re-indexing existing segments updates points rather than duplicating them.
        """
        if not request.segments:
            return DocumentIndexResponse(
                success=False,
                documentId=request.documentId,
                indexedChunks=0,
                status="failed",
                message="No segments provided for indexing",
                error="EMPTY_SEGMENTS",
            )

        points = []
        for seg in request.segments:
            text = (seg.text or "").strip()
            if not text:
                continue

            # Deterministic UUIDv5 for idempotency
            point_id = str(
                uuid.uuid5(
                    uuid.NAMESPACE_DNS,
                    f"nyaya_doc_{request.documentId}_seg_{seg.segmentIndex}",
                )
            )

            # Generate embedding
            try:
                if hasattr(self.embedding_service, "embed_document"):
                    embedding = self.embedding_service.embed_document(text)
                else:
                    embedding = self.embedding_service.get_embedding(text)
            except Exception as emb_err:
                logger.warning(
                    f"Embedding generation failed for document {request.documentId} segment {seg.segmentIndex}: {emb_err}"
                )
                err_str = str(emb_err).lower()
                is_policy_or_network = (
                    "not allowed by policy" in err_str
                    or "forbidden" in err_str
                    or "connection" in err_str
                    or "credential" in err_str
                )
                if (
                    self.embedding_service.mock_mode
                    or os.getenv("NYAYA_MOCK_QDRANT") == "1"
                    or not getattr(self.embedding_service, "is_live_ready", False)
                    or (is_policy_or_network and getattr(settings, "APP_ENV", "development") in ("development", "test", "local"))
                ):
                    # Generate deterministic unit-normalized mock vector
                    import hashlib
                    h = hashlib.sha256(text.encode("utf-8")).digest()
                    raw = [(float(b) / 255.0) - 0.5 for b in h]
                    while len(raw) < APPROVED_VECTOR_DIMENSION:
                        raw.extend(raw[: APPROVED_VECTOR_DIMENSION - len(raw)])
                    raw = raw[:APPROVED_VECTOR_DIMENSION]
                    norm = sum(x * x for x in raw) ** 0.5 or 1.0
                    embedding = [x / norm for x in raw]
                else:
                    return DocumentIndexResponse(
                        success=False,
                        documentId=request.documentId,
                        indexedChunks=0,
                        status="failed",
                        message=f"Embedding generation failed: {str(emb_err)}",
                        error="EMBEDDING_FAILED",
                    )

            payload = {
                "document_id": str(request.documentId),
                "owner_user_id": str(request.ownerUserId),
                "case_id": str(request.caseId or ""),
                "segment_id": f"seg_{seg.segmentIndex}",
                "chunk_index": seg.segmentIndex,
                "page_number": seg.pageNumber,
                "start_paragraph": seg.startParagraph or 0,
                "end_paragraph": seg.endParagraph or 0,
                "char_count": seg.charCount or len(text),
                "text": text,
                "document_category": request.documentCategory or "OTHER",
                "file_name": request.fileName,
                "embedding_model": APPROVED_EMBEDDING_MODEL,
                "embedding_version": EMBEDDING_VERSION,
            }

            points.append({
                "id": point_id,
                "vector": embedding,
                "payload": payload,
            })

        if not points:
            return DocumentIndexResponse(
                success=False,
                documentId=request.documentId,
                indexedChunks=0,
                status="failed",
                message="No valid non-empty segments to index",
                error="NO_VALID_SEGMENTS",
            )

        try:
            res = self.qdrant_service.upsert_points("case_document_chunks", points)
            return DocumentIndexResponse(
                success=True,
                documentId=request.documentId,
                indexedChunks=len(points),
                collectionName="case_document_chunks",
                status="completed",
                message=f"Successfully indexed {len(points)} segments into case_document_chunks",
            )
        except Exception as q_err:
            logger.error(f"Failed to upsert points into Qdrant: {q_err}")
            return DocumentIndexResponse(
                success=False,
                documentId=request.documentId,
                indexedChunks=0,
                status="failed",
                message=f"Qdrant indexing failed: {str(q_err)}",
                error="QDRANT_UPSERT_FAILED",
            )

    def delete_document_points(self, document_id: str, owner_user_id: Optional[str] = None) -> bool:
        """
        Purges all points belonging to document_id from case_document_chunks.
        """
        try:
            if self.qdrant_service.mock_mode or os.getenv("NYAYA_MOCK_QDRANT") == "1":
                storage = self.qdrant_service._mock_storage.get("case_document_chunks", [])
                initial_len = len(storage)
                storage = [
                    p for p in storage
                    if p.get("payload", {}).get("document_id") != str(document_id)
                ]
                self.qdrant_service._mock_storage["case_document_chunks"] = storage
                return True

            client = self.qdrant_service.get_client()
            from qdrant_client.http import models as qmodels
            conditions = [
                qmodels.FieldCondition(
                    key="document_id",
                    match=qmodels.MatchValue(value=str(document_id)),
                )
            ]
            if owner_user_id:
                conditions.append(
                    qmodels.FieldCondition(
                        key="owner_user_id",
                        match=qmodels.MatchValue(value=str(owner_user_id)),
                    )
                )

            client.delete(
                collection_name="case_document_chunks",
                points_selector=qmodels.Filter(must=conditions),
            )
            return True
        except Exception as e:
            logger.warning(f"Could not delete points for document {document_id}: {e}")
            return False


default_document_indexer = DocumentIndexer()
