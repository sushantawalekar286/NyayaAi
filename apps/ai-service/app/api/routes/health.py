import hmac
from typing import Optional
from fastapi import APIRouter, Header, HTTPException, status
from app.core.config import settings
from app.schemas.health import HealthResponse
from app.services.qdrant_service import default_qdrant_service

router = APIRouter(prefix="/health", tags=["Health"])


@router.get("", response_model=HealthResponse)
@router.get("/", response_model=HealthResponse, include_in_schema=False)
def get_health(x_ai_service_secret: Optional[str] = Header(default=None)):
    """Health check endpoint for NyayaAI Python AI service."""
    # If a secret is required in production and provided incorrectly, validate it
    configured_secret = (settings.AI_SERVICE_SECRET or "").strip()
    if configured_secret and x_ai_service_secret:
        if not hmac.compare_digest(x_ai_service_secret, configured_secret):
            raise HTTPException(
                status_code=status.HTTP_401_UNAUTHORIZED,
                detail="Invalid service secret provided",
            )

    from app.services.nvidia import NvidiaClient

    qdrant_health = default_qdrant_service.check_health()
    nvidia_configured = NvidiaClient().is_configured
    qdrant_reachable = bool(qdrant_health.get("qdrantReachable"))
    embedding_status = qdrant_health.get("embeddingProviderStatus", "not_probed")
    semantic_status = qdrant_health.get("semanticSearchStatus", "not_verified")
    dependencies_verified = (
        nvidia_configured
        and qdrant_reachable
        and embedding_status == "operational"
        and semantic_status == "operational"
    )

    if dependencies_verified:
        status_name = "healthy"
        message = "AI service and semantic retrieval dependencies are operational"
    else:
        status_name = "degraded"
        message = "AI service is running, but live NVIDIA Nemotron/Qdrant operations are not fully verified"

    return HealthResponse(
        success=True,
        message=message,
        service="python-ai-service",
        status=status_name,
        dependencies={
            "nvidia": {
                "configured": nvidia_configured,
                "baseUrl": settings.NVIDIA_BASE_URL,
                "generationModel": settings.NVIDIA_CHAT_MODEL,
                "embeddingModel": settings.NVIDIA_EMBEDDING_MODEL,
                "embeddingDimension": settings.NVIDIA_EMBEDDING_DIMENSION,
                "status": embedding_status,
                "generationStatus": (
                    "configured_not_probed"
                    if nvidia_configured
                    else "unavailable_missing_credentials"
                ),
            },
            "qdrant": {
                "reachable": qdrant_reachable,
                "status": qdrant_health.get("status"),
                "semanticSearchStatus": semantic_status,
                "embeddingModelProvenanceStatus": qdrant_health.get(
                    "embeddingModelProvenanceStatus",
                    "not_verified",
                ),
                "collections": qdrant_health.get("collections", {}),
            },
        },
    )
