import hmac
import logging
from typing import Optional
from fastapi import Header, HTTPException, status

from app.core.config import settings

logger = logging.getLogger("nyaya.internal_auth")


def verify_internal_secret(
    x_ai_service_secret: Optional[str] = Header(None, alias="X-AI-Service-Secret"),
) -> str:
    """
    Shared FastAPI dependency/validator for all internal server-to-server endpoints.

    Security guarantees:
    - Fails closed (503) if AI_SERVICE_SECRET is not configured on the server.
    - Rejects missing or mismatched X-AI-Service-Secret headers (403).
    - Uses constant-time comparison via hmac.compare_digest.
    - Never logs or exposes the configured or supplied secret.
    """
    configured_secret = (settings.AI_SERVICE_SECRET or "").strip()
    if not configured_secret:
        logger.error("Internal AI endpoint called while AI_SERVICE_SECRET is not configured.")
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail="Internal AI service authentication is not configured.",
        )

    if not x_ai_service_secret or not hmac.compare_digest(
        x_ai_service_secret, configured_secret
    ):
        logger.warning("Rejected internal AI service request with missing or invalid secret.")
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Unauthorized: Invalid or missing X-AI-Service-Secret",
        )

    return "verified"
