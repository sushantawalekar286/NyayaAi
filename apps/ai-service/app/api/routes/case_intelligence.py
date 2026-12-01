import logging
from typing import Optional
from fastapi import APIRouter, Header, HTTPException, status

from app.core.config import settings
from app.schemas.case_intelligence import (
    CaseIntelligenceRequest,
    CaseIntelligenceResponse,
)
from app.services.case_intelligence_orchestrator import default_case_intelligence_orchestrator

logger = logging.getLogger("nyaya.api.case_intelligence")

router = APIRouter(tags=["Internal Case Intelligence"])


from app.core.internal_auth import verify_internal_secret


@router.post(
    "/internal/cases/intelligence/generate",
    response_model=CaseIntelligenceResponse,
    status_code=status.HTTP_200_OK,
)
async def generate_case_intelligence_endpoint(
    request: CaseIntelligenceRequest,
    x_ai_service_secret: Optional[str] = Header(None, alias="X-AI-Service-Secret"),
):
    """
    Internal endpoint to generate complete Case Intelligence.
    Synthesizes multi-document chronology, extracts & disambiguates parties,
    identifies legal issues, maps statutory cross-references, detects contradictions,
    and produces an Executive Case Brief.
    """
    verify_internal_secret(x_ai_service_secret)

    logger.info(f"Received case intelligence generation request for case: {request.caseId}")
    response = default_case_intelligence_orchestrator.generate_case_intelligence(request)
    return response
