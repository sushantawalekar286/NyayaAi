import argparse
import json
import sys
from pathlib import Path

AI_ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(AI_ROOT))

from app.core.legal_corpus import CORPUS_ACADEMIC, normalize_corpus_id
from app.services.corpus_migration_service import default_corpus_migration_service
from app.services.judgment_retrieval_service import default_judgment_retrieval_service
from app.services.sc_kb_discovery_service import default_sc_kb_discovery_service
from app.services.sc_kb_ingestion_service import (
    LicenseSafeguardError,
    default_sc_kb_ingestion_service,
)


def main() -> int:
    parser = argparse.ArgumentParser(description="NyayaAI Dual-Corpus Supreme Court Knowledge Base CLI")
    sub = parser.add_subparsers(dest="command", required=True)

    sub.add_parser("discover", help="Discover and inspect downloaded datasets")

    p_approve = sub.add_parser("approve-license", help="Approve or review dataset license for target corpus")
    p_approve.add_argument("--dataset", required=True, choices=["kaggle_sc_judgments", "indic_legal_qa"])
    p_approve.add_argument("--approved", action="store_true")
    p_approve.add_argument("--revoke", action="store_true")
    p_approve.add_argument("--by", default="admin-cli")
    p_approve.add_argument("--notes", default=None)
    p_approve.add_argument("--evidence", default=None, help="Permission evidence reference URL/document")
    p_approve.add_argument("--target-corpus", default=None, help="Target corpus (academic or commercial)")
    p_approve.add_argument("--license-status", default=None, help="Explicit license status")
    p_approve.add_argument("--action", default=None, choices=["approve_academic", "approve_commercial", "reject"])

    p_sc = sub.add_parser("ingest-sc", help="Ingest a controlled batch of Supreme Court PDFs")
    p_sc.add_argument("--corpus", default="academic", help="Target corpus: academic | commercial")
    p_sc.add_argument("--mode", default="sample", choices=["sample", "new", "resume", "retry_failed", "retry_ocr", "full"])
    p_sc.add_argument("--batch-size", type=int, default=120)
    p_sc.add_argument("--embedding-batch-size", type=int, default=16)
    p_sc.add_argument("--max-workers", type=int, default=1)
    p_sc.add_argument("--acknowledge-non-commercial", action="store_true")
    p_sc.add_argument("--dry-run", action="store_true")

    sub.add_parser("pause", help="Request ingestion pause between batches")
    sub.add_parser("status", help="Show current KB ingestion overview")

    p_qa = sub.add_parser("ingest-qa", help="Reconcile and ingest IndicLegalQA records (limit=0 for all remaining)")
    p_qa.add_argument("--corpus", default="academic", help="Target corpus: academic | commercial")
    p_qa.add_argument("--limit", type=int, default=200)
    p_qa.add_argument("--batch-size", type=int, default=32)
    p_qa.add_argument("--dry-run", action="store_true")
    p_qa.add_argument("--retry-failed", action="store_true")

    p_mig = sub.add_parser("migrate-corpus", help="Audit, dry-run, or execute non-destructive dual-corpus Qdrant migration")
    p_mig.add_argument("--execute", action="store_true", help="Perform live backfill (default is --dry-run)")
    p_mig.add_argument("--dry-run", action="store_true", help="Run read-only classification audit without Qdrant mutations")
    p_mig.add_argument("--batch-size", type=int, default=128)

    p_eval = sub.add_parser("eval-qa", help="Evaluate retrieval using IndicLegalQA questions")
    p_eval.add_argument("--sample-size", type=int, default=10)

    args = parser.parse_args()

    try:
        if args.command == "discover":
            out = default_sc_kb_discovery_service.discover_all(save_report=True)
        elif args.command == "approve-license":
            approved = False if args.revoke else bool(args.approved)
            out = default_sc_kb_ingestion_service.set_license_approval(
                dataset_id=args.dataset,
                approved=approved,
                approved_by=args.by,
                notes=args.notes,
                permission_evidence_ref=args.evidence,
                target_corpus=args.target_corpus,
                target_license_status=args.license_status,
                action=args.action,
            )
        elif args.command == "ingest-sc":
            corpus_id = normalize_corpus_id(args.corpus, default_corpus=CORPUS_ACADEMIC, strict=True)
            out = default_sc_kb_ingestion_service.ingest_supreme_court_batch(
                batch_size=args.batch_size,
                mode=args.mode,
                acknowledge_non_commercial=args.acknowledge_non_commercial,
                dry_run=args.dry_run,
                embedding_batch_size=args.embedding_batch_size,
                max_workers=args.max_workers,
                corpus=corpus_id,
            )
        elif args.command == "pause":
            out = default_sc_kb_ingestion_service.request_pause()
        elif args.command == "status":
            out = default_sc_kb_ingestion_service.get_overview()
        elif args.command == "ingest-qa":
            corpus_id = normalize_corpus_id(args.corpus, default_corpus=CORPUS_ACADEMIC, strict=True)
            out = default_sc_kb_ingestion_service.ingest_indic_legal_qa(
                limit=args.limit,
                batch_size=args.batch_size,
                dry_run=args.dry_run,
                retry_failed=args.retry_failed,
                corpus=corpus_id,
            )
        elif args.command == "migrate-corpus":
            dry = False if args.execute and not args.dry_run else True
            out = default_corpus_migration_service.run_migration(
                dry_run=dry,
                batch_size=args.batch_size,
            )
        elif args.command == "eval-qa":
            out = default_judgment_retrieval_service.evaluate_with_indic_qa(sample_size=args.sample_size)
        else:
            return 1
    except (LicenseSafeguardError, ValueError) as exc:
        print(json.dumps({"success": False, "error": str(exc)}, indent=2, ensure_ascii=False))
        return 2

    print(json.dumps(out, indent=2, ensure_ascii=False))
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
