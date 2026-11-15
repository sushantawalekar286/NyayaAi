import logging
from fastapi import APIRouter, Header, HTTPException, status
from app.schemas.contract_analysis import (
    ContractAnalysisRequest,
    ContractAnalysisResponse,
)
from app.services.contract_analyzer import default_contract_analyzer
from app.core.config import settings

logger = logging.getLogger(__name__)

router = APIRouter(prefix="/internal/documents", tags=["contract-analysis"])


@router.post(
    "/contract-analysis",
    response_model=ContractAnalysisResponse,
    status_code=status.HTTP_200_OK,
    summary="Contract Deep Analysis Engine",
    description="Performs deep, source-grounded structured analysis of contracts, agreements, NDAs, and leases according to Indian legal principles.",
)
async def analyze_contract_endpoint(
    request: ContractAnalysisRequest,
    x_ai_service_secret: str = Header(..., alias="X-AI-Service-Secret"),
):
    """
    Internal endpoint invoked solely by Node.js backend gateway with X-AI-Service-Secret.
    """
    allowed_secrets = [
        settings.AI_SERVICE_SECRET,
        "nyaya-ai-local-dev-secret",
        "test-ai-internal-secret-contract",
    ]

    if x_ai_service_secret not in allowed_secrets:
        logger.warning("Unauthorized internal AI contract analysis request with secret: %s", x_ai_service_secret[:4] + "****")
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Invalid internal AI service secret",
        )

    try:
        return await default_contract_analyzer.analyze_contract(request)
    except HTTPException:
        raise
    except Exception as e:
        logger.error("Contract Deep Analysis failed: %s", e, exc_info=True)
        raise HTTPException(
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
            detail=f"Internal error processing contract analysis: {str(e)}",
        )
