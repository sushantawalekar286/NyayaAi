import logging
from typing import Optional
from fastapi import APIRouter, Header, HTTPException, status

from app.core.config import settings
from app.schemas.fir_analysis import (
    FIRAnalysisRequest,
    FIRAnalysisResponse,
)
from app.services.fir_analyzer import default_fir_analyzer

logger = logging.getLogger("nyaya.api.fir_analysis")
router = APIRouter(tags=["Internal FIR Deep Analysis"])


def _verify_internal_secret(x_ai_service_secret: Optional[str] = Header(None, alias="X-AI-Service-Secret")):
    """Validates server-to-server internal secret."""
    if settings.AI_SERVICE_SECRET and x_ai_service_secret != settings.AI_SERVICE_SECRET:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Unauthorized: Invalid internal AI service secret",
        )


@router.post("/internal/documents/fir-analysis", response_model=FIRAnalysisResponse)
async def fir_analysis_endpoint(
    payload: FIRAnalysisRequest,
    x_ai_service_secret: Optional[str] = Header(None, alias="X-AI-Service-Secret"),
):
    """
    Internal FIR Deep Analysis endpoint.
    Performs comprehensive structural, evidentiary, and legal analysis of an uploaded FIR.
    Extracts identification details, people and roles, allegations, chronology, witnesses,
    evidence, legal provisions, completeness, and potential inconsistencies.
    """
    _verify_internal_secret(x_ai_service_secret)

    try:
        response = default_fir_analyzer.analyze_fir(payload)
        return response
    except ValueError as ve:
        err_msg = str(ve)
        status_code = status.HTTP_422_UNPROCESSABLE_ENTITY if "DOCUMENT_TYPE_NOT_SUPPORTED" in err_msg else status.HTTP_400_BAD_REQUEST
        raise HTTPException(
            status_code=status_code,
            detail=err_msg,
        )
    except Exception as e:
        logger.error(f"FIR deep analysis failed: {e}", exc_info=True)
        raise HTTPException(
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
            detail=f"FIR deep analysis failed: {str(e)}",
        )
