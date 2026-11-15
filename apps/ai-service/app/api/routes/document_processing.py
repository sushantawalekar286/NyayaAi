import base64
import logging
from typing import Optional
from fastapi import APIRouter, Header, HTTPException, Request, status

from app.core.config import settings
from app.schemas.document_processing import (
    DocumentExtractRequest,
    DocumentExtractResponse,
    OCRStatusResponse,
)
from app.services.document_extractor import default_document_extractor
from app.services.ocr_service import default_ocr_service

logger = logging.getLogger(__name__)
router = APIRouter(tags=["Internal Legal Document Processing"])


def _verify_internal_secret(x_ai_service_secret: Optional[str] = Header(None, alias="X-AI-Service-Secret")):
    """Validates server-to-server internal secret."""
    if settings.AI_SERVICE_SECRET and x_ai_service_secret != settings.AI_SERVICE_SECRET:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Unauthorized: Invalid internal AI service secret",
        )


@router.post("/internal/documents/extract", response_model=DocumentExtractResponse)
async def extract_document_json(
    payload: DocumentExtractRequest,
    x_ai_service_secret: Optional[str] = Header(None, alias="X-AI-Service-Secret"),
):
    """
    Internal document extraction endpoint (Base64 JSON payload).
    Decodes file bytes and performs format-specific extraction (PDF, DOCX, TXT)
    with structural segmentation and edge-case classification.
    """
    _verify_internal_secret(x_ai_service_secret)

    try:
        clean_base64 = payload.content_base64.split(",")[-1]
        content_bytes = base64.b64decode(clean_base64)
    except Exception as e:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail=f"Failed to decode base64 file data: {str(e)}",
        )

    result = default_document_extractor.extract_document(
        content_bytes=content_bytes,
        document_id=payload.document_id,
        file_name=payload.file_name,
        mime_type=payload.mime_type,
    )

    return result


@router.post("/internal/documents/extract-raw", response_model=DocumentExtractResponse)
async def extract_document_raw(
    request: Request,
    x_document_id: str = Header(..., alias="X-Document-Id"),
    x_file_name: Optional[str] = Header("document", alias="X-File-Name"),
    x_mime_type: Optional[str] = Header(None, alias="X-Mime-Type"),
    x_ai_service_secret: Optional[str] = Header(None, alias="X-AI-Service-Secret"),
):
    """
    Internal document extraction endpoint for direct binary streams.
    Avoids base64 encoding overhead for large documents.
    """
    _verify_internal_secret(x_ai_service_secret)

    content_bytes = await request.body()
    result = default_document_extractor.extract_document(
        content_bytes=content_bytes,
        document_id=x_document_id,
        file_name=x_file_name,
        mime_type=x_mime_type,
    )

    return result


@router.get("/internal/documents/ocr-status", response_model=OCRStatusResponse)
def get_ocr_status_internal(
    x_ai_service_secret: Optional[str] = Header(None, alias="X-AI-Service-Secret"),
):
    """
    Internal endpoint to query host OCR availability.
    """
    _verify_internal_secret(x_ai_service_secret)
    return default_ocr_service.get_status()
