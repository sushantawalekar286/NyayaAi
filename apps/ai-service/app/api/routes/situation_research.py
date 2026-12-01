import logging
from uuid import UUID, uuid4

from fastapi import APIRouter, Header

from app.core.config import settings
from app.core.internal_auth import verify_internal_secret
from app.schemas.situation_research import SituationResearchRequest
from app.services.situation_research_service import default_situation_research_service

router = APIRouter(tags=["Internal Situation-Based Legal Research"])
logger = logging.getLogger("nyaya.situation_research.route")


@router.post("/internal/research/situation")
def analyze_situation(
    payload: SituationResearchRequest,
    x_ai_service_secret: str | None = Header(None, alias="X-AI-Service-Secret"),
    x_research_request_id: str | None = Header(None, alias="X-Research-Request-Id"),
):
    verify_internal_secret(x_ai_service_secret)
    try:
        request_id = str(UUID(x_research_request_id)) if x_research_request_id else str(uuid4())
    except ValueError:
        request_id = str(uuid4())

    if settings.APP_ENV == "development":
        logger.info(
            "Situation research request received",
            extra={"request_id": request_id, "situation_length": len(payload.situation)},
        )

    return default_situation_research_service.analyze(payload, request_id=request_id)
