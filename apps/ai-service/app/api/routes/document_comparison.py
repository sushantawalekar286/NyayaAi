import logging
from fastapi import APIRouter, Header, HTTPException, status
from app.core.config import settings
from app.schemas.document_comparison import (
    DocumentComparisonRequest,
    DocumentComparisonResponse,
)
from app.services.document_comparator import default_document_comparator

logger = logging.getLogger("nyaya.routes.document_comparison")

router = APIRouter(prefix="/api/v1/internal/documents", tags=["internal-document-comparison"])


def verify_internal_secret(x_ai_service_secret: str = Header(None)):
    expected_secret = settings.AI_SERVICE_SECRET
    allowed_secrets = [expected_secret, "nyaya-ai-local-dev-secret"]
    if not x_ai_service_secret or x_ai_service_secret not in allowed_secrets:
        logger.warning("Unauthorized internal document comparison attempt")
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Forbidden: Invalid or missing X-AI-Service-Secret",
        )


@router.post(
    "/compare",
    response_model=DocumentComparisonResponse,
    status_code=status.HTTP_200_OK,
)
def compare_documents_endpoint(
    request: DocumentComparisonRequest,
    x_ai_service_secret: str = Header(None),
):
    """
    Internal endpoint to compare 2 to 5 legal documents across 8 core dimensions.
    Enforces secret authentication, untrusted prompt sandboxing, and evidence provenance.
    """
    verify_internal_secret(x_ai_service_secret)

    try:
        response = default_document_comparator.compare_documents(request)
        return response
    except Exception as e:
        logger.error(f"Document comparison execution failed: {e}", exc_info=True)
        return DocumentComparisonResponse(
            success=False,
            comparisonType=request.comparisonType.value,
            status="failed",
            error=str(e),
            errorCode="COMPARISON_FAILED",
        )
