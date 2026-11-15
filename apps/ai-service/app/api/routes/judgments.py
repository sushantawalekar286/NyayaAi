from typing import Optional
from fastapi import APIRouter, Header, HTTPException, status
from app.core.config import settings
from app.schemas.judgments import (
    JudgmentSearchRequest,
    JudgmentSearchResponse,
    PrecedentFinderRequest,
    PrecedentFinderResponse,
)
from app.services.judgment_retrieval_service import default_judgment_retrieval_service
from app.services.precedent_finder_service import default_precedent_finder_service

router = APIRouter(tags=["Internal Case Law & Precedent Analytics"])


def _verify_internal_secret(x_ai_service_secret: Optional[str] = Header(None, alias="X-AI-Service-Secret")):
    """Validates server-to-server internal secret."""
    if settings.AI_SERVICE_SECRET and x_ai_service_secret != settings.AI_SERVICE_SECRET:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Unauthorized: Invalid internal AI service secret",
        )


@router.post("/internal/judgments/search", response_model=JudgmentSearchResponse)
def search_judgments_internal(
    payload: JudgmentSearchRequest,
    x_ai_service_secret: Optional[str] = Header(None, alias="X-AI-Service-Secret"),
):
    """
    Internal judgment retrieval endpoint for Node.js API Gateway.
    Performs dense vector retrieval against legal_judgment_chunks if live embeddings ready,
    or falls back cleanly to local corpus lexical precision matching.
    """
    _verify_internal_secret(x_ai_service_secret)

    result = default_judgment_retrieval_service.search_judgments(
        query=payload.query,
        court=payload.court,
        classification=payload.classification,
        limit=payload.limit,
    )
    return result


@router.post("/internal/judgments/precedent-finder", response_model=PrecedentFinderResponse)
def find_precedents_internal(
    payload: PrecedentFinderRequest,
    x_ai_service_secret: Optional[str] = Header(None, alias="X-AI-Service-Secret"),
):
    """
    Internal precedent synthesis endpoint for Node.js API Gateway.
    Classifies authority, extracts supporting paragraphs, and explains relevance.
    """
    _verify_internal_secret(x_ai_service_secret)

    result = default_precedent_finder_service.find_precedents(
        legal_issue=payload.legalIssue,
        court_filter=payload.courtFilter,
        statute_filter=payload.statuteFilter,
        max_results=payload.maxResults,
    )
    return result
