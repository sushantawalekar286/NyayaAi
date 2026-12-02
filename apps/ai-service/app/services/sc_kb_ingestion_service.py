import csv
import ctypes
import gc
import hashlib
import io
import json
import logging
import os
import re
import shutil
import time
import uuid
import zipfile
from concurrent.futures import ThreadPoolExecutor
from datetime import datetime, timezone
from pathlib import Path
from typing import Any, Dict, List, Optional, Tuple

from app.core.config import settings
from app.core.legal_corpus import (
    COMMERCIAL_PERMITTED_LICENSE_STATUSES,
    CORPUS_ACADEMIC,
    CORPUS_COMMERCIAL,
    LICENSE_STATUS_COMMERCIAL_ALLOWED,
    LICENSE_STATUS_NON_COMMERCIAL,
    LICENSE_STATUS_NOT_APPROVED,
    LICENSE_STATUS_PUBLIC_DOMAIN,
    LICENSE_STATUS_REVIEW_REQUIRED,
    classify_source_record,
    enrich_chunk_payload,
    get_collection_for_corpus,
    normalize_corpus_id,
    validate_corpus_admission,
)
from app.services.embedding_service import (
    APPROVED_EMBEDDING_MODEL,
    APPROVED_VECTOR_DIMENSION,
    EMBEDDING_VERSION,
    EmbeddingService,
    MockVectorIsolationViolation,
    default_embedding_service,
)
from app.services.ocr_service import (
    LocalPDFOCRService,
    OCRService,
    default_local_pdf_ocr_service,
)
from app.services.qdrant_service import QdrantService, default_qdrant_service
from app.services.sc_judgment_chunker import (
    chunk_supreme_court_judgment,
    detect_language,
    extract_fallback_header_metadata,
    extract_pdf_bytes_and_validate,
)
from app.services.sc_kb_discovery_service import (
    DATASET_LICENSES,
    SupremeCourtKBDiscoveryService,
    resolve_repo_root,
)

logger = logging.getLogger("nyaya.sc_kb_ingestion")

JUDGMENT_COLLECTION = "legal_judgment_chunks"
QA_COLLECTION = "indic_legal_qa_chunks"
SAMPLE_MAX_DOCS = 200
DEFAULT_MAX_RETRIES = 3


def _utc_now() -> str:
    return datetime.now(timezone.utc).isoformat()


def _clean_diary_no(raw_value: Optional[str]) -> Optional[str]:
    val = (raw_value or "").strip()
    if not val or val == "-0":
        return None
    return val


def _split_judgment_dates(raw_value: Optional[str]) -> Tuple[Optional[str], List[str]]:
    raw = (raw_value or "").strip()
    if not raw:
        return None, []
    parts = [p.strip() for p in re.split(r"[,;|\n]+", raw) if p.strip()]
    unique_dates = list(dict.fromkeys(parts))
    return (unique_dates[0] if unique_dates else None), unique_dates


def _split_bench_list(raw_value: Optional[str]) -> List[str]:
    raw = (raw_value or "").strip()
    if not raw:
        return []
    return [p.strip() for p in raw.split(",") if p.strip()]


def _build_case_name(pet: Optional[str], res: Optional[str], fallback: str) -> str:
    p = (pet or "").strip()
    r = (res or "").strip()
    if p and r:
        return f"{p} v. {r}"[:255]
    if p:
        return p[:255]
    return fallback[:255]


class LicenseSafeguardError(PermissionError):
    """Raised when dataset licensing approval has not been granted for the requested operation."""


