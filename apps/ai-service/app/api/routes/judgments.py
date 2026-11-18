from typing import Optional
from fastapi import APIRouter, Header, HTTPException, status
from app.core.config import settings
from app.schemas.judgments import (
    JudgmentSearchRequest,
    JudgmentSearchResponse,
    PrecedentFinderRequest,
    PrecedentFinderResponse,
    JudgmentSummaryRequest,
    JudgmentSummaryResponse,
    LegalResearchRequest,
    LegalResearchResponse,
    JudgmentIngestionRequest,
    JudgmentIngestionResponse,
)
from app.services.judgment_retrieval_service import default_judgment_retrieval_service
from app.services.precedent_finder_service import default_precedent_finder_service
from app.services.judgment_summarizer import default_judgment_summarizer
from app.services.legal_research_assistant_service import default_legal_research_assistant_service
from app.services.judgment_ingestion_service import JudgmentIngestionService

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


@router.post("/internal/judgments/summary", response_model=JudgmentSummaryResponse)
def summarize_judgment_internal(
    payload: JudgmentSummaryRequest,
    x_ai_service_secret: Optional[str] = Header(None, alias="X-AI-Service-Secret"),
):
    """
    Internal judgment headnote and summarization endpoint.
    Extracts structured facts, framed issues, petitioner/respondent submissions,
    court reasoning, ratio decidendi, decision outcome, and applied precedents.
    """
    _verify_internal_secret(x_ai_service_secret)

    result = default_judgment_summarizer.summarize_judgment(
        judgment_data=payload.judgmentData,
        judgment_identifier=payload.judgmentId,
    )
    return result


@router.post("/internal/judgments/ingest", response_model=JudgmentIngestionResponse)
def ingest_judgments_internal(
    payload: JudgmentIngestionRequest,
    x_ai_service_secret: Optional[str] = Header(None, alias="X-AI-Service-Secret"),
):
    """
    Internal idempotent ingestion endpoint for reported Indian judgments into Qdrant.
    """
    _verify_internal_secret(x_ai_service_secret)

    service = JudgmentIngestionService()
    report = service.ingest_judgments(
        dry_run=payload.dryRun,
        test_mode=payload.testMode,
        batch_size=payload.batchSize,
    )
    return report


@router.post("/internal/research/assistant", response_model=LegalResearchResponse)
@router.post("/internal/research/synthesize", response_model=LegalResearchResponse)
def synthesize_research_internal(
    payload: LegalResearchRequest,
    x_ai_service_secret: Optional[str] = Header(None, alias="X-AI-Service-Secret"),
):
    """
    Unified Legal Research Assistant endpoint.
    Performs multi-corpus retrieval (Statutes + Judgments), enforces prompt-injection boundaries,
    ranks precedent hierarchies (Art 141 Supreme Court binding vs High Court), synthesizes
    authoritative memorandum, and performs substantive citation verification.
    """
    _verify_internal_secret(x_ai_service_secret)

    result = default_legal_research_assistant_service.synthesize_research(
        query=payload.query,
        case_id=payload.caseId,
        case_context=payload.caseContext,
        court_filter=payload.courtFilter,
        include_statutes=payload.includeStatutes,
        include_judgments=payload.includeJudgments,
        limit=payload.limit,
    )
    return result
