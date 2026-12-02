"""
Non-Destructive Dual-Corpus Audit, Backup, Dry-Run, and Resumable Backfill Service.

Classifies all existing vectors across:
  - legal_statute_chunks
  - legal_judgment_chunks
  - indic_legal_qa_chunks
and safely migrates verified/classified vectors into physically isolated dual-corpus
Qdrant collections WITHOUT modifying or deleting existing collections or vector IDs.
"""

from collections import Counter
import json
import logging
from pathlib import Path
import shutil
import time
from typing import Any, Dict, List, Optional

from app.core.legal_corpus import (
    CORPUS_ACADEMIC,
    CORPUS_COLLECTIONS,
    CORPUS_COMMERCIAL,
    LEGACY_TO_ACADEMIC_COLLECTIONS,
    LICENSE_STATUS_NON_COMMERCIAL,
    LICENSE_STATUS_REVIEW_REQUIRED,
    classify_source_record,
    enrich_chunk_payload,
    utc_now_iso,
    validate_corpus_admission,
)
from app.services.qdrant_service import QdrantService, default_qdrant_service
from app.services.sc_kb_discovery_service import resolve_repo_root

logger = logging.getLogger("nyaya.corpus_migration")


class CorpusMigrationService:
    def __init__(
        self,
        repo_root: Optional[Path] = None,
        qdrant_service: Optional[QdrantService] = None,
    ):
        self.repo_root = resolve_repo_root(repo_root)
        self.qdrant_service = qdrant_service or default_qdrant_service
        self.metadata_dir = self.repo_root / "data" / "legal-corpus" / "metadata"
        self.backups_dir = self.repo_root / "data" / "legal-corpus" / "backups"
        self.metadata_dir.mkdir(parents=True, exist_ok=True)
        self.backups_dir.mkdir(parents=True, exist_ok=True)
        self.dryrun_report_path = self.metadata_dir / "phase20-migration-dryrun.json"
        self.migration_report_path = self.metadata_dir / "phase20-migration-report.json"

    def _create_backup_snapshot(self, legacy_point_ids: Dict[str, List[str]]) -> Dict[str, Any]:
        ts_slug = time.strftime("%Y%m%d-%H%M%S", time.gmtime())
        backup_dir = self.backups_dir / f"pre-phase20-{ts_slug}"
        backup_dir.mkdir(parents=True, exist_ok=True)

        copied_files: List[str] = []
        for fname in (
            "sc-kb-state.json",
            "sc-kb-documents.json",
            "kb-license-config.json",
            "dataset-discovery-report.json",
            "legal-sources.json",
            "judgment-ingestion-report.json",
            "vector-ingestion-report.json",
        ):
            src = self.metadata_dir / fname
            if src.is_file():
                shutil.copy2(src, backup_dir / fname)
                copied_files.append(fname)

        qdrant_snapshot = {
            "capturedAt": utc_now_iso(),
            "qdrantUrl": self.qdrant_service.url,
            "collections": {
                col: {
                    "pointsCount": len(pids),
                    "pointIds": pids,
                }
                for col, pids in legacy_point_ids.items()
            },
        }
        with open(backup_dir / "qdrant-pre-migration-ids.json", "w", encoding="utf-8") as f:
            json.dump(qdrant_snapshot, f, indent=2)

        return {
            "backupDir": str(backup_dir.relative_to(self.repo_root)).replace("\\", "/"),
            "metadataFilesCopied": copied_files,
            "qdrantManifestFile": "qdrant-pre-migration-ids.json",
            "capturedAt": qdrant_snapshot["capturedAt"],
        }

    def _classify_point(self, source_col: str, payload: Dict[str, Any]) -> Dict[str, Any]:
        rec = dict(payload)
        if source_col == "indic_legal_qa_chunks" and not rec.get("source_dataset"):
            rec["source_dataset"] = "indic_legal_qa"
        classified = classify_source_record(rec)
        # Never automatically route any existing point into COMMERCIAL_ELIGIBLE unless BOTH verified evidence + admin clearance exist
        if classified["assignedCorpus"] == CORPUS_COMMERCIAL and not classified.get("permissionEvidenceRef"):
            classified["assignedCorpus"] = CORPUS_ACADEMIC
            classified["licenseStatus"] = LICENSE_STATUS_REVIEW_REQUIRED
            classified["commercialUseAllowed"] = False
        return classified

    def run_migration(self, *, dry_run: bool = True, batch_size: int = 128) -> Dict[str, Any]:
        """
        Audits existing collections and performs either:
          - dry_run=True: Zero Qdrant mutations; produces exact classification & migration counts.
          - dry_run=False: Creates backup snapshot + ensures isolated academic/commercial collections +
                           resumably copies vectors (with original IDs & embeddings) into isolated academic collections.
        """
        started = time.time()
        source_cols = (
            "legal_statute_chunks",
            "legal_judgment_chunks",
            "indic_legal_qa_chunks",
        )

        # 1. Read existing counts & inspect target collections without creating collections during dry-run
        before_counts: Dict[str, int] = {}
        for col in (*source_cols, "case_document_chunks"):
            before_counts[col] = self.qdrant_service.get_collection_point_count(col)

        for corpus_cols in CORPUS_COLLECTIONS.values():
            for col in corpus_cols.values():
                before_counts[col] = self.qdrant_service.get_collection_point_count(col)

        summary_counts = Counter()
        per_collection_breakdown: Dict[str, Dict[str, Any]] = {}
        legacy_point_ids: Dict[str, List[str]] = {c: [] for c in source_cols}

        if not dry_run:
            for corpus_cols in CORPUS_COLLECTIONS.values():
                for col in corpus_cols.values():
                    self.qdrant_service.ensure_collection(col)

        # Pre-load destination IDs to guarantee idempotency & duplicate avoidance
        existing_dest_ids: Dict[str, set[str]] = {}
        for src_col, dest_col in LEGACY_TO_ACADEMIC_COLLECTIONS.items():
            existing_dest_ids[dest_col] = self.qdrant_service.get_all_point_ids(dest_col)

        backup_info: Optional[Dict[str, Any]] = None
        if not dry_run:
            for src_col in source_cols:
                legacy_point_ids[src_col] = sorted(self.qdrant_service.get_all_point_ids(src_col))
            backup_info = self._create_backup_snapshot(legacy_point_ids)

        for src_col in source_cols:
            dest_academic_col = LEGACY_TO_ACADEMIC_COLLECTIONS[src_col]
            already_in_dest = existing_dest_ids.get(dest_academic_col, set())
            src_info = self.qdrant_service.inspect_collection(src_col)
            col_stats = Counter()
            source_breakdown = Counter()
            license_status_breakdown = Counter()

            if src_info.get("exists"):
                offset = None
                seen_ids_in_src: set[str] = set()
                while True:
                    pts, offset = self.qdrant_service.scroll_points(
                        src_col,
                        limit=batch_size,
                        offset=offset,
                        with_vectors=not dry_run,
                        with_payload=True,
                    )
                    if not pts:
                        break

                    upsert_batch: List[Dict[str, Any]] = []
                    for pt in pts:
                        pid = str(pt["id"])
                        payload = dict(pt.get("payload") or {})
                        if pid in seen_ids_in_src:
                            col_stats["duplicateVectors"] += 1
                            summary_counts["duplicateVectors"] += 1
                            continue
                        seen_ids_in_src.add(pid)
                        if dry_run:
                            legacy_point_ids[src_col].append(pid)

                        classified = self._classify_point(src_col, payload)
                        lic_status = classified["licenseStatus"]
                        license_status_breakdown[lic_status] += 1
                        source_breakdown[str(classified.get("sourceDataset") or "unknown")] += 1

                        has_missing_provenance = (
                            classified.get("licenseId") in {None, "", "MISSING"}
                            or bool(payload.get("missing_provenance"))
                        )
                        if has_missing_provenance:
                            col_stats["missingProvenance"] += 1
                            summary_counts["missingProvenance"] += 1

                        # Target academic only (existing datasets lack commercial permission evidence)
                        if classified["assignedCorpus"] == CORPUS_COMMERCIAL and classified.get("permissionEvidenceRef"):
                            col_stats["commercialEligible"] += 1
                            summary_counts["commercialEligible"] += 1
                        else:
                            col_stats["academicClassified"] += 1
                            summary_counts["academicClassified"] += 1
                            col_stats["restrictedVectors"] += 1
                            summary_counts["restrictedVectors"] += 1

                        if lic_status == LICENSE_STATUS_REVIEW_REQUIRED:
                            col_stats["reviewRequired"] += 1
                            summary_counts["reviewRequired"] += 1
                        elif lic_status == LICENSE_STATUS_NON_COMMERCIAL:
                            col_stats["nonCommercialOnly"] += 1
                            summary_counts["nonCommercialOnly"] += 1

                        if pid in already_in_dest:
                            col_stats["alreadyMigratedSkipped"] += 1
                            summary_counts["alreadyMigratedSkipped"] += 1
                            continue

                        col_stats["vectorsRequiringMigration"] += 1
                        summary_counts["vectorsRequiringMigration"] += 1

                        if not dry_run:
                            admitted, reason, _ = validate_corpus_admission(
                                target_corpus=CORPUS_ACADEMIC,
                                record=classified,
                                admin_approved=True,
                            )
                            if not admitted:
                                col_stats["admissionBlocked"] += 1
                                summary_counts["admissionBlocked"] += 1
                                logger.warning("Migration admission blocked for %s: %s", pid, reason)
                                continue

                            vec = pt.get("vector")
                            if not vec:
                                col_stats["missingVectorSkipped"] += 1
                                summary_counts["missingVectorSkipped"] += 1
                                continue

                            enriched = enrich_chunk_payload(
                                payload,
                                corpus_id=CORPUS_ACADEMIC,
                                classified=classified,
                            )
                            upsert_batch.append({
                                "id": pid,
                                "vector": vec,
                                "payload": enriched,
                            })

                    if not dry_run and upsert_batch:
                        self.qdrant_service.upsert_points(dest_academic_col, upsert_batch)
                        col_stats["vectorsMigrated"] += len(upsert_batch)
                        summary_counts["vectorsMigrated"] += len(upsert_batch)
                        for item in upsert_batch:
                            already_in_dest.add(str(item["id"]))

                    if offset is None:
                        break

            per_collection_breakdown[src_col] = {
                "targetAcademicCollection": dest_academic_col,
                "targetCommercialCollection": CORPUS_COLLECTIONS[CORPUS_COMMERCIAL][
                    "statutes" if "statute" in src_col else ("qa" if "qa" in src_col else "judgments")
                ],
                "sourcePointCount": before_counts.get(src_col, 0),
                "counts": dict(col_stats),
                "licenseStatusBreakdown": dict(license_status_breakdown),
                "sourceBreakdown": dict(source_breakdown),
            }

        after_counts: Dict[str, int] = {}
        for col in (*source_cols, "case_document_chunks"):
            after_counts[col] = self.qdrant_service.get_collection_point_count(col)
        for corpus_cols in CORPUS_COLLECTIONS.values():
            for col in corpus_cols.values():
                after_counts[col] = self.qdrant_service.get_collection_point_count(col)

        report = {
            "status": "dry_run_completed" if dry_run else "migration_completed",
            "dryRun": dry_run,
            "executedAt": utc_now_iso(),
            "elapsedSeconds": round(time.time() - started, 2),
            "legacyCollectionsPreserved": True,
            "commercialCorpusPointsCount": sum(
                after_counts.get(c, 0) for c in CORPUS_COLLECTIONS[CORPUS_COMMERCIAL].values()
            ),
            "summary": {
                "totalScannedVectors": sum(before_counts.get(c, 0) for c in source_cols),
                "academicClassified": summary_counts["academicClassified"],
                "commercialEligible": summary_counts["commercialEligible"],
                "reviewRequired": summary_counts["reviewRequired"],
                "nonCommercialOnly": summary_counts["nonCommercialOnly"],
                "missingProvenance": summary_counts["missingProvenance"],
                "duplicateVectors": summary_counts["duplicateVectors"],
                "vectorsRequiringMigration": summary_counts["vectorsRequiringMigration"],
                "alreadyMigratedSkipped": summary_counts["alreadyMigratedSkipped"],
                "vectorsMigrated": summary_counts["vectorsMigrated"],
                "restrictedVectors": summary_counts["restrictedVectors"],
            },
            "beforeCounts": before_counts,
            "afterCounts": after_counts,
            "perCollectionBreakdown": per_collection_breakdown,
            "backup": backup_info,
        }

        target_path = self.dryrun_report_path if dry_run else self.migration_report_path
        with open(target_path, "w", encoding="utf-8") as f:
            json.dump(report, f, indent=2, ensure_ascii=False)
        return report


default_corpus_migration_service = CorpusMigrationService()
