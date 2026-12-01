import logging
from typing import Optional
from fastapi import APIRouter, Header, HTTPException, status

from app.core.config import settings
from app.schemas.document_summary import (
    DocumentSummaryRequest,
    DocumentSummaryResponse,
)
from app.services.document_summarizer import default_document_summarizer

logger = logging.getLogger("nyaya.api.document_summary")
router = APIRouter(tags=["Internal Legal Document Summarization"])


from app.core.internal_auth import verify_internal_secret as _verify_internal_secret


@router.post("/internal/documents/summarize", response_model=DocumentSummaryResponse)
async def summarize_document_endpoint(
    payload: DocumentSummaryRequest,
    x_ai_service_secret: Optional[str] = Header(None, alias="X-AI-Service-Secret"),
):
    """
    Internal legal document understanding & summarization endpoint.
    Processes extracted text segments, Step 5 metadata, and statutory citations.
    Generates source-grounded executive summaries, detailed sections, important facts,
    parties, dates, legal references, and obligations with verifiable provenance.
    """
    _verify_internal_secret(x_ai_service_secret)

    try:
        response = default_document_summarizer.summarize_document(payload)
        return response
    except ValueError as ve:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail=str(ve),
        )
    except Exception as e:
        logger.error(f"Document summarization failed: {e}", exc_info=True)
        raise HTTPException(
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
            detail=f"Document summarization failed: {str(e)}",
        )
