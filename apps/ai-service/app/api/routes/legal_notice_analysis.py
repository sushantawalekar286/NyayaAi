import logging
from typing import Optional
from fastapi import APIRouter, Header, HTTPException, status

from app.core.config import settings
from app.schemas.legal_notice_analysis import (
    LegalNoticeAnalysisRequest,
    LegalNoticeAnalysisResponse,
)
from app.services.legal_notice_analyzer import default_legal_notice_analyzer

logger = logging.getLogger("nyaya.api.legal_notice_analysis")
router = APIRouter(tags=["Internal Legal Notice Deep Analysis"])


from app.core.internal_auth import verify_internal_secret as _verify_internal_secret


@router.post("/internal/documents/legal-notice-analysis", response_model=LegalNoticeAnalysisResponse)
async def legal_notice_analysis_endpoint(
    payload: LegalNoticeAnalysisRequest,
    x_ai_service_secret: Optional[str] = Header(None, alias="X-AI-Service-Secret"),
):
    """
    Internal Legal Notice Deep Analysis endpoint.
    Performs comprehensive structural, evidentiary, and contractual analysis of an uploaded
    Legal Notice or Legal Notice Reply.
    Extracts identification details, sender/advocate/recipient parties, claims, demands,
    response deadlines, financial claims, statutory & contractual citations, threatened consequences,
    supporting evidence, chronology, reply details/comparison, completeness, and inconsistencies.
    """
    _verify_internal_secret(x_ai_service_secret)

    try:
        response = default_legal_notice_analyzer.analyze_legal_notice(payload)
        return response
    except HTTPException:
        raise
    except ValueError as ve:
        err_msg = str(ve)
        status_code = status.HTTP_422_UNPROCESSABLE_ENTITY if "DOCUMENT_TYPE_NOT_SUPPORTED" in err_msg else status.HTTP_400_BAD_REQUEST
        raise HTTPException(
            status_code=status_code,
            detail=err_msg,
        )
    except Exception as e:
        logger.error(f"Legal notice deep analysis failed: {e}", exc_info=True)
        raise HTTPException(
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
            detail=f"Legal notice deep analysis failed: {str(e)}",
        )
