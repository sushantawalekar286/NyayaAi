from typing import Optional
from fastapi import APIRouter, Header, HTTPException, status
from app.core.config import settings
from app.schemas.health import HealthResponse

router = APIRouter(prefix="/health", tags=["Health"])


@router.get("", response_model=HealthResponse)
@router.get("/", response_model=HealthResponse, include_in_schema=False)
def get_health(x_ai_service_secret: Optional[str] = Header(default=None)):
    """Health check endpoint for NyayaAI Python AI service."""
    # If a secret is required in production and provided incorrectly, validate it
    configured_secret = settings.AI_SERVICE_SECRET
    if configured_secret and x_ai_service_secret:
        if x_ai_service_secret != configured_secret:
            raise HTTPException(
                status_code=status.HTTP_401_UNAUTHORIZED,
                detail="Invalid service secret provided",
            )

    return HealthResponse(
        success=True,
        message="AI service is healthy",
        service="python-ai-service",
        status="healthy",
    )
