from typing import List, Optional
from fastapi import APIRouter, Header, HTTPException, Query, status
from pydantic import BaseModel
from app.core.config import settings
from app.services.ingestion_manager import run_ingestion_pipeline
from app.core.internal_auth import verify_internal_secret
import os
import json

router = APIRouter(prefix="/internal/legal", tags=["Internal Legal Ingestion"])


class IngestRequest(BaseModel):
    source_ids: Optional[List[str]] = None
    dry_run: bool = False


@router.post("/ingest")
def trigger_ingestion(
    payload: IngestRequest,
    x_ai_service_secret: Optional[str] = Header(None, alias="X-AI-Service-Secret"),
):
    """
    Internal endpoint invoked by Node.js Gateway to process legal PDFs.
    Requires server-to-server X-AI-Service-Secret header.
    """
    verify_internal_secret(x_ai_service_secret)

    report = run_ingestion_pipeline(
        source_ids=payload.source_ids,
        dry_run=payload.dry_run,
    )
    return {
        "success": True,
        "data": report,
    }


@router.get("/status")
def get_ingestion_status(
    x_ai_service_secret: Optional[str] = Header(None, alias="X-AI-Service-Secret"),
):
    """
    Internal endpoint invoked by Node.js Gateway to fetch corpus processing statistics.
    """
    verify_internal_secret(x_ai_service_secret)

    report_path = "data/legal-corpus/metadata/ingestion-report.json"
    if os.path.exists(report_path):
        with open(report_path, "r", encoding="utf-8") as f:
            report_data = json.load(f)
        return {
            "success": True,
            "data": report_data,
        }
    return {
        "success": True,
        "data": {
            "executionMode": "none",
            "message": "No ingestion has been executed yet.",
        },
    }
