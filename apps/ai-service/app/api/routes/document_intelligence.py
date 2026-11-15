import time
import logging
from datetime import datetime, timezone
from typing import Optional
from fastapi import APIRouter, Header, HTTPException, status

from app.core.config import settings
from app.schemas.document_intelligence import (
    ClassificationResult,
    DocumentIntelligenceRequest,
    DocumentIntelligenceResponse,
)
from app.services.document_classifier import default_document_classifier
from app.services.metadata_extractor import default_metadata_extractor

logger = logging.getLogger(__name__)
router = APIRouter(tags=["Internal Legal Document Intelligence"])


def _verify_internal_secret(x_ai_service_secret: Optional[str] = Header(None, alias="X-AI-Service-Secret")):
    """Validates server-to-server internal secret."""
    if settings.AI_SERVICE_SECRET and x_ai_service_secret != settings.AI_SERVICE_SECRET:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Unauthorized: Invalid internal AI service secret",
        )


@router.post("/internal/documents/classify", response_model=ClassificationResult)
async def classify_document_endpoint(
    payload: DocumentIntelligenceRequest,
    x_ai_service_secret: Optional[str] = Header(None, alias="X-AI-Service-Secret"),
):
    """
    Classify a legal document based on extracted paragraphs, pages, and tables.
    Returns deterministic classification, confidence score, alternatives, and verifiable reasoning.
    """
    _verify_internal_secret(x_ai_service_secret)

    classification = default_document_classifier.classify_document(
        paragraphs=payload.paragraphs or [],
        file_name=payload.file_name,
        pages=payload.pages or [],
        tables=payload.tables or [],
    )
    return classification


@router.post("/internal/documents/analyze-structure", response_model=DocumentIntelligenceResponse)
async def analyze_document_structure_endpoint(
    payload: DocumentIntelligenceRequest,
    x_ai_service_secret: Optional[str] = Header(None, alias="X-AI-Service-Secret"),
):
    """
    Unified legal document intelligence endpoint:
    1. Classifies document into approved taxonomy
    2. Extracts common legal metadata with field-level provenance
    3. Extracts category-specific metadata
    4. Identifies legal and statutory references
    """
    _verify_internal_secret(x_ai_service_secret)
    start_time = time.time()

    classification = default_document_classifier.classify_document(
        paragraphs=payload.paragraphs or [],
        file_name=payload.file_name,
        pages=payload.pages or [],
        tables=payload.tables or [],
    )

    common_meta, cat_meta, legal_refs = default_metadata_extractor.extract(
        request=payload,
        classification=classification,
    )

    duration_ms = int((time.time() - start_time) * 1000)

    return DocumentIntelligenceResponse(
        success=True,
        document_id=payload.document_id,
        classification=classification,
        common_metadata=common_meta,
        category_metadata=cat_meta,
        legal_references=legal_refs,
        processed_at=datetime.now(timezone.utc).isoformat(),
        processing_duration_ms=duration_ms,
    )