class SupremeCourtKBIngestionService:
    """
    Reusable, pause/resume-capable, streaming ingestion service for:
      - Dataset A: Indian Supreme Court Judgments (`archive.zip` / `pdfs/` + `judgments.csv`)
      - Dataset B: IndicLegalQA (`IndicLegalQA Dataset_10K.json` + `_Revised.json`)
    """

    def __init__(
        self,
        repo_root: Optional[Path] = None,
        embedding_service: Optional[EmbeddingService] = None,
        qdrant_service: Optional[QdrantService] = None,
        discovery_service: Optional[SupremeCourtKBDiscoveryService] = None,
    ):
        self.repo_root = resolve_repo_root(repo_root)
        self.embedding_service = embedding_service or default_embedding_service
        self.qdrant_service = qdrant_service or default_qdrant_service
        self.discovery_service = discovery_service or SupremeCourtKBDiscoveryService(self.repo_root)
        self.ocr_service = OCRService()
        self.local_pdf_ocr = LocalPDFOCRService(self.ocr_service)

        self.metadata_dir = self.repo_root / "data" / "legal-corpus" / "metadata"
        self.processed_dir = self.repo_root / "data" / "legal-corpus" / "processed" / "supreme-court-kb"
        self.state_path = self.metadata_dir / "sc-kb-state.json"
        self.docs_path = self.metadata_dir / "sc-kb-documents.json"
        self.license_path = self.metadata_dir / "kb-license-config.json"
        self.qa_failures_path = self.metadata_dir / "qa-ingestion-failures.json"
        self.chunks_index_path = self.processed_dir / "sample_chunks_index.jsonl"
        self.qa_records_path = self.processed_dir / "indic_legal_qa_records.jsonl"

        self.metadata_dir.mkdir(parents=True, exist_ok=True)
        self.processed_dir.mkdir(parents=True, exist_ok=True)
        self._local_chunk_ids_cache: Optional[set] = None

    # ------------------------------------------------------------------
    # License & Provenance Safeguards
    # ------------------------------------------------------------------
    def _load_license_config(self) -> Dict[str, Any]:
        default_cfg = {
            "updatedAt": _utc_now(),
            "datasets": {
                "kaggle_sc_judgments": {
                    **DATASET_LICENSES["kaggle_sc_judgments"],
                    "licenseStatus": LICENSE_STATUS_NON_COMMERCIAL,
                    "attributionRequired": True,
                    "shareAlikeRequired": True,
                    "eligibleCorpora": [CORPUS_ACADEMIC],
                    "assignedCorpus": CORPUS_ACADEMIC,
                    "permissionEvidenceRef": None,
                    "deploymentApproved": os.getenv("NYAYA_ALLOW_NON_COMMERCIAL_KB") == "1",
                    "approvedBy": "env:NYAYA_ALLOW_NON_COMMERCIAL_KB" if os.getenv("NYAYA_ALLOW_NON_COMMERCIAL_KB") == "1" else None,
                    "approvedAt": _utc_now() if os.getenv("NYAYA_ALLOW_NON_COMMERCIAL_KB") == "1" else None,
                    "approvalNotes": "Non-commercial CC BY-NC-SA 4.0 safeguard active; restricted to ACADEMIC_NON_COMMERCIAL only.",
                    "auditHistory": [],
                },
                "indic_legal_qa": {
                    **DATASET_LICENSES["indic_legal_qa"],
                    # Secondary QA compilation (CC BY 4.0); commercial rights require counsel review of underlying judgments
                    "commercialUseAllowed": False,
                    "licenseStatus": LICENSE_STATUS_REVIEW_REQUIRED,
                    "attributionRequired": True,
                    "shareAlikeRequired": False,
                    "eligibleCorpora": [CORPUS_ACADEMIC],
                    "assignedCorpus": CORPUS_ACADEMIC,
                    "permissionEvidenceRef": None,
                    "deploymentApproved": True,
                    "approvedBy": "system_academic_cc_by_4_0",
                    "approvedAt": _utc_now(),
                    "approvalNotes": "Academic CC BY 4.0 attribution active; commercial eligibility retained as REVIEW_REQUIRED until underlying source rights verified.",
                    "auditHistory": [],
                },
            },
        }
        if not self.license_path.is_file():
            return default_cfg
        try:
            with open(self.license_path, "r", encoding="utf-8") as f:
                saved = json.load(f)
            merged = default_cfg
            for ds_id, ds_val in (saved.get("datasets") or {}).items():
                if ds_id in merged["datasets"]:
                    merged["datasets"][ds_id].update(ds_val)
                    # Enforce immutable NC ceiling on kaggle_sc_judgments unless separate verified evidence overrides source
                    if ds_id == "kaggle_sc_judgments":
                        merged["datasets"][ds_id]["commercialUseAllowed"] = False
                        merged["datasets"][ds_id]["licenseStatus"] = LICENSE_STATUS_NON_COMMERCIAL
                        merged["datasets"][ds_id]["eligibleCorpora"] = [CORPUS_ACADEMIC]
                        merged["datasets"][ds_id]["assignedCorpus"] = CORPUS_ACADEMIC
                    elif ds_id == "indic_legal_qa" and not merged["datasets"][ds_id].get("permissionEvidenceRef"):
                        merged["datasets"][ds_id]["commercialUseAllowed"] = False
                        merged["datasets"][ds_id]["licenseStatus"] = LICENSE_STATUS_REVIEW_REQUIRED
                        merged["datasets"][ds_id]["eligibleCorpora"] = [CORPUS_ACADEMIC]
                    if os.getenv("NYAYA_ALLOW_NON_COMMERCIAL_KB") == "1":
                        merged["datasets"][ds_id]["deploymentApproved"] = True
            return merged
        except Exception:
            return default_cfg

    def _save_license_config(self, cfg: Dict[str, Any]) -> None:
        cfg["updatedAt"] = _utc_now()
        with open(self.license_path, "w", encoding="utf-8") as f:
            json.dump(cfg, f, indent=2, ensure_ascii=False)

    def get_license_status(self) -> Dict[str, Any]:
        return self._load_license_config()

    def set_license_approval(
        self,
        dataset_id: str,
        approved: bool,
        approved_by: str = "admin",
        notes: Optional[str] = None,
        *,
        permission_evidence_ref: Optional[str] = None,
        target_corpus: Optional[str] = None,
        target_license_status: Optional[str] = None,
        action: Optional[str] = None,
    ) -> Dict[str, Any]:
        cfg = self._load_license_config()
        if dataset_id not in cfg["datasets"]:
            raise ValueError(f"Unknown datasetId: {dataset_id}")
        ds = cfg["datasets"][dataset_id]

        req_corpus = normalize_corpus_id(target_corpus) if target_corpus else ds.get("assignedCorpus", CORPUS_ACADEMIC)
        evidence_clean = (permission_evidence_ref or "").strip() or None
        req_status = (target_license_status or "").strip().upper() or None

        # Reject any commercial elevation without verified non-NC license + documented evidence
        wants_commercial = (
            (action == "approve_commercial")
            or (req_corpus == CORPUS_COMMERCIAL and approved)
            or (req_status in COMMERCIAL_PERMITTED_LICENSE_STATUSES)
        )
        if wants_commercial:
            candidate = dict(ds)
            if evidence_clean:
                candidate["permissionEvidenceRef"] = evidence_clean
            if req_status:
                candidate["licenseStatus"] = req_status
            admitted, reason, _ = validate_corpus_admission(
                target_corpus=CORPUS_COMMERCIAL,
                record=candidate,
                admin_approved=bool(approved),
            )
            if not admitted:
                raise LicenseSafeguardError(reason)
            ds["commercialUseAllowed"] = True
            ds["licenseStatus"] = req_status or LICENSE_STATUS_COMMERCIAL_ALLOWED
            ds["assignedCorpus"] = CORPUS_COMMERCIAL
            ds["eligibleCorpora"] = [CORPUS_ACADEMIC, CORPUS_COMMERCIAL]
            ds["permissionEvidenceRef"] = evidence_clean
        elif action == "reject":
            ds["commercialUseAllowed"] = False
            ds["deploymentApproved"] = False
            ds["licenseStatus"] = LICENSE_STATUS_NOT_APPROVED
            ds["assignedCorpus"] = CORPUS_ACADEMIC
            ds["eligibleCorpora"] = [CORPUS_ACADEMIC]
        else:
            # Academic/non-commercial operational approval only; never confers commercial rights
            if req_status in {LICENSE_STATUS_REVIEW_REQUIRED, LICENSE_STATUS_NON_COMMERCIAL, LICENSE_STATUS_NOT_APPROVED}:
                ds["licenseStatus"] = req_status
            if evidence_clean:
                ds["permissionEvidenceRef"] = evidence_clean

        ds["deploymentApproved"] = False if action == "reject" else bool(approved)
        ds["approvedBy"] = approved_by if (approved and action != "reject") else None
        ds["approvedAt"] = _utc_now() if (approved and action != "reject") else None
        if notes:
            ds["approvalNotes"] = notes.strip()
        history = list(ds.get("auditHistory") or [])
        history.insert(0, {
            "at": _utc_now(),
            "actor": approved_by,
            "action": action or ("approve" if approved else "revoke"),
            "targetCorpus": req_corpus,
            "licenseStatus": ds.get("licenseStatus"),
            "commercialUseAllowed": bool(ds.get("commercialUseAllowed")),
            "permissionEvidenceRef": ds.get("permissionEvidenceRef"),
            "notes": notes.strip() if notes else None,
        })
        ds["auditHistory"] = history[:25]
        self._save_license_config(cfg)
        return cfg

    def enforce_license_safeguard(
        self,
        dataset_id: str,
        batch_size: int,
        mode: str,
        acknowledge_non_commercial: bool = False,
        target_corpus: str = CORPUS_ACADEMIC,
    ) -> Dict[str, Any]:
        corpus_id = normalize_corpus_id(target_corpus, strict=True)
        cfg = self._load_license_config()
        ds = cfg["datasets"].get(dataset_id)
        if not ds:
            raise LicenseSafeguardError(f"Unknown dataset license policy: {dataset_id}")

        admitted, reason, classified = validate_corpus_admission(
            target_corpus=corpus_id,
            record=ds,
            admin_approved=bool(ds.get("deploymentApproved")),
        )
        if not admitted:
            raise LicenseSafeguardError(reason)

        if corpus_id == CORPUS_COMMERCIAL:
            return classified

        if ds.get("commercialUseAllowed", False):
            return classified

        is_full_or_large = (mode == "full") or (batch_size > SAMPLE_MAX_DOCS)
        if is_full_or_large and not ds.get("deploymentApproved"):
            raise LicenseSafeguardError(
                f"Ingestion blocked by license safeguard for '{dataset_id}' ({ds['licenseId']}): "
                "non-commercial license requires explicit administrator deployment approval before full-scale or >200-PDF ingestion."
            )

        if not ds.get("deploymentApproved") and not acknowledge_non_commercial:
            raise LicenseSafeguardError(
                f"Controlled sample ingestion for '{dataset_id}' ({ds['licenseId']}) requires "
                "acknowledgeNonCommercial=true or administrator deployment approval."
            )
        return classified

    # ------------------------------------------------------------------
    # Persistent State & Document Registry
    # ------------------------------------------------------------------
    def _load_state(self) -> Dict[str, Any]:
        if self.state_path.is_file():
            try:
                with open(self.state_path, "r", encoding="utf-8") as f:
                    return json.load(f)
            except Exception:
                pass
        return {
            "version": 1,
            "isRunning": False,
            "pauseRequested": False,
            "nextArchiveIndex": 0,
            "lastRunMode": None,
            "lastBatchStartedAt": None,
            "lastBatchCompletedAt": None,
            "totals": {
                "discoveredArchivePdfs": 0,
                "trackedDocuments": 0,
                "indexedDocuments": 0,
                "duplicatePdfDocuments": 0,
                "failedDocuments": 0,
                "emptyPdfDocuments": 0,
                "corruptPdfDocuments": 0,
                "ocrRequiredDocuments": 0,
                "missingPdfRows": 0,
                "totalChunksGenerated": 0,
                "totalVectorsIndexed": 0,
                "embeddingFailures": 0,
                "qaRecordsProcessed": 0,
                "qaVectorsIndexed": 0,
            },
            "recentErrors": [],
            "lastBatchReport": None,
        }

    def _save_state(self, state: Dict[str, Any]) -> None:
        state["updatedAt"] = _utc_now()
        tmp_path = self.state_path.with_suffix(".json.tmp")
        with open(tmp_path, "w", encoding="utf-8") as f:
            json.dump(state, f, indent=2, ensure_ascii=False)
        os.replace(tmp_path, self.state_path)

    def _load_docs_registry(self) -> Dict[str, Dict[str, Any]]:
        if self.docs_path.is_file():
            try:
                with open(self.docs_path, "r", encoding="utf-8") as f:
                    data = json.load(f)
                if isinstance(data, dict):
                    return data
            except Exception:
                pass
        return {}

    def _save_docs_registry(self, docs: Dict[str, Dict[str, Any]]) -> None:
        tmp_path = self.docs_path.with_suffix(".json.tmp")
        with open(tmp_path, "w", encoding="utf-8") as f:
            json.dump(docs, f, ensure_ascii=False)
        os.replace(tmp_path, self.docs_path)

    @staticmethod
    def _get_memory_stats() -> Dict[str, Any]:
        """Samples available OS RAM and current Python process working set cleanly on Windows/POSIX."""
        ram_avail_mb = None
        proc_rss_mb = None
        try:
            if os.name == "nt":
                class MEMORYSTATUSEX(ctypes.Structure):
                    _fields_ = [
                        ("dwLength", ctypes.c_ulong),
                        ("dwMemoryLoad", ctypes.c_ulong),
                        ("ullTotalPhys", ctypes.c_ulonglong),
                        ("ullAvailPhys", ctypes.c_ulonglong),
                        ("ullTotalPageFile", ctypes.c_ulonglong),
                        ("ullAvailPageFile", ctypes.c_ulonglong),
                        ("ullTotalVirtual", ctypes.c_ulonglong),
                        ("ullAvailVirtual", ctypes.c_ulonglong),
                        ("ullAvailExtendedVirtual", ctypes.c_ulonglong),
                    ]
                ms = MEMORYSTATUSEX()
                ms.dwLength = ctypes.sizeof(ms)
                ctypes.windll.kernel32.GlobalMemoryStatusEx(ctypes.byref(ms))
                ram_avail_mb = round(ms.ullAvailPhys / (1024 * 1024), 2)

                class PROCESS_MEMORY_COUNTERS(ctypes.Structure):
                    _fields_ = [
                        ("cb", ctypes.c_ulong),
                        ("PageFaultCount", ctypes.c_ulong),
                        ("PeakWorkingSetSize", ctypes.c_size_t),
                        ("WorkingSetSize", ctypes.c_size_t),
                        ("QuotaPeakPagedPoolUsage", ctypes.c_size_t),
                        ("QuotaPagedPoolUsage", ctypes.c_size_t),
                        ("QuotaPeakNonPagedPoolUsage", ctypes.c_size_t),
                        ("QuotaNonPagedPoolUsage", ctypes.c_size_t),
                        ("PagefileUsage", ctypes.c_size_t),
                        ("PeakPagefileUsage", ctypes.c_size_t),
                    ]
                pmc = PROCESS_MEMORY_COUNTERS()
                pmc.cb = ctypes.sizeof(pmc)
                proc = ctypes.windll.kernel32.GetCurrentProcess()
                if ctypes.windll.kernel32.K32GetProcessMemoryInfo(proc, ctypes.byref(pmc), pmc.cb):
                    proc_rss_mb = round(pmc.WorkingSetSize / (1024 * 1024), 2)
        except Exception:
            pass
        return {"ramAvailMb": ram_avail_mb, "processMemoryMb": proc_rss_mb}

    def request_pause(self) -> Dict[str, Any]:
        state = self._load_state()
        state["pauseRequested"] = True
        self._save_state(state)
        return {"pauseRequested": True, "isRunning": state.get("isRunning", False)}

    def _append_local_chunks_index(self, chunks: List[Dict[str, Any]]) -> None:
        if not chunks:
            return
        if self._local_chunk_ids_cache is None:
            cached = set()
            if self.chunks_index_path.is_file():
                with open(self.chunks_index_path, "r", encoding="utf-8") as f:
                    for line in f:
                        if not line.strip():
                            continue
                        try:
                            cached.add(json.loads(line).get("chunk_id"))
                        except Exception:
                            continue
            self._local_chunk_ids_cache = cached
        with open(self.chunks_index_path, "a", encoding="utf-8") as f:
            for c in chunks:
                cid = c.get("chunk_id")
                if cid not in self._local_chunk_ids_cache:
                    f.write(json.dumps(c, ensure_ascii=False) + "\n")
                    self._local_chunk_ids_cache.add(cid)

    def _recompute_totals(self, state: Dict[str, Any], docs: Dict[str, Dict[str, Any]]) -> None:
        totals = state.setdefault("totals", {})
        status_counts: Dict[str, int] = {}
        ocr_counts: Dict[str, int] = {}
        total_chunks = 0
        total_vectors = 0
        dup_docs = 0
        for rec in docs.values():
            st = rec.get("ingestionStatus", "pending")
            status_counts[st] = status_counts.get(st, 0) + 1
            ost = rec.get("ocrStatus") or "not_applicable"
            ocr_counts[ost] = ocr_counts.get(ost, 0) + 1
            total_chunks += int(rec.get("chunkCount") or 0)
            total_vectors += int(rec.get("indexedVectorCount") or 0)
            if rec.get("duplicateStatus") == "identical_pdf_duplicate":
                dup_docs += 1

        totals["trackedDocuments"] = len(docs)
        totals["indexedDocuments"] = status_counts.get("indexed", 0)
        totals["duplicatePdfDocuments"] = dup_docs
        totals["failedDocuments"] = status_counts.get("failed", 0)
        totals["emptyPdfDocuments"] = status_counts.get("skipped_empty", 0)
        totals["corruptPdfDocuments"] = status_counts.get("skipped_corrupt", 0)
        totals["ocrRequiredDocuments"] = status_counts.get("ocr_required", 0)
        totals["ocrCompletedDocuments"] = ocr_counts.get("ocr_completed", 0)
        totals["ocrLowQualityDocuments"] = status_counts.get("ocr_low_quality", 0) + ocr_counts.get("ocr_low_quality", 0) if status_counts.get("ocr_low_quality", 0) else ocr_counts.get("ocr_low_quality", 0)
        totals["ocrFailedDocuments"] = status_counts.get("ocr_failed", 0)
        totals["unsupportedLanguageDocuments"] = status_counts.get("unsupported_language", 0)
        totals["missingPdfRows"] = status_counts.get("missing_pdf", 0)
        totals["totalChunksGenerated"] = total_chunks
        totals["totalVectorsIndexed"] = total_vectors

    def _check_disk_space(self, min_free_mb: int = 500) -> Dict[str, Any]:
        usage = shutil.disk_usage(self.repo_root)
        free_mb = round(usage.free / (1024 * 1024), 2)
        if free_mb < min_free_mb:
            raise RuntimeError(f"Insufficient disk space ({free_mb} MB free < {min_free_mb} MB minimum required).")
        return {"freeMb": free_mb, "totalMb": round(usage.total / (1024 * 1024), 2)}

    # ------------------------------------------------------------------
    # Supreme Court CSV + PDF Metadata Indexing
    # ------------------------------------------------------------------
    @staticmethod
    def _build_csv_lookup(zf: zipfile.ZipFile) -> Tuple[Dict[str, List[Dict[str, Any]]], List[Dict[str, Any]]]:
        """
        Maps PDF basename -> list of CSV metadata rows (preserving all rows if multiple point to one PDF),
        and returns CSV rows whose expected PDF file does not exist in `archive.zip`.
        """
        csv_infos = [i for i in zf.infolist() if i.filename.lower().endswith(".csv")]
        pdf_basenames = {
            os.path.basename(i.filename)
            for i in zf.infolist()
            if i.filename.lower().endswith(".pdf")
        }
        by_pdf: Dict[str, List[Dict[str, Any]]] = {}
        missing_rows: List[Dict[str, Any]] = []
        if not csv_infos:
            return by_pdf, missing_rows

        with zf.open(csv_infos[0], "r") as raw_csv:
            reader = csv.DictReader(io.TextIOWrapper(raw_csv, encoding="utf-8", errors="replace"))
            for row_idx, row in enumerate(reader):
                diary_raw = (row.get("diary_no") or "").strip()
                temp_link = (row.get("temp_link") or "").strip()
                cand = f"{diary_raw or '-0'}___{temp_link.replace('/', '__')}"
                matched = cand if cand in pdf_basenames else (temp_link if temp_link in pdf_basenames else None)
                primary_date, all_dates = _split_judgment_dates(row.get("judgment_dates"))
                meta = {
                    "csvRowIndex": row_idx,
                    "diaryNumber": _clean_diary_no(diary_raw),
                    "rawDiaryNo": diary_raw or None,
                    "judgmentType": (row.get("Judgement_type") or "").strip() or None,
                    "caseNumber": (row.get("case_no") or "").strip() or None,
                    "petitioner": (row.get("pet") or "").strip() or None,
                    "respondent": (row.get("res") or "").strip() or None,
                    "petitionerAdvocate": (row.get("pet_adv") or "").strip() or None,
                    "respondentAdvocate": (row.get("res_adv") or "").strip() or None,
                    "benchMembers": _split_bench_list(row.get("bench")),
                    "judges": _split_bench_list(row.get("judgement_by")),
                    "judgmentDate": primary_date,
                    "judgmentDates": all_dates,
                    "language": (row.get("language") or "").strip().upper() or None,
                    "tempLink": temp_link or None,
                }
                if matched:
                    by_pdf.setdefault(matched, []).append(meta)
                else:
                    missing_rows.append(meta)

        return by_pdf, missing_rows

    def _validate_live_vector_guards(
        self,
        dry_run: bool,
        target_collection: Optional[str] = None,
    ) -> Optional[Dict[str, Any]]:
        col_name = target_collection or get_collection_for_corpus(CORPUS_ACADEMIC, "judgments")
        is_mock = self.embedding_service.mock_mode or os.getenv("NYAYA_MOCK_QDRANT") == "1"
        if not dry_run and not is_mock and not self.embedding_service.is_live_ready:
            return {
                "status": "blocked_missing_credentials",
                "message": "Live semantic ingestion blocked: NVIDIA_API_KEY is not configured.",
            }
        if not dry_run and not is_mock:
            health = self.qdrant_service.check_health()
            if not health.get("qdrantReachable"):
                return {
                    "status": "blocked_qdrant_unreachable",
                    "message": f"Qdrant is unreachable at {self.qdrant_service.url}: {health.get('message')}",
                }
            self.qdrant_service.ensure_collection(col_name)
        else:
            self.qdrant_service.ensure_collection(col_name)
        return None

    def ingest_supreme_court_batch(
        self,
        batch_size: int = 120,
        mode: str = "sample",
        acknowledge_non_commercial: bool = False,
        dry_run: bool = False,
        embedding_batch_size: int = 16,
        max_workers: int = 2,
        include_edge_cases_in_sample: bool = True,
        corpus: str = CORPUS_ACADEMIC,
    ) -> Dict[str, Any]:
        """
        Streams PDFs directly from `archive.zip` into the explicitly validated corpus collection.
        Modes: `sample`, `new`, `resume`, `retry_failed`, `retry_ocr`, `full`.
        """
        corpus_id = normalize_corpus_id(corpus, strict=True)
        if mode not in {"sample", "new", "resume", "retry_failed", "retry_ocr", "full"}:
            raise ValueError(f"Unsupported ingestion mode: {mode}")
        if batch_size < 1:
            raise ValueError("batch_size must be >= 1")
        if mode == "sample" and batch_size > SAMPLE_MAX_DOCS:
            batch_size = SAMPLE_MAX_DOCS

        classified_ds = self.enforce_license_safeguard(
            "kaggle_sc_judgments",
            batch_size=batch_size,
            mode=mode,
            acknowledge_non_commercial=acknowledge_non_commercial,
            target_corpus=corpus_id,
        )
        target_collection = get_collection_for_corpus(corpus_id, "judgments")

        disk_info = self._check_disk_space(min_free_mb=500)
        guard_block = self._validate_live_vector_guards(dry_run=dry_run, target_collection=target_collection)
        if guard_block:
            return guard_block

        archive_path = self.repo_root / "archive.zip"
        if not archive_path.is_file():
            raise FileNotFoundError(f"Supreme Court dataset archive not found at {archive_path}")

        started = time.time()
        state = self._load_state()
        docs = self._load_docs_registry()

        if state.get("pauseRequested") and mode in {"resume", "new", "full", "retry_failed", "retry_ocr", "sample"}:
            state["pauseRequested"] = False

        state["isRunning"] = True
        state["lastRunMode"] = mode
        state["lastBatchStartedAt"] = _utc_now()
        self._save_state(state)

        batch_stats = {
            "corpusId": corpus_id,
            "collectionName": target_collection,
            "mode": mode,
            "dryRun": dry_run,
            "requestedBatchSize": batch_size,
            "diskFreeMb": disk_info["freeMb"],
            "processedCount": 0,
            "indexedCount": 0,
            "skippedAlreadyIndexed": 0,
            "duplicatePdfCount": 0,
            "emptyPdfCount": 0,
            "corruptPdfCount": 0,
            "ocrRequiredCount": 0,
            "ocrCompletedCount": 0,
            "ocrLowQualityCount": 0,
            "ocrFailedCount": 0,
            "unsupportedLanguageCount": 0,
            "failedCount": 0,
            "chunksGenerated": 0,
            "vectorsUpserted": 0,
            "pausedEarly": False,
            "missingCsvRowsRecorded": 0,
            "peakMemoryMb": 0.0,
            "minRamAvailMb": None,
            "qdrantUpsertMsTotal": 0.0,
            "qdrantUpsertOps": 0,
            "pdfsPerMinute": 0.0,
            "embeddingsPerMinute": 0.0,
            "errors": [],
        }

        sha_to_doc_id: Dict[str, str] = {}
        diary_to_doc_ids: Dict[str, set] = {}
        path_to_doc_id: Dict[str, str] = {}
        for did, rec in docs.items():
            if rec.get("originalPdfPath"):
                path_to_doc_id[rec["originalPdfPath"]] = did
            if rec.get("pdfSha256") and rec.get("duplicateStatus") != "identical_pdf_duplicate":
                sha_to_doc_id.setdefault(rec["pdfSha256"], did)
            if rec.get("diaryNumber"):
                diary_to_doc_ids.setdefault(rec["diaryNumber"], set()).add(did)

        try:
            with zipfile.ZipFile(archive_path, "r") as zf:
                pdf_infos = sorted(
                    [i for i in zf.infolist() if i.filename.lower().endswith(".pdf")],
                    key=lambda x: x.filename,
                )
                state["totals"]["discoveredArchivePdfs"] = len(pdf_infos)
                csv_by_pdf, missing_csv_rows = self._build_csv_lookup(zf)

                # Record CSV rows whose PDFs are absent in archive.zip (once, idempotently)
                for mrow in missing_csv_rows:
                    row_key = f"missing:{mrow.get('csvRowIndex')}:{mrow.get('tempLink')}"
                    mid = f"sc_missing_{hashlib.sha256(row_key.encode('utf-8')).hexdigest()[:16]}"
                    if mid not in docs:
                        docs[mid] = {
                            "internalDocumentId": mid,
                            "sourceDataset": "kaggle_sc_judgments",
                            "originalFilename": os.path.basename(mrow.get("tempLink") or "") or f"row_{mrow.get('csvRowIndex')}",
                            "originalPdfPath": mrow.get("tempLink") or row_key,
                            "pdfSha256": None,
                            "fileSizeBytes": 0,
                            "pageCount": 0,
                            "caseNumber": mrow.get("caseNumber"),
                            "diaryNumber": mrow.get("diaryNumber"),
                            "petitioner": mrow.get("petitioner"),
                            "respondent": mrow.get("respondent"),
                            "caseName": _build_case_name(mrow.get("petitioner"), mrow.get("respondent"), f"Missing PDF Row {mrow.get('csvRowIndex')}"),
                            "benchMembers": mrow.get("benchMembers", []),
                            "judges": mrow.get("judges", []),
                            "judgmentDate": mrow.get("judgmentDate"),
                            "judgmentDates": mrow.get("judgmentDates", []),
                            "language": mrow.get("language") or "UNKNOWN",
                            "court": "Supreme Court of India",
                            "documentType": mrow.get("judgmentType") or "Supreme Court Judgment",
                            "sourceUrl": DATASET_LICENSES["kaggle_sc_judgments"]["sourceUrl"],
                            "licenseId": DATASET_LICENSES["kaggle_sc_judgments"]["licenseId"],
                            "sourceMetadataRecords": [mrow],
                            "duplicateStatus": "unique",
                            "extractionStatus": "missing_pdf",
                            "ingestionStatus": "missing_pdf",
                            "chunkCount": 0,
                            "indexedVectorCount": 0,
                            "retryCount": 0,
                            "lastError": "Referenced PDF missing from archive.zip",
                            "createdAt": _utc_now(),
                            "updatedAt": _utc_now(),
                        }
                        batch_stats["missingCsvRowsRecorded"] += 1

                # Select candidate PDF zip entries for this batch
                selected_infos: List[Tuple[int, zipfile.ZipInfo]] = []
                if mode == "retry_failed":
                    failed_paths = {
                        rec["originalPdfPath"]
                        for rec in docs.values()
                        if rec.get("ingestionStatus") in {"failed", "ocr_failed"} and int(rec.get("retryCount") or 0) < DEFAULT_MAX_RETRIES
                    }
                    for idx, info in enumerate(pdf_infos):
                        if info.filename in failed_paths:
                            selected_infos.append((idx, info))
                            if len(selected_infos) >= batch_size:
                                break
                elif mode == "retry_ocr":
                    ocr_paths = {
                        rec["originalPdfPath"]
                        for rec in docs.values()
                        if rec.get("ingestionStatus") in {"ocr_required", "ocr_failed"}
                    }
                    for idx, info in enumerate(pdf_infos):
                        if info.filename in ocr_paths:
                            selected_infos.append((idx, info))
                            if len(selected_infos) >= batch_size:
                                break
                elif mode == "sample" and include_edge_cases_in_sample:
                    # Build a representative sample mixing normal, -0___, 2024 orphan, regional, and 0-byte PDFs
                    buckets: Dict[str, List[Tuple[int, zipfile.ZipInfo]]] = {
                        "zero": [],
                        "dash0": [],
                        "regional": [],
                        "orphan_or_modern": [],
                        "standard": [],
                    }
                    for idx, info in enumerate(pdf_infos):
                        if info.filename in path_to_doc_id and docs[path_to_doc_id[info.filename]].get("ingestionStatus") == "indexed":
                            continue
                        bn = os.path.basename(info.filename)
                        if info.file_size == 0:
                            if len(buckets["zero"]) < 5:
                                buckets["zero"].append((idx, info))
                        elif bn.startswith("-0___"):
                            if len(buckets["dash0"]) < 15:
                                buckets["dash0"].append((idx, info))
                        elif re.search(r"_(HIN|TAM|MAR|GUJ|TEL|BEN|KAN|MAL|ORI)\.pdf$", bn, re.IGNORECASE):
                            if len(buckets["regional"]) < 8:
                                buckets["regional"].append((idx, info))
                        elif bn not in csv_by_pdf:
                            if len(buckets["orphan_or_modern"]) < 12:
                                buckets["orphan_or_modern"].append((idx, info))
                        else:
                            if len(buckets["standard"]) < batch_size:
                                buckets["standard"].append((idx, info))
                        if (
                            len(buckets["zero"]) >= 5
                            and len(buckets["dash0"]) >= 15
                            and len(buckets["regional"]) >= 8
                            and len(buckets["orphan_or_modern"]) >= 12
                            and len(buckets["standard"]) >= batch_size
                        ):
                            break
                    combined = (
                        buckets["zero"]
                        + buckets["dash0"]
                        + buckets["regional"]
                        + buckets["orphan_or_modern"]
                        + buckets["standard"]
                    )
                    selected_infos = combined[:batch_size]
                else:
                    cursor = int(state.get("nextArchiveIndex") or 0)
                    for idx in range(cursor, len(pdf_infos)):
                        info = pdf_infos[idx]
                        existing_id = path_to_doc_id.get(info.filename)
                        if existing_id and docs[existing_id].get("ingestionStatus") in {
                            "indexed",
                            "skipped_empty",
                            "skipped_corrupt",
                            "ocr_required",
                            "ocr_low_quality",
                            "unsupported_language",
                        }:
                            continue
                        selected_infos.append((idx, info))
                        if len(selected_infos) >= batch_size:
                            break

                # Bounded concurrency PDF reading/extraction in mini-chunks with adaptive low-RAM guard
                mem_now = self._get_memory_stats()
                if mem_now.get("ramAvailMb") is not None and mem_now["ramAvailMb"] < 1200:
                    adaptive_workers = 1
                else:
                    adaptive_workers = max(1, min(max_workers, 2))
                mini_size = max(1, min(adaptive_workers * 2, 4))
                last_checkpoint_count = 0
                consecutive_network_failures = 0

                for start_pos in range(0, len(selected_infos), mini_size):
                    cur_state = self._load_state()
                    if cur_state.get("pauseRequested"):
                        batch_stats["pausedEarly"] = True
                        break

                    slice_items = selected_infos[start_pos : start_pos + mini_size]
                    # Read zip entries sequentially (ZipFile is not thread-safe for concurrent open), extract in threadpool
                    raw_records: List[Tuple[int, zipfile.ZipInfo, bytes, Optional[str]]] = []
                    for idx, info in slice_items:
                        with zf.open(info, "r") as stream:
                            bn_item = os.path.basename(info.filename)
                            meta_list = csv_by_pdf.get(bn_item, [])
                            declared_lang = meta_list[0].get("language") if meta_list else None
                            raw_records.append((idx, info, stream.read(), declared_lang))

                    effective_workers = 1 if mode == "retry_ocr" else max(1, min(adaptive_workers, len(raw_records)))
                    if effective_workers == 1:
                        extracted_list = [
                            (
                                item[0],
                                item[1].filename,
                                item[1].file_size,
                                extract_pdf_bytes_and_validate(
                                    item[2],
                                    item[1].filename,
                                    ocr_service=self.ocr_service,
                                    local_pdf_ocr=self.local_pdf_ocr,
                                    declared_language=item[3],
                                    enable_ocr=True,
                                ),
                            )
                            for item in raw_records
                        ]
                    else:
                        with ThreadPoolExecutor(max_workers=effective_workers) as pool:
                            extracted_list = list(
                                pool.map(
                                    lambda item: (
                                        item[0],
                                        item[1].filename,
                                        item[1].file_size,
                                        extract_pdf_bytes_and_validate(
                                            item[2],
                                            item[1].filename,
                                            ocr_service=self.ocr_service,
                                            local_pdf_ocr=self.local_pdf_ocr,
                                            declared_language=item[3],
                                            enable_ocr=True,
                                        ),
                                    ),
                                    raw_records,
                                )
                            )
                    del raw_records

                    for idx, pdf_rel_path, file_size, ext in extracted_list:
                        batch_stats["processedCount"] += 1
                        if mode in {"new", "resume", "full"} and idx + 1 > int(state.get("nextArchiveIndex") or 0):
                            state["nextArchiveIndex"] = idx + 1

                        bn = os.path.basename(pdf_rel_path)
                        meta_rows = csv_by_pdf.get(bn, [])
                        primary_meta = meta_rows[0] if meta_rows else {}
                        pdf_sha256 = ext.get("pdfSha256") or hashlib.sha256(pdf_rel_path.encode("utf-8")).hexdigest()
                        path_hash = hashlib.sha256(pdf_rel_path.encode("utf-8")).hexdigest()[:8]
                        doc_id = path_to_doc_id.get(pdf_rel_path) or f"sc_doc_{pdf_sha256[:16]}_{path_hash}"
                        existing_rec = docs.get(doc_id)

                        if existing_rec and existing_rec.get("ingestionStatus") == "indexed" and existing_rec.get("pdfSha256") == pdf_sha256 and mode not in {"retry_failed", "retry_ocr"}:
                            batch_stats["skippedAlreadyIndexed"] += 1
                            continue

                        diary_no = primary_meta.get("diaryNumber")
                        if not diary_no and "___" in bn:
                            diary_no = _clean_diary_no(bn.split("___", 1)[0])

                        pages = ext.get("pages") or []
                        header_fallback = extract_fallback_header_metadata(pages, filename=bn) if pages else {}
                        full_text_sample = "\n".join(p.get("text", "") for p in pages[:2])
                        detected_lang = detect_language(
                            full_text_sample,
                            declared_language=primary_meta.get("language"),
                            filename=bn,
                        )
                        case_name = _build_case_name(
                            primary_meta.get("petitioner"),
                            primary_meta.get("respondent"),
                            fallback=header_fallback.get("neutralCitation") or bn,
                        )
                        judgment_date = primary_meta.get("judgmentDate") or header_fallback.get("extractedJudgmentDate")
                        judgment_dates = primary_meta.get("judgmentDates") or ([judgment_date] if judgment_date else [])

                        # Duplicate analysis
                        duplicate_status = "unique"
                        duplicate_of = None
                        if pdf_sha256 in sha_to_doc_id and sha_to_doc_id[pdf_sha256] != doc_id and file_size > 0:
                            duplicate_status = "identical_pdf_duplicate"
                            duplicate_of = sha_to_doc_id[pdf_sha256]
                        elif diary_no and diary_no in diary_to_doc_ids:
                            other_docs = diary_to_doc_ids[diary_no] - {doc_id}
                            if other_docs:
                                duplicate_status = "same_diary_different_pdf"

                        doc_record: Dict[str, Any] = {
                            "internalDocumentId": doc_id,
                            "sourceDataset": "kaggle_sc_judgments",
                            "originalFilename": bn,
                            "originalPdfPath": pdf_rel_path,
                            "pdfSha256": pdf_sha256,
                            "fileSizeBytes": file_size,
                            "pageCount": ext.get("pageCount", 0),
                            "caseNumber": primary_meta.get("caseNumber"),
                            "diaryNumber": diary_no,
                            "petitioner": primary_meta.get("petitioner"),
                            "respondent": primary_meta.get("respondent"),
                            "petitionerAdvocate": primary_meta.get("petitionerAdvocate"),
                            "respondentAdvocate": primary_meta.get("respondentAdvocate"),
                            "caseName": case_name,
                            "benchMembers": primary_meta.get("benchMembers", []),
                            "judges": primary_meta.get("judges", []),
                            "judgmentDate": judgment_date,
                            "judgmentDates": judgment_dates,
                            "neutralCitation": header_fallback.get("neutralCitation"),
                            "officialCitation": header_fallback.get("officialCitation"),
                            "language": primary_meta.get("language") or detected_lang,
                            "detectedLanguage": detected_lang,
                            "court": "Supreme Court of India",
                            "documentType": primary_meta.get("judgmentType") or "Supreme Court Judgment",
                            "sourceUrl": DATASET_LICENSES["kaggle_sc_judgments"]["sourceUrl"],
                            "licenseId": DATASET_LICENSES["kaggle_sc_judgments"]["licenseId"],
                            "corpusId": corpus_id,
                            "licenseStatus": classified_ds["licenseStatus"],
                            "commercialUseAllowed": bool(classified_ds["commercialUseAllowed"]),
                            "redistributionAllowed": bool(classified_ds["redistributionAllowed"]),
                            "attributionRequired": bool(classified_ds["attributionRequired"]),
                            "attributionText": classified_ds["attributionText"],
                            "shareAlikeRequired": bool(classified_ds["shareAlikeRequired"]),
                            "permissionEvidenceRef": classified_ds.get("permissionEvidenceRef"),
                            "sourceMetadataRecords": meta_rows,
                            "orphanPdfWithoutCsvRow": len(meta_rows) == 0,
                            "duplicateStatus": duplicate_status,
                            "duplicateOfDocumentId": duplicate_of,
                            "extractionStatus": ext.get("status"),
                            "extractionMethod": ext.get("extractionMethod", "pypdf_digital"),
                            "ocrStatus": ext.get("ocrStatus", "digital_text_extracted"),
                            "ocrMetadata": ext.get("ocrMetadata"),
                            "ingestionStatus": ext.get("status"),
                            "chunkCount": 0,
                            "indexedVectorCount": 0,
                            "retryCount": int(existing_rec.get("retryCount") or 0) if existing_rec else 0,
                            "lastError": ext.get("error"),
                            "createdAt": existing_rec.get("createdAt") if existing_rec else _utc_now(),
                            "updatedAt": _utc_now(),
                        }

                        if ext.get("ocrStatus") == "ocr_completed":
                            batch_stats["ocrCompletedCount"] += 1

                        if not ext.get("valid"):
                            st = ext.get("status", "failed")
                            if st == "skipped_empty":
                                batch_stats["emptyPdfCount"] += 1
                            elif st == "ocr_required":
                                batch_stats["ocrRequiredCount"] += 1
                            elif st == "ocr_low_quality":
                                batch_stats["ocrLowQualityCount"] += 1
                            elif st == "ocr_failed":
                                batch_stats["ocrFailedCount"] += 1
                            elif st == "unsupported_language":
                                batch_stats["unsupportedLanguageCount"] += 1
                            else:
                                batch_stats["corruptPdfCount"] += 1
                            docs[doc_id] = doc_record
                            path_to_doc_id[pdf_rel_path] = doc_id
                            continue

                        if duplicate_status == "identical_pdf_duplicate":
                            if diary_no:
                                diary_to_doc_ids.setdefault(diary_no, set()).add(doc_id)
                            doc_record["ingestionStatus"] = "indexed"
                            doc_record["lastError"] = f"Identical PDF content already indexed as {duplicate_of}; skipped duplicate vectors."
                            batch_stats["duplicatePdfCount"] += 1
                            docs[doc_id] = doc_record
                            path_to_doc_id[pdf_rel_path] = doc_id
                            continue

                        sha_to_doc_id[pdf_sha256] = doc_id
                        if diary_no:
                            diary_to_doc_ids.setdefault(diary_no, set()).add(doc_id)

                        try:
                            chunks = chunk_supreme_court_judgment(doc_record, pages)
                            doc_record["chunkCount"] = len(chunks)
                            batch_stats["chunksGenerated"] += len(chunks)
                            self._append_local_chunks_index(chunks)

                            if not dry_run and chunks:
                                texts = [c["chunk_text"] for c in chunks]
                                vectors = None
                                last_embed_exc = None
                                for emb_attempt in range(1, 3):
                                    try:
                                        vectors = self.embedding_service.generate_batch_embeddings(
                                            texts,
                                            batch_size=embedding_batch_size,
                                            task_type="RETRIEVAL_DOCUMENT",
                                        )
                                        consecutive_network_failures = 0
                                        break
                                    except Exception as emb_exc:
                                        last_embed_exc = emb_exc
                                        if emb_attempt < 2:
                                            time.sleep(min(8.0, 2.0 * (consecutive_network_failures + 1)))
                                if vectors is None and last_embed_exc is not None:
                                    raise last_embed_exc
                                qdrant_points = []
                                for chunk, vec in zip(chunks, vectors):
                                    point_id = str(
                                        uuid.uuid5(
                                            uuid.NAMESPACE_DNS,
                                            f"nyaya.sc_kb.{doc_id}.{chunk['chunk_id']}",
                                        )
                                    )
                                    base_payload = {
                                        **chunk,
                                        "embedding_model": APPROVED_EMBEDDING_MODEL,
                                        "embedding_version": EMBEDDING_VERSION,
                                        "embedding_dimension": APPROVED_VECTOR_DIMENSION,
                                        "embedding_task_type": "RETRIEVAL_DOCUMENT",
                                    }
                                    qdrant_points.append({
                                        "id": point_id,
                                        "vector": vec,
                                        "payload": enrich_chunk_payload(
                                            base_payload,
                                            corpus_id=corpus_id,
                                            classified=classified_ds,
                                        ),
                                    })
                                t_q = time.time()
                                self.qdrant_service.upsert_points(target_collection, qdrant_points)
                                batch_stats["qdrantUpsertMsTotal"] += (time.time() - t_q) * 1000.0
                                batch_stats["qdrantUpsertOps"] += 1
                                doc_record["indexedVectorCount"] = len(qdrant_points)
                                batch_stats["vectorsUpserted"] += len(qdrant_points)
                                doc_record["ingestionStatus"] = "indexed"
                            else:
                                doc_record["ingestionStatus"] = "chunked"

                            batch_stats["indexedCount"] += 1
                            doc_record["lastError"] = None
                        except Exception as exc:
                            err_msg = f"{type(exc).__name__}: {exc}"
                            logger.warning("SC PDF ingestion failed for %s: %s", pdf_rel_path, err_msg)
                            doc_record["ingestionStatus"] = "failed"
                            doc_record["retryCount"] = int(doc_record.get("retryCount") or 0) + 1
                            doc_record["lastError"] = err_msg
                            batch_stats["failedCount"] += 1
                            state["totals"]["embeddingFailures"] = int(state["totals"].get("embeddingFailures") or 0) + 1
                            err_entry = {
                                "internalDocumentId": doc_id,
                                "filename": bn,
                                "stage": "embedding_or_qdrant",
                                "error": err_msg,
                                "at": _utc_now(),
                            }
                            batch_stats["errors"].append(err_entry)
                            state["recentErrors"] = ([err_entry] + state.get("recentErrors", []))[:30]
                            if "ConnectError" in err_msg or "Unavailable" in err_msg or "Timeout" in err_msg:
                                consecutive_network_failures += 1
                            else:
                                consecutive_network_failures = 0

                        docs[doc_id] = doc_record
                        path_to_doc_id[pdf_rel_path] = doc_id
                        if consecutive_network_failures >= 8:
                            batch_stats["pausedEarly"] = True
                            break

                    del extracted_list
                    gc.collect()

                    mem_sample = self._get_memory_stats()
                    if mem_sample.get("processMemoryMb") is not None:
                        batch_stats["peakMemoryMb"] = max(batch_stats["peakMemoryMb"], mem_sample["processMemoryMb"])
                    if mem_sample.get("ramAvailMb") is not None:
                        cur_min = batch_stats["minRamAvailMb"]
                        batch_stats["minRamAvailMb"] = mem_sample["ramAvailMb"] if cur_min is None else min(cur_min, mem_sample["ramAvailMb"])

                    if consecutive_network_failures >= 8:
                        logger.warning("Pausing batch cleanly after 8 consecutive network/provider failures.")
                        break

                    if batch_stats["processedCount"] - last_checkpoint_count >= 10:
                        last_checkpoint_count = batch_stats["processedCount"]
                        elapsed_now = max(0.01, time.time() - started)
                        batch_stats["pdfsPerMinute"] = round((batch_stats["processedCount"] / elapsed_now) * 60.0, 2)
                        batch_stats["embeddingsPerMinute"] = round((batch_stats["vectorsUpserted"] / elapsed_now) * 60.0, 2)
                        batch_stats["qdrantUpsertMsAvg"] = round(
                            batch_stats["qdrantUpsertMsTotal"] / max(1, batch_stats["qdrantUpsertOps"]), 2
                        )
                        self._recompute_totals(state, docs)
                        state["lastSuccessfulCheckpoint"] = {
                            "scArchiveIndex": state.get("nextArchiveIndex", 0),
                            "processedInBatch": batch_stats["processedCount"],
                            "at": _utc_now(),
                        }
                        self._save_docs_registry(docs)
                        self._save_state(state)

        finally:
            self._recompute_totals(state, docs)
            state["isRunning"] = False
            state["pauseRequested"] = False
            now_done = _utc_now()
            state["lastBatchCompletedAt"] = now_done
            state["lastSuccessfulCheckpoint"] = {
                "scArchiveIndex": state.get("nextArchiveIndex", 0),
                "at": now_done,
            }
            elapsed_final = max(0.01, time.time() - started)
            batch_stats["elapsedSeconds"] = round(elapsed_final, 2)
            batch_stats["pdfsPerMinute"] = round((batch_stats["processedCount"] / elapsed_final) * 60.0, 2)
            batch_stats["embeddingsPerMinute"] = round((batch_stats["vectorsUpserted"] / elapsed_final) * 60.0, 2)
            batch_stats["qdrantUpsertMsAvg"] = round(
                batch_stats["qdrantUpsertMsTotal"] / max(1, batch_stats["qdrantUpsertOps"]), 2
            )
            state["lastBatchReport"] = batch_stats
            self._save_docs_registry(docs)
            self._save_state(state)

        return {
            "status": "paused" if batch_stats["pausedEarly"] else "completed",
            "batch": batch_stats,
            "totals": state["totals"],
            "license": self.get_license_status()["datasets"]["kaggle_sc_judgments"],
        }

    # ------------------------------------------------------------------
    # IndicLegalQA Inspection, Reconciliation & Ingestion
    # ------------------------------------------------------------------
    @staticmethod
    def _norm_case_key(name: Optional[str]) -> str:
        return re.sub(r"[^a-z0-9]+", " ", (name or "").lower().replace(" vs.", " v.").replace(" vs ", " v ")).strip()

    @staticmethod
    def _clean_qa_text(value: Any) -> str:
        return re.sub(r"\s+", " ", str(value or "")).strip()

    def _get_existing_qa_point_ids(self, collection_name: Optional[str] = None) -> set:
        target_col = collection_name or get_collection_for_corpus(CORPUS_ACADEMIC, "qa")
        return self.qdrant_service.get_all_point_ids(target_col)

    def _reconcile_indic_legal_qa(self) -> Tuple[List[Dict[str, Any]], Dict[str, int]]:
        p_10k = self.repo_root / "IndicLegalQA Dataset_10K.json"
        p_rev = self.repo_root / "IndicLegalQA Dataset_10K_Revised.json"

        raw_10k = []
        if p_10k.is_file():
            with open(p_10k, "r", encoding="utf-8") as f:
                raw_10k = json.load(f)
        raw_rev = []
        if p_rev.is_file():
            with open(p_rev, "r", encoding="utf-8") as f:
                raw_rev = json.load(f)

        docs_registry = self._load_docs_registry()
        sc_case_lookup: Dict[str, str] = {}
        for did, doc in docs_registry.items():
            ck = self._norm_case_key(doc.get("caseName"))
            if ck and ck not in sc_case_lookup:
                sc_case_lookup[ck] = did

        invalid_skipped = 0
        duplicates_skipped = 0
        reconciled: Dict[Tuple[str, str], Dict[str, Any]] = {}

        for idx, item in enumerate(raw_10k):
            case_name = self._clean_qa_text(item.get("case_name"))
            question = self._clean_qa_text(item.get("question"))
            answer = self._clean_qa_text(item.get("answer"))
            jdate = self._clean_qa_text(item.get("judgment_date") or item.get("judgement_date")) or None
            ref_pdf = self._clean_qa_text(item.get("reference_pdf")) or None
            if not question or not answer:
                invalid_skipped += 1
                continue
            key = (case_name, question)
            if key not in reconciled:
                reconciled[key] = {
                    "caseName": case_name,
                    "judgmentDate": jdate,
                    "referencePdf": ref_pdf,
                    "question": question,
                    "answer10k": answer,
                    "answerRevised": None,
                    "datasetVariant": "10K",
                    "overlapStatus": "unique_10k",
                    "sourceIndices": {"10K": idx},
                }
            else:
                duplicates_skipped += 1

        for idx, item in enumerate(raw_rev):
            case_name = self._clean_qa_text(item.get("case_name"))
            question = self._clean_qa_text(item.get("question"))
            answer = self._clean_qa_text(item.get("answer"))
            jdate = self._clean_qa_text(item.get("judgement_date") or item.get("judgment_date")) or None
            if not question or not answer:
                invalid_skipped += 1
                continue
            key = (case_name, question)
            if key in reconciled:
                existing = reconciled[key]
                if "10K_Revised" in existing["sourceIndices"]:
                    duplicates_skipped += 1
                    continue
                existing["answerRevised"] = answer
                existing["datasetVariant"] = "both"
                existing["sourceIndices"]["10K_Revised"] = idx
                if not existing["judgmentDate"] and jdate:
                    existing["judgmentDate"] = jdate
                if existing["answer10k"] == answer:
                    existing["overlapStatus"] = "identical_both"
                else:
                    existing["overlapStatus"] = "revised_answer_differs"
            else:
                reconciled[key] = {
                    "caseName": case_name,
                    "judgmentDate": jdate,
                    "referencePdf": None,
                    "question": question,
                    "answer10k": None,
                    "answerRevised": answer,
                    "datasetVariant": "10K_Revised",
                    "overlapStatus": "unique_revised",
                    "sourceIndices": {"10K_Revised": idx},
                }

        records: List[Dict[str, Any]] = []
        missing_source_refs = 0
        for (case_name, question), rec in reconciled.items():
            qa_hash = hashlib.sha256(f"{case_name}\n{question}".encode("utf-8")).hexdigest()[:20]
            qa_id = f"indic_qa_{qa_hash}"
            preferred_answer = rec["answerRevised"] or rec["answer10k"] or ""
            matched_doc_id = sc_case_lookup.get(self._norm_case_key(case_name))
            has_source_ref = bool(rec["referencePdf"] or matched_doc_id or (case_name and rec["judgmentDate"]))
            if not has_source_ref:
                missing_source_refs += 1
            records.append({
                "qaId": qa_id,
                "sourceDataset": "indic_legal_qa",
                "licenseId": "CC BY 4.0",
                "datasetVariant": rec["datasetVariant"],
                "overlapStatus": rec["overlapStatus"],
                "caseName": case_name,
                "judgmentDate": rec["judgmentDate"],
                "referencePdf": rec["referencePdf"],
                "matchedDocumentId": matched_doc_id,
                "hasReliableSourceReference": has_source_ref,
                "question": question,
                "answer": preferred_answer,
                "original10kAnswer": rec["answer10k"],
                "revisedAnswer": rec["answerRevised"],
                "verificationStatus": "SECONDARY_QA_REFERENCE_NOT_PRIMARY_AUTHORITY",
                "chunkText": (
                    f"[IndicLegalQA | {case_name} | Date: {rec['judgmentDate'] or 'N/A'} | Variant: {rec['datasetVariant']}]\n"
                    f"Question: {question}\n"
                    f"Reference Answer: {preferred_answer}"
                ),
            })
        stats = {
            "raw10kCount": len(raw_10k),
            "rawRevisedCount": len(raw_rev),
            "invalidSkipped": invalid_skipped,
            "duplicatesSkipped": duplicates_skipped,
            "missingSourceRefs": missing_source_refs,
        }
        return records, stats

    def ingest_indic_legal_qa(
        self,
        limit: int = 200,
        batch_size: int = 20,
        dry_run: bool = False,
        retry_failed: bool = False,
        corpus: str = CORPUS_ACADEMIC,
    ) -> Dict[str, Any]:
        """
        Reconciles 10K & Revised IndicLegalQA files, enforces dual-corpus admission gate,
        skips already-indexed vectors in the resolved QA collection, and embeds remaining items.
        """
        corpus_id = normalize_corpus_id(corpus, strict=True)
        cfg = self._load_license_config()
        qa_ds = cfg["datasets"].get("indic_legal_qa", {"datasetId": "indic_legal_qa", "licenseId": "CC BY 4.0"})
        admitted, reason, classified_qa = validate_corpus_admission(
            target_corpus=corpus_id,
            record=qa_ds,
            admin_approved=bool(qa_ds.get("deploymentApproved")),
        )
        if not admitted:
            raise LicenseSafeguardError(reason)

        target_collection = get_collection_for_corpus(corpus_id, "qa")
        self._check_disk_space(min_free_mb=200)
        guard_mock = self.embedding_service.mock_mode or os.getenv("NYAYA_MOCK_QDRANT") == "1"
        if not dry_run and not guard_mock and not self.embedding_service.is_live_ready:
            return {
                "status": "blocked_missing_credentials",
                "message": "IndicLegalQA semantic ingestion blocked: NVIDIA_API_KEY missing.",
            }
        if not dry_run and not guard_mock:
            health = self.qdrant_service.check_health()
            if not health.get("qdrantReachable"):
                return {
                    "status": "blocked_qdrant_unreachable",
                    "message": f"Qdrant unreachable at {self.qdrant_service.url}",
                }
        self.qdrant_service.ensure_collection(target_collection)

        started = time.time()
        all_records, rec_stats = self._reconcile_indic_legal_qa()
        with open(self.qa_records_path, "w", encoding="utf-8") as f:
            for rec in all_records:
                rec["corpusId"] = corpus_id
                rec["licenseStatus"] = classified_qa["licenseStatus"]
                rec["commercialUseAllowed"] = bool(classified_qa["commercialUseAllowed"])
                f.write(json.dumps(rec, ensure_ascii=False) + "\n")

        existing_point_ids = self._get_existing_qa_point_ids(target_collection)
        failed_qa_ids = set()
        if retry_failed and self.qa_failures_path.is_file():
            try:
                with open(self.qa_failures_path, "r", encoding="utf-8") as ff:
                    failed_qa_ids = {item.get("qaId") for item in json.load(ff) if item.get("qaId")}
            except Exception:
                failed_qa_ids = set()

        pending_records: List[Dict[str, Any]] = []
        already_indexed_skipped = 0
        for rec in all_records:
            pid = str(uuid.uuid5(uuid.NAMESPACE_DNS, f"nyaya.indic_qa.{rec['qaId']}"))
            if retry_failed and failed_qa_ids:
                if rec["qaId"] in failed_qa_ids:
                    pending_records.append(rec)
                continue
            if pid in existing_point_ids:
                already_indexed_skipped += 1
                continue
            pending_records.append(rec)

        selected = pending_records[:limit] if limit > 0 else pending_records
        vectors_upserted = 0
        failed_batches = 0
        failed_records: List[Dict[str, Any]] = []
        paused_early = False

        state = self._load_state()
        if state.get("pauseRequested"):
            state["pauseRequested"] = False
            self._save_state(state)

        if not dry_run and selected:
            for i in range(0, len(selected), batch_size):
                cur_state = self._load_state()
                if cur_state.get("pauseRequested"):
                    paused_early = True
                    break

                batch = selected[i : i + batch_size]
                batch_ok = False
                last_exc: Optional[Exception] = None
                for attempt in range(1, 3):
                    try:
                        texts = [item["chunkText"] for item in batch]
                        vectors = self.embedding_service.generate_batch_embeddings(
                            texts, batch_size=batch_size, task_type="RETRIEVAL_DOCUMENT"
                        )
                        points = []
                        for item, vec in zip(batch, vectors):
                            pid = str(uuid.uuid5(uuid.NAMESPACE_DNS, f"nyaya.indic_qa.{item['qaId']}"))
                            base_payload = {
                                "qa_id": item["qaId"],
                                "source_dataset": "indic_legal_qa",
                                "dataset_variant": item["datasetVariant"],
                                "overlap_status": item["overlapStatus"],
                                "case_name": item["caseName"],
                                "judgment_date": item["judgmentDate"],
                                "reference_pdf": item["referencePdf"],
                                "matched_document_id": item.get("matchedDocumentId"),
                                "has_reliable_source_reference": item.get("hasReliableSourceReference", True),
                                "question": item["question"],
                                "answer": item["answer"],
                                "chunk_text": item["chunkText"],
                                "source_license": "CC BY 4.0",
                                "verification_status": item["verificationStatus"],
                                "embedding_model": APPROVED_EMBEDDING_MODEL,
                                "embedding_version": EMBEDDING_VERSION,
                                "embedding_dimension": APPROVED_VECTOR_DIMENSION,
                            }
                            points.append({
                                "id": pid,
                                "vector": vec,
                                "payload": enrich_chunk_payload(
                                    base_payload,
                                    corpus_id=corpus_id,
                                    classified=classified_qa,
                                ),
                            })
                        self.qdrant_service.upsert_points(target_collection, points)
                        vectors_upserted += len(points)
                        batch_ok = True
                        break
                    except Exception as exc:
                        last_exc = exc
                        if attempt < 2:
                            time.sleep(1.0)

                if not batch_ok:
                    failed_batches += 1
                    err_str = f"{type(last_exc).__name__}: {last_exc}"
                    logger.warning("IndicLegalQA batch embedding failed (%s-%s): %s", i, i + len(batch), err_str)
                    for item in batch:
                        failed_records.append({
                            "qaId": item["qaId"],
                            "caseName": item["caseName"],
                            "error": err_str,
                            "at": _utc_now(),
                        })

                if (i // batch_size + 1) % 5 == 0 or (i + len(batch)) >= len(selected):
                    total_qdrant_qa = self.qdrant_service.get_collection_point_count(target_collection)
                    state = self._load_state()
                    state["totals"]["qaRecordsProcessed"] = len(all_records)
                    state["totals"]["qaVectorsIndexed"] = total_qdrant_qa
                    state["totals"]["qaInvalidSkipped"] = rec_stats["invalidSkipped"]
                    state["totals"]["qaDuplicatesSkipped"] = rec_stats["duplicatesSkipped"]
                    state["totals"]["qaMissingSourceRefs"] = rec_stats["missingSourceRefs"]
                    state["totals"]["qaFailedRecords"] = len(failed_records)
                    state["lastSuccessfulQaCheckpoint"] = {
                        "processedInRun": i + len(batch),
                        "qdrantCount": total_qdrant_qa,
                        "collectionName": target_collection,
                        "corpusId": corpus_id,
                        "at": _utc_now(),
                    }
                    self._save_state(state)

        with open(self.qa_failures_path, "w", encoding="utf-8") as ff:
            json.dump(failed_records, ff, indent=2, ensure_ascii=False)

        live_qa_count = self.qdrant_service.get_collection_point_count(target_collection)
        state = self._load_state()
        state["totals"]["qaRecordsProcessed"] = len(all_records)
        state["totals"]["qaVectorsIndexed"] = live_qa_count
        state["totals"]["qaInvalidSkipped"] = rec_stats["invalidSkipped"]
        state["totals"]["qaDuplicatesSkipped"] = rec_stats["duplicatesSkipped"]
        state["totals"]["qaMissingSourceRefs"] = rec_stats["missingSourceRefs"]
        state["totals"]["qaFailedRecords"] = len(failed_records)
        self._save_state(state)

        return {
            "status": "paused" if paused_early else "completed",
            "corpusId": corpus_id,
            "collectionName": target_collection,
            "totalReconciledUniquePairs": len(all_records),
            "alreadyIndexedSkipped": already_indexed_skipped,
            "remainingBeforeRun": len(pending_records),
            "selectedForEmbedding": len(selected),
            "vectorsUpserted": vectors_upserted,
            "liveCollectionCount": live_qa_count,
            "invalidSkipped": rec_stats["invalidSkipped"],
            "duplicatesSkipped": rec_stats["duplicatesSkipped"],
            "missingSourceRefs": rec_stats["missingSourceRefs"],
            "failedBatches": failed_batches,
            "failedRecordsCount": len(failed_records),
            "elapsedSeconds": round(time.time() - started, 2),
        }

    def get_overview(self) -> Dict[str, Any]:
        state = self._load_state()
        discovery = None
        if self.discovery_service.report_path.is_file():
            try:
                with open(self.discovery_service.report_path, "r", encoding="utf-8") as f:
                    discovery = json.load(f)
            except Exception:
                discovery = None
        migration_report = None
        for mp in (self.metadata_dir / "phase20-migration-report.json", self.metadata_dir / "phase20-migration-dryrun.json"):
            if mp.is_file():
                try:
                    with open(mp, "r", encoding="utf-8") as f:
                        migration_report = json.load(f)
                    break
                except Exception:
                    pass
        qdrant_health = self.qdrant_service.check_health()
        qa_collection_info = self.qdrant_service.inspect_collection(QA_COLLECTION)
        dual_corpus_qdrant = self.qdrant_service.inspect_dual_corpus_collections()
        return {
            "activeDeploymentCorpus": settings.NYAYA_DEPLOYMENT_CORPUS,
            "state": state,
            "licenses": self.get_license_status(),
            "discovery": discovery,
            "migration": migration_report,
            "qdrant": {
                "reachable": qdrant_health.get("qdrantReachable"),
                "legalJudgmentChunks": qdrant_health.get("collections", {}).get(JUDGMENT_COLLECTION),
                "indicLegalQaChunks": qa_collection_info,
                "dualCorpus": dual_corpus_qdrant,
            },
            "ocr": {
                **self.ocr_service.get_status(),
                "kbCapabilities": self.local_pdf_ocr.get_kb_capabilities(),
            },
        }


default_sc_kb_ingestion_service = SupremeCourtKBIngestionService()
