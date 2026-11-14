import os
import json
import logging
import hashlib
from typing import Dict, Any, List, Optional

from app.core.config import settings
from app.services.embedding_service import EmbeddingService, default_embedding_service
from app.services.qdrant_service import QdrantService, default_qdrant_service

logger = logging.getLogger("nyaya.vector_ingestion")


class VectorIngestionService:
    """
    Ingests section chunks from data/legal-corpus/processed/chunks/ into Qdrant collection
    `legal_statute_chunks`.
    Maintains 100% idempotency via deterministic chunk IDs and source-page traceability.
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

    def ingest_corpus(
        self,
        target_source_ids: Optional[List[str]] = None,
        dry_run: bool = False,
        batch_size: int = 32,
    ) -> Dict[str, Any]:
        """
        Loads all validated chunks, embeds them, and upserts them into `legal_statute_chunks`.
        """
        if not os.path.exists(self.chunks_dir):
            raise FileNotFoundError(f"Chunks directory not found: {self.chunks_dir}")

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
        total_vectors_upserted = 0
        sources_summary = []

        for cf in sorted(chunk_files):
            file_path = os.path.join(self.chunks_dir, cf)
            with open(file_path, "r", encoding="utf-8") as f:
                data = json.load(f)

            sid = data.get("source_id")
            act_name = data.get("act_name")
            chunks = data.get("chunks", [])
            src_meta = source_catalog.get(sid, {})

            # Filter only validated chunks
            valid_chunks = [c for c in chunks if c.get("chunk_text") and len(c.get("chunk_text", "").strip()) >= 15]

            points_to_upsert = []
            for c in valid_chunks:
                cid = c.get("chunk_id")
                # Deterministic UUID or string ID for Qdrant
                # Generate deterministic 32-char hex string from chunk_id
                point_id = hashlib.md5(cid.encode("utf-8")).hexdigest()
                text = c.get("chunk_text", "")

                # Construct rich legal payload adhering to database-schema.md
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
                    "source_hash": src_meta.get("sha256", ""),
                    "effective_from": c.get("effective_from"),
                    "effective_to": c.get("effective_to"),
                    "is_current": c.get("is_current", True),
                    "cross_mapped_provision": c.get("cross_mapped_provision"),
                    "validation_status": "VALIDATED",
                    "legal_status": "in_force" if c.get("is_current") else "historical",
                    "jurisdiction": "Republic of India",
                }

                points_to_upsert.append({
                    "id": point_id,
                    "text": text,
                    "payload": payload,
                })

            total_chunks_processed += len(valid_chunks)

            if not dry_run and points_to_upsert:
                # Generate embeddings in batches
                texts = [p["text"] for p in points_to_upsert]
                vectors = self.embedding_service.generate_batch_embeddings(
                    texts, task_type="RETRIEVAL_DOCUMENT", batch_size=batch_size
                )

                qdrant_points = [
                    {
                        "id": p["id"],
                        "vector": vec,
                        "payload": p["payload"],
                    }
                    for p, vec in zip(points_to_upsert, vectors)
                ]

                upsert_res = self.qdrant_service.upsert_points("legal_statute_chunks", qdrant_points)
                total_vectors_upserted += len(qdrant_points)

            sources_summary.append({
                "sourceId": sid,
                "actName": act_name,
                "chunksTotal": len(chunks),
                "chunksValidated": len(valid_chunks),
                "pointsPrepared": len(points_to_upsert),
            })

        report = {
            "executionMode": "dry_run" if dry_run else "live",
            "collectionName": "legal_statute_chunks",
            "totalChunksProcessed": total_chunks_processed,
            "totalVectorsUpserted": total_vectors_upserted if not dry_run else 0,
            "sources": sources_summary,
        }

        if not dry_run:
            with open(self.report_file, "w", encoding="utf-8") as rf:
                json.dump(report, rf, indent=2, ensure_ascii=False)

        return report
