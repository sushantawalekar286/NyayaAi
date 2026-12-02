from typing import List, Optional
from fastapi import APIRouter, Header, HTTPException, Query, status
from pydantic import BaseModel, Field
from app.core.config import settings
from app.services.corpus_migration_service import default_corpus_migration_service
from app.services.ingestion_manager import run_ingestion_pipeline
from app.services.judgment_retrieval_service import default_judgment_retrieval_service
from app.services.sc_kb_discovery_service import default_sc_kb_discovery_service
from app.services.sc_kb_ingestion_service import (
    LicenseSafeguardError,
    default_sc_kb_ingestion_service,
)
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


class KBBatchIngestRequest(BaseModel):
    corpus: str = Field("ACADEMIC_NON_COMMERCIAL")
    batch_size: int = Field(120, ge=1, le=500)
    mode: str = Field("sample")
    acknowledge_non_commercial: bool = False
    dry_run: bool = False
    embedding_batch_size: int = Field(16, ge=1, le=64)
    include_edge_cases_in_sample: bool = True


class KBLicenseApprovalRequest(BaseModel):
    dataset_id: str
    approved: bool
    approved_by: str = "admin"
    notes: Optional[str] = None
    permission_evidence_ref: Optional[str] = None
    target_corpus: Optional[str] = None
    license_status: Optional[str] = None
    action: Optional[str] = None


class KBQAIngestRequest(BaseModel):
    corpus: str = Field("ACADEMIC_NON_COMMERCIAL")
    limit: int = Field(200, ge=0, le=20000)
    batch_size: int = Field(32, ge=1, le=64)
    dry_run: bool = False
    retry_failed: bool = False


class KBMigrationRequest(BaseModel):
    dry_run: bool = True
    batch_size: int = Field(128, ge=16, le=512)


@router.get("/kb/discovery")
def get_kb_discovery_report(
    x_ai_service_secret: Optional[str] = Header(None, alias="X-AI-Service-Secret"),
):
    verify_internal_secret(x_ai_service_secret)
    if default_sc_kb_discovery_service.report_path.is_file():
        with open(default_sc_kb_discovery_service.report_path, "r", encoding="utf-8") as f:
            return {"success": True, "data": json.load(f)}
    report = default_sc_kb_discovery_service.discover_all(save_report=True)
    return {"success": True, "data": report}


@router.post("/kb/discover")
def run_kb_discovery(
    x_ai_service_secret: Optional[str] = Header(None, alias="X-AI-Service-Secret"),
):
    verify_internal_secret(x_ai_service_secret)
    report = default_sc_kb_discovery_service.discover_all(save_report=True)
    return {"success": True, "data": report}


@router.get("/kb/overview")
def get_kb_overview(
    x_ai_service_secret: Optional[str] = Header(None, alias="X-AI-Service-Secret"),
):
    verify_internal_secret(x_ai_service_secret)
    return {"success": True, "data": default_sc_kb_ingestion_service.get_overview()}


@router.post("/kb/license-approval")
def set_kb_license_approval(
    payload: KBLicenseApprovalRequest,
    x_ai_service_secret: Optional[str] = Header(None, alias="X-AI-Service-Secret"),
):
    verify_internal_secret(x_ai_service_secret)
    try:
        updated = default_sc_kb_ingestion_service.set_license_approval(
            dataset_id=payload.dataset_id,
            approved=payload.approved,
            approved_by=payload.approved_by,
            notes=payload.notes,
            permission_evidence_ref=payload.permission_evidence_ref,
            target_corpus=payload.target_corpus,
            target_license_status=payload.license_status,
            action=payload.action,
        )
        return {"success": True, "data": updated}
    except LicenseSafeguardError as exc:
        raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail=str(exc)) from exc
    except ValueError as exc:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail=str(exc)) from exc


@router.post("/kb/ingest-batch")
def trigger_kb_batch_ingestion(
    payload: KBBatchIngestRequest,
    x_ai_service_secret: Optional[str] = Header(None, alias="X-AI-Service-Secret"),
):
    verify_internal_secret(x_ai_service_secret)
    try:
        result = default_sc_kb_ingestion_service.ingest_supreme_court_batch(
            batch_size=payload.batch_size,
            mode=payload.mode,
            acknowledge_non_commercial=payload.acknowledge_non_commercial,
            dry_run=payload.dry_run,
            embedding_batch_size=payload.embedding_batch_size,
            include_edge_cases_in_sample=payload.include_edge_cases_in_sample,
            corpus=payload.corpus,
        )
        return {"success": True, "data": result}
    except LicenseSafeguardError as exc:
        raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail=str(exc)) from exc
    except ValueError as exc:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail=str(exc)) from exc
    except FileNotFoundError as exc:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail=str(exc)) from exc


@router.post("/kb/pause")
def pause_kb_ingestion(
    x_ai_service_secret: Optional[str] = Header(None, alias="X-AI-Service-Secret"),
):
    verify_internal_secret(x_ai_service_secret)
    return {"success": True, "data": default_sc_kb_ingestion_service.request_pause()}


@router.post("/kb/qa/ingest")
def ingest_indic_qa(
    payload: KBQAIngestRequest,
    x_ai_service_secret: Optional[str] = Header(None, alias="X-AI-Service-Secret"),
):
    verify_internal_secret(x_ai_service_secret)
    try:
        res = default_sc_kb_ingestion_service.ingest_indic_legal_qa(
            limit=payload.limit,
            batch_size=payload.batch_size,
            dry_run=payload.dry_run,
            retry_failed=payload.retry_failed,
            corpus=payload.corpus,
        )
        return {"success": True, "data": res}
    except LicenseSafeguardError as exc:
        raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail=str(exc)) from exc
    except ValueError as exc:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail=str(exc)) from exc


@router.post("/kb/migrate")
def run_dual_corpus_migration(
    payload: KBMigrationRequest,
    x_ai_service_secret: Optional[str] = Header(None, alias="X-AI-Service-Secret"),
):
    verify_internal_secret(x_ai_service_secret)
    res = default_corpus_migration_service.run_migration(
        dry_run=payload.dry_run,
        batch_size=payload.batch_size,
    )
    return {"success": True, "data": res}


@router.post("/kb/qa/evaluate")
def evaluate_indic_qa_retrieval(
    sample_size: int = Query(10, ge=1, le=50),
    x_ai_service_secret: Optional[str] = Header(None, alias="X-AI-Service-Secret"),
):
    verify_internal_secret(x_ai_service_secret)
    res = default_judgment_retrieval_service.evaluate_with_indic_qa(sample_size=sample_size)
    return {"success": True, "data": res}


@router.get("/kb/documents")
def list_kb_documents(
    offset: int = Query(0, ge=0),
    limit: int = Query(500, ge=1, le=2000),
    status_filter: Optional[str] = Query(None),
    x_ai_service_secret: Optional[str] = Header(None, alias="X-AI-Service-Secret"),
):
    verify_internal_secret(x_ai_service_secret)
    docs_map = default_sc_kb_ingestion_service._load_docs_registry()
    records = list(docs_map.values())
    if status_filter:
        records = [r for r in records if r.get("ingestionStatus") == status_filter]
    total = len(records)
    sliced = records[offset : offset + limit]
    return {
        "success": True,
        "data": {
            "total": total,
            "offset": offset,
            "limit": limit,
            "documents": sliced,
        },
    }
