import logging
from typing import Optional, Dict, Any
from fastapi import APIRouter, Header, HTTPException, status

from app.core.config import settings
from app.schemas.document_rag import (
    DocumentIndexRequest,
    DocumentIndexResponse,
    DocumentChatGenerateRequest,
    DocumentChatGenerateResponse,
)
from app.services.document_indexer import default_document_indexer
from app.services.document_rag_service import default_document_rag_service

logger = logging.getLogger("nyaya.api.document_rag")
router = APIRouter(tags=["Internal Document RAG & Chat"])


def _verify_internal_secret(
    x_ai_service_secret: Optional[str] = Header(None, alias="X-AI-Service-Secret")
):
    """Validates server-to-server internal secret."""
    expected = settings.AI_SERVICE_SECRET or "nyaya-ai-local-dev-secret"
    if x_ai_service_secret != expected:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Unauthorized internal AI service request.",
        )


@router.post("/internal/documents/index", response_model=DocumentIndexResponse)
async def index_document_endpoint(
    payload: DocumentIndexRequest,
    x_ai_service_secret: Optional[str] = Header(None, alias="X-AI-Service-Secret"),
):
    """
    Internal indexing endpoint: embeds segments and upserts them into Qdrant case_document_chunks.
    """
    _verify_internal_secret(x_ai_service_secret)
    try:
        res = default_document_indexer.index_document(payload)
        return res
    except Exception as e:
        logger.error(f"Document indexing failed: {e}")
        raise HTTPException(
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
            detail=f"Document indexing error: {str(e)}",
        )


@router.post("/internal/documents/delete-index")
async def delete_document_index_endpoint(
    payload: Dict[str, Any],
    x_ai_service_secret: Optional[str] = Header(None, alias="X-AI-Service-Secret"),
):
    """
    Internal cleanup endpoint: purges points for documentId from Qdrant case_document_chunks.
    """
    _verify_internal_secret(x_ai_service_secret)
    doc_id = payload.get("documentId")
    if not doc_id:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Missing documentId in delete request",
        )
    owner_id = payload.get("ownerUserId")
    deleted = default_document_indexer.delete_document_points(doc_id, owner_id)
    return {"success": deleted, "documentId": str(doc_id)}


@router.post("/internal/documents/chat/generate", response_model=DocumentChatGenerateResponse)
async def generate_document_chat_endpoint(
    payload: DocumentChatGenerateRequest,
    x_ai_service_secret: Optional[str] = Header(None, alias="X-AI-Service-Secret"),
):
    """
    Internal RAG endpoint: generates answer grounded in selected user documents with source citations.
    """
    _verify_internal_secret(x_ai_service_secret)
    try:
        res = default_document_rag_service.generate_answer(payload)
        return res
    except Exception as e:
        logger.error(f"Document RAG generation failed: {e}")
        raise HTTPException(
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
            detail=f"Document RAG error: {str(e)}",
        )
