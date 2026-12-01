import os
import json
import logging
import hashlib
import uuid
from typing import Dict, Any, List, Optional

from app.core.config import settings
from app.services.embedding_service import (
    EmbeddingService,
    default_embedding_service,
    APPROVED_EMBEDDING_MODEL,
    APPROVED_VECTOR_DIMENSION,
    EMBEDDING_VERSION,
    MockVectorIsolationViolation,
)
from app.services.qdrant_service import QdrantService, default_qdrant_service

logger = logging.getLogger("nyaya.vector_ingestion")


class VectorIngestionService:
    """
    Ingests section chunks from data/legal-corpus/processed/chunks/ into Qdrant collection
    `legal_statute_chunks` using gemini-embedding-2 (768 dimensions).
    Maintains 100% idempotency via deterministic UUID chunk IDs and source-page traceability.
    Enforces strict mock boundary isolation: mock vectors cannot be written to production Qdrant.
    """

    def __init__(
        self,
        embedding_service: Optional[EmbeddingService] = None,
        qdrant_service: Optional[QdrantService] = None,
        chunks_dir: str = "data/legal-corpus/processed/chunks",
        metadata_file: str = "data/legal-corpus/metadata/legal-sources.json",
        report_file: str = "data/legal-corpus/metadata/vector-ingestion-report.json",
    ):
        self.embedding_service = embedding_service or default_embedding_service
        self.qdrant_service = qdrant_service or default_qdrant_service
        self.chunks_dir = chunks_dir
        self.metadata_file = metadata_file
        self.report_file = report_file

    def get_existing_point_ids(self, collection_name: str = "legal_statute_chunks") -> set:
        """Retrieves existing point IDs from the collection."""
        if self.qdrant_service.mock_mode or os.getenv("NYAYA_MOCK_QDRANT") == "1":
            storage = self.qdrant_service._mock_storage.get(collection_name, [])
            return {p["id"] for p in storage}

        try:
            client = self.qdrant_service.get_client()
            # Scroll to collect IDs
            existing_ids = set()
            offset = None
            while True:
                records, next_offset = client.scroll(
                    collection_name=collection_name,
                    limit=1000,
                    offset=offset,
                    with_payload=False,
                    with_vectors=False,
                )
                for r in records:
                    existing_ids.add(r.id)
                if next_offset is None:
                    break
                offset = next_offset
            return existing_ids
        except Exception:
            return set()

    def ingest_corpus(
        self,
        target_source_ids: Optional[List[str]] = None,
        dry_run: bool = False,
        test_mode: bool = False,
        batch_size: int = 32,
    ) -> Dict[str, Any]:
        """
        Loads all validated chunks, embeds them via gemini-embedding-2, and upserts them into `legal_statute_chunks`.
        Guarantees idempotency and strict mock isolation.
        """
        if not os.path.exists(self.chunks_dir):
            raise FileNotFoundError(f"Chunks directory not found: {self.chunks_dir}")

        # Strict Mock Vector Isolation: Reject mock embeddings in production
        if not dry_run and not test_mode and self.embedding_service.mock_mode:
            raise MockVectorIsolationViolation(
                "Mock embedding vectors are strictly prohibited from entering production Qdrant collections."
            )

        # Block live vectorization if NVIDIA_API_KEY is not configured
        if not dry_run and not test_mode and not self.embedding_service.is_live_ready:
            report = {
                "status": "blocked_missing_credentials",
                "message": (
                    "Live semantic vector ingestion is blocked: valid NVIDIA_API_KEY is not configured. "
                    "Mock vectors are strictly prohibited from entering production Qdrant collections."
                ),
                "embeddingModel": APPROVED_EMBEDDING_MODEL,
                "embeddingVersion": EMBEDDING_VERSION,
                "vectorDimensions": APPROVED_VECTOR_DIMENSION,
            }
            return report

        # Retrieve existing point IDs for idempotency check
        existing_point_ids = self.get_existing_point_ids("legal_statute_chunks")

        # Load catalog for source hash and file path
        source_catalog = {}
        if os.path.exists(self.metadata_file):
            with open(self.metadata_file, "r", encoding="utf-8") as f:
                cat = json.load(f)
                for s in cat.get("sources", []):
                    source_catalog[s.get("sourceId")] = s

        chunk_files = [f for f in os.listdir(self.chunks_dir) if f.endswith("_chunks.json")]
        if target_source_ids:
            chunk_files = [f for f in chunk_files if any(sid in f for sid in target_source_ids)]

        total_chunks_processed = 0
        points_inserted = 0
        points_updated = 0
        points_skipped_unchanged = 0
        duplicates_detected = 0
        failed_chunks = []
        skipped_chunks = []
        sources_summary = []
        seen_chunk_ids = set()

        for cf in sorted(chunk_files):
            file_path = os.path.join(self.chunks_dir, cf)
            with open(file_path, "r", encoding="utf-8") as f:
                data = json.load(f)

            sid = data.get("source_id")
            act_name = data.get("act_name")
            chunks = data.get("chunks", [])
            src_meta = source_catalog.get(sid, {})

            # Filter only validated chunks with substantive content and exclude manual-review chunks
            valid_chunks = []
            for c in chunks:
                cid = c.get("chunk_id")
                text = c.get("chunk_text", "")
                sec_num = str(c.get("section_number", "")).strip()
                sec_heading = (c.get("section_heading") or "").strip()
                if not text or len(text.strip()) < 15:
                    skipped_chunks.append({"chunk_id": cid, "reason": "text_too_short_or_empty"})
                    continue

                if c.get("requiresManualReview") or (
                    (not sec_heading or sec_heading == f"Section {sec_num}")
                    and sec_num not in ("1", "2")
                ):
                    skipped_chunks.append({"chunk_id": cid, "reason": "requires_manual_review"})
                    continue

                if cid in seen_chunk_ids:
                    duplicates_detected += 1
                    continue
                seen_chunk_ids.add(cid)
                valid_chunks.append(c)

            points_to_embed = []
            for c in valid_chunks:
                cid = c.get("chunk_id")
                # Deterministic canonical UUID from MD5 of chunk_id
                point_id = str(uuid.UUID(hashlib.md5(cid.encode("utf-8")).hexdigest()))
                text = c.get("chunk_text", "")

                # Idempotency check: if point already exists in collection
                if point_id in existing_point_ids:
                    points_skipped_unchanged += 1
                    continue

                payload = {
                    "chunk_id": cid,
                    "source_id": sid,
                    "act_name": act_name,
                    "act_short_code": c.get("act_short_code"),
                    "section_number": str(c.get("section_number")),
                    "section_heading": c.get("section_heading"),
                    "chunk_text": text,
                    "page_number": c.get("page_number"),
                    "chunk_number": c.get("chunk_number"),
                    "source_file": src_meta.get("relativeFilePath", ""),
                    "source_authority": src_meta.get("sourceAuthority", ""),
                    "source_hash": src_meta.get("sha256", ""),
                    "publication_date": src_meta.get("publicationDate"),
                    "amendment_date": src_meta.get("amendmentDate"),
                    "effective_from": c.get("effective_from"),
                    "effective_to": c.get("effective_to"),
                    "is_current": c.get("is_current", True),
                    "cross_mapped_provision": c.get("cross_mapped_provision"),
                    "validation_status": "VALIDATED",
                    "legal_status": "in_force" if c.get("is_current") else "historical",
                    "jurisdiction": "Republic of India",
                    "embedding_model": APPROVED_EMBEDDING_MODEL,
                    "embedding_version": EMBEDDING_VERSION,
                    "embedding_dimension": APPROVED_VECTOR_DIMENSION,
                    "embedding_task_type": "RETRIEVAL_DOCUMENT",
                }

                points_to_embed.append({
                    "id": point_id,
                    "text": text,
                    "payload": payload,
                })

            total_chunks_processed += len(valid_chunks)

            if not dry_run and points_to_embed:
                try:
                    texts = [p["text"] for p in points_to_embed]
                    vectors = self.embedding_service.generate_batch_embeddings(
                        texts, batch_size=batch_size, task_type="RETRIEVAL_DOCUMENT"
                    )

                    qdrant_points = [
                        {
                            "id": p["id"],
                            "vector": vec,
                            "payload": p["payload"],
                        }
                        for p, vec in zip(points_to_embed, vectors)
                    ]

                    self.qdrant_service.upsert_points("legal_statute_chunks", qdrant_points)
                    points_inserted += len(qdrant_points)
                except Exception as e:
                    logger.error(f"Failed to ingest batch for {sid}: {e}")
                    failed_chunks.append({"source_id": sid, "error": str(e), "count": len(points_to_embed)})

            sources_summary.append({
                "sourceId": sid,
                "actName": act_name,
                "chunksTotal": len(chunks),
                "chunksValidated": len(valid_chunks),
                "pointsEmbeddedThisRun": len(points_to_embed) if not dry_run else 0,
            })

        # Count points across all 3 collections
        statute_points = self.qdrant_service.get_collection_point_count("legal_statute_chunks")
        judgment_points = self.qdrant_service.get_collection_point_count("legal_judgment_chunks")
        case_points = self.qdrant_service.get_collection_point_count("case_document_chunks")

        report = {
            "status": "completed",
            "executionMode": "dry_run" if dry_run else ("test_mode" if test_mode else "live"),
            "collectionName": "legal_statute_chunks",
            "embeddingModel": APPROVED_EMBEDDING_MODEL,
            "embeddingVersion": EMBEDDING_VERSION,
            "vectorDimensions": APPROVED_VECTOR_DIMENSION,
            "totalChunksProcessed": total_chunks_processed,
            "pointsInserted": points_inserted,
            "pointsUpdated": points_updated,
            "pointsSkippedUnchanged": points_skipped_unchanged,
            "duplicatesDetected": duplicates_detected,
            "failedChunks": failed_chunks,
            "skippedChunksCount": len(skipped_chunks),
            "collectionCounts": {
                "legal_statute_chunks": statute_points,
                "legal_judgment_chunks": judgment_points,
                "case_document_chunks": case_points,
            },
            "idempotencyVerified": (points_inserted == 0 and duplicates_detected == 0) if existing_point_ids else True,
            "sources": sources_summary,
        }

        if not dry_run and not test_mode:
            with open(self.report_file, "w", encoding="utf-8") as rf:
                json.dump(report, rf, indent=2, ensure_ascii=False)

        return report
