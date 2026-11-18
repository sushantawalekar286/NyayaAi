from typing import Optional
from fastapi import APIRouter, Header, HTTPException, status
from fastapi.responses import StreamingResponse
from app.core.config import settings
from app.schemas.chat import (
    ChatGenerateRequest,
    ChatGenerateResponse,
    LegalSearchRequest,
)
from app.services.rag_service import default_rag_service
from app.services.retrieval_service import default_retrieval_service
from app.services.qdrant_service import default_qdrant_service

router = APIRouter(tags=["Internal Legal Intelligence & RAG"])


def _verify_internal_secret(x_ai_service_secret: Optional[str] = Header(None, alias="X-AI-Service-Secret")):
    """Validates server-to-server internal secret."""
    if settings.AI_SERVICE_SECRET and x_ai_service_secret != settings.AI_SERVICE_SECRET:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Unauthorized: Invalid internal AI service secret",
        )


@router.post("/internal/chat/generate", response_model=ChatGenerateResponse)
def generate_chat_response(
    payload: ChatGenerateRequest,
    x_ai_service_secret: Optional[str] = Header(None, alias="X-AI-Service-Secret"),
):
    """
    Internal RAG endpoint invoked by Node.js Gateway (docs/api-contracts.md Section 3.1).
    Synthesizes Indian statutory intelligence grounded in retrieved sources.
    """
    _verify_internal_secret(x_ai_service_secret)

    history_dicts = [{"sender": h.sender, "content": h.content} for h in (payload.history or [])]

    result = default_rag_service.generate_legal_answer(
        query=payload.userMessage,
        user_id=payload.userId,
        case_id=payload.caseId,
        history=history_dicts,
    )
    return result


@router.post("/internal/chat/stream")
async def stream_chat_response(
    payload: ChatGenerateRequest,
    x_ai_service_secret: Optional[str] = Header(None, alias="X-AI-Service-Secret"),
):
    """
    Streaming RAG endpoint returning Server-Sent Events.
    Yields incremental tokens, grounded sources, and status events.
    """
    _verify_internal_secret(x_ai_service_secret)

    history_dicts = [{"sender": h.sender, "content": h.content} for h in (payload.history or [])]

    return StreamingResponse(
        default_rag_service.stream_legal_answer(
            query=payload.userMessage,
            user_id=payload.userId,
            case_id=payload.caseId,
            history=history_dicts,
        ),
        media_type="text/event-stream",
    )


@router.post("/internal/legal/answer", response_model=ChatGenerateResponse)
def answer_legal_query(
    payload: ChatGenerateRequest,
    x_ai_service_secret: Optional[str] = Header(None, alias="X-AI-Service-Secret"),
):
    """Alias for /internal/chat/generate."""
    return generate_chat_response(payload, x_ai_service_secret)


@router.post("/internal/legal/search")
def search_legal_corpus(
    payload: LegalSearchRequest,
    x_ai_service_secret: Optional[str] = Header(None, alias="X-AI-Service-Secret"),
):
    """
    Internal hybrid search endpoint over Indian legal statutes and private case documents.
    """
    _verify_internal_secret(x_ai_service_secret)

    results = default_retrieval_service.retrieve(
        query=payload.query,
        act_short_code=payload.actShortCode,
        section_number=payload.sectionNumber,
        case_id=payload.caseId,
        user_id=payload.userId,
        limit=payload.limit,
        score_threshold=payload.scoreThreshold,
    )

    return {
        "success": True,
        "data": {
            "query": payload.query,
            "results": results,
            "count": len(results),
        },
    }


@router.get("/internal/qdrant/health")
def get_qdrant_health(
    x_ai_service_secret: Optional[str] = Header(None, alias="X-AI-Service-Secret"),
):
    """
    Internal diagnostic probe for Qdrant vector database readiness and collection counts.
    """
    _verify_internal_secret(x_ai_service_secret)
    health = default_qdrant_service.check_health()
    return {
        "success": True,
        "data": health,
    }
