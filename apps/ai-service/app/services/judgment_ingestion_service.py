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

logger = logging.getLogger("nyaya.judgment_ingestion")


class JudgmentIngestionService:
    """
    Ingests Indian court judgments into Qdrant collection `legal_judgment_chunks`
    using gemini-embedding-2 (768 dimensions, Cosine distance).
    Chunks by authoritative paragraph numbers and key judicial analytical segments.
    Enforces deterministic UUIDv5 points, strict mock boundary isolation, and idempotency.
    """

    def __init__(
        self,
        embedding_service: Optional[EmbeddingService] = None,
        qdrant_service: Optional[QdrantService] = None,
        judgments_dir: str = "data/legal-corpus/raw/supreme-court-judgments",
        judgments_dirs: Optional[List[str]] = None,
        report_file: str = "data/legal-corpus/metadata/judgment-ingestion-report.json",
    ):
        self.embedding_service = embedding_service or default_embedding_service
        self.qdrant_service = qdrant_service or default_qdrant_service
        self.judgments_dir = judgments_dir
        self.judgments_dirs = judgments_dirs or [
            judgments_dir,
            "data/legal-corpus/raw/high-court-judgments",
        ]
        self.report_file = report_file

    def get_existing_point_ids(self, collection_name: str = "legal_judgment_chunks") -> set:
        """Retrieves existing point IDs from the collection."""
        if self.qdrant_service.mock_mode or os.getenv("NYAYA_MOCK_QDRANT") == "1":
            storage = self.qdrant_service._mock_storage.get(collection_name, [])
            return {p["id"] for p in storage}

        try:
            client = self.qdrant_service.get_client()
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
        except Exception as e:
            logger.warning(f"Failed to scroll Qdrant points: {e}")
            return set()

    def create_chunks_for_judgment(self, judgment_data: Dict[str, Any]) -> List[Dict[str, Any]]:
        """
        Decomposes a judgment into authoritative paragraph chunks and core analytical chunks.
        """
        chunks = []
        case_name = judgment_data.get("caseName", "")
        neutral_cit = judgment_data.get("neutralCitation", "")
        official_cit = judgment_data.get("officialCitation", "")
        court = judgment_data.get("court", "Supreme Court of India")
        judgment_date = judgment_data.get("judgmentDate", "")
        statutory_provisions = judgment_data.get("statutoryProvisionsCited", [])
        precedent_class = judgment_data.get("precedentClassification", "binding")
        case_number = judgment_data.get("caseNumber", "")
        bench_members = judgment_data.get("benchMembers", [])
        source_id = str(judgment_data.get("sourceId") or judgment_data.get("_id") or "")

        # Citation slug for chunk ID
        cit_slug = (neutral_cit or official_cit).replace(" ", "_").replace("(", "").replace(")", "").replace(".", "").lower()

        # 1. Authoritative Paragraphs
        for para in judgment_data.get("authoritativeParagraphs", []):
            para_num = para.get("paraNumber")
            text = para.get("text", "").strip()
            if not text:
                continue

            chunk_id = f"chunk_{cit_slug}_para_{para_num}"
            chunks.append({
                "chunk_id": chunk_id,
                "para_number": para_num,
                "chunk_text": text,
                "segment_type": "authoritative_paragraph",
                "case_name": case_name,
                "court": court,
                "neutral_citation": neutral_cit,
                "official_citation": official_cit,
                "case_number": case_number,
                "judgment_date": judgment_date,
                "bench_members": bench_members,
                "statutory_provisions": statutory_provisions,
                "precedent_classification": precedent_class,
                "source_id": source_id,
            })

        # 2. Ratio Decidendi Chunk (Segment para 0)
        ratio_text = judgment_data.get("ratioDecidendi", "").strip()
        if ratio_text:
            chunks.append({
                "chunk_id": f"chunk_{cit_slug}_ratio",
                "para_number": 0,
                "chunk_text": f"RATIO DECIDENDI: {ratio_text}",
                "segment_type": "ratio_decidendi",
                "case_name": case_name,
                "court": court,
                "neutral_citation": neutral_cit,
                "official_citation": official_cit,
                "case_number": case_number,
                "judgment_date": judgment_date,
                "bench_members": bench_members,
                "statutory_provisions": statutory_provisions,
                "precedent_classification": precedent_class,
                "source_id": source_id,
            })

        # 3. Court Reasoning Chunk
        reasoning_text = judgment_data.get("courtReasoning", "").strip()
        if reasoning_text:
            chunks.append({
                "chunk_id": f"chunk_{cit_slug}_reasoning",
                "para_number": -1,
                "chunk_text": f"COURT REASONING: {reasoning_text}",
                "segment_type": "court_reasoning",
                "case_name": case_name,
                "court": court,
                "neutral_citation": neutral_cit,
                "official_citation": official_cit,
                "case_number": case_number,
                "judgment_date": judgment_date,
                "bench_members": bench_members,
                "statutory_provisions": statutory_provisions,
                "precedent_classification": precedent_class,
                "source_id": source_id,
            })

        return chunks

    def ingest_judgments(
        self,
        dry_run: bool = False,
        test_mode: bool = False,
        batch_size: int = 16,
    ) -> Dict[str, Any]:
        """
        Loads all judgment files, chunks them, embeds with gemini-embedding-2,
        and upserts points into `legal_judgment_chunks`.
        """
        if not os.path.exists(self.judgments_dir):
            raise FileNotFoundError(f"Judgments directory not found: {self.judgments_dir}")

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
                    "Live semantic judgment ingestion is blocked: valid NVIDIA_API_KEY is not configured. "
                    "Mock vectors are strictly prohibited from entering production Qdrant collections."
                ),
                "embeddingModel": APPROVED_EMBEDDING_MODEL,
                "embeddingVersion": EMBEDDING_VERSION,
                "vectorDimensions": APPROVED_VECTOR_DIMENSION,
            }
            return report

        existing_point_ids = self.get_existing_point_ids("legal_judgment_chunks")

        files_to_process = []
        for d in self.judgments_dirs:
            if os.path.exists(d):
                for f_name in sorted(os.listdir(d)):
                    if f_name.endswith(".json"):
                        files_to_process.append((os.path.join(d, f_name), f_name))

        total_chunks_processed = 0
        points_inserted = 0
        points_skipped_unchanged = 0
        duplicates_detected = 0
        failed_chunks = []
        judgments_summary = []
        seen_chunk_ids = set()

        for file_path, f_name in files_to_process:
            with open(file_path, "r", encoding="utf-8") as f:
                j_data = json.load(f)

            has_primary_provenance = bool(
                j_data.get("sourceUrl") and (j_data.get("sourcePdf") or j_data.get("pdfUrl"))
            )
            missing_provenance = []
            if not j_data.get("sourceUrl"):
                missing_provenance.append("sourceUrl")
            if not (j_data.get("sourcePdf") or j_data.get("pdfUrl")):
                missing_provenance.append("primaryPdfSource")
            effective_verification_status = (
                j_data.get("verificationStatus", "VERIFIED")
                if has_primary_provenance
                else "PENDING_VERIFICATION"
            )

            chunks = self.create_chunks_for_judgment(j_data)
            points_to_embed = []

            for c in chunks:
                cid = c["chunk_id"]
                if cid in seen_chunk_ids:
                    duplicates_detected += 1
                    continue
                seen_chunk_ids.add(cid)

                # Deterministic UUIDv5
                point_id = str(uuid.uuid5(uuid.NAMESPACE_DNS, f"nyaya.judgment.{cid}"))

                if point_id in existing_point_ids:
                    points_skipped_unchanged += 1
                    continue

                payload = {
                    "chunk_id": cid,
                    "case_name": c["case_name"],
                    "court": c["court"],
                    "neutral_citation": c["neutral_citation"],
                    "official_citation": c["official_citation"],
                    "case_number": c["case_number"],
                    "judgment_date": c["judgment_date"],
                    "para_number": c["para_number"],
                    "chunk_text": c["chunk_text"],
                    "segment_type": c["segment_type"],
                    "statutory_provisions": c["statutory_provisions"],
                    "precedent_classification": c["precedent_classification"],
                    "bench_members": c.get("bench_members", []),
                    "source_id": c.get("source_id", ""),
                    # Also include camelCase mirrors for seamless consumer compatibility
                    "caseName": c["case_name"],
                    "neutralCitation": c["neutral_citation"],
                    "officialCitation": c["official_citation"],
                    "judgmentDate": c["judgment_date"],
                    "paraNumber": c["para_number"],
                    "statutoryProvisionsCited": c["statutory_provisions"],
                    "precedentClassification": c["precedent_classification"],
                    "benchMembers": c.get("bench_members", []),
                    "sourceFile": f_name,
                    "source_url": j_data.get("sourceUrl"),
                    "missing_provenance": missing_provenance,
                    "verification_status": effective_verification_status,
                    "embedding_model": APPROVED_EMBEDDING_MODEL,
                    "embedding_version": EMBEDDING_VERSION,
                    "embedding_dimension": APPROVED_VECTOR_DIMENSION,
                    "embedding_task_type": "RETRIEVAL_DOCUMENT",
                }

                points_to_embed.append({
                    "id": point_id,
                    "text": c["chunk_text"],
                    "payload": payload,
                })

            total_chunks_processed += len(chunks)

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

                    self.qdrant_service.upsert_points("legal_judgment_chunks", qdrant_points)
                    points_inserted += len(qdrant_points)
                except Exception as e:
                    logger.error(f"Failed to ingest judgment {f_name}: {e}")
                    failed_chunks.append({"file": f_name, "error": str(e), "count": len(points_to_embed)})

            judgments_summary.append({
                "file": f_name,
                "caseName": j_data.get("caseName"),
                "citation": j_data.get("neutralCitation") or j_data.get("officialCitation"),
                "chunksTotal": len(chunks),
                "pointsEmbedded": len(points_to_embed) if not dry_run else 0,
            })

        total_points = self.qdrant_service.get_collection_point_count("legal_judgment_chunks")

        report = {
            "status": "completed",
            "executionMode": "dry_run" if dry_run else ("test_mode" if test_mode else "live"),
            "collectionName": "legal_judgment_chunks",
            "embeddingModel": APPROVED_EMBEDDING_MODEL,
            "embeddingVersion": EMBEDDING_VERSION,
            "vectorDimensions": APPROVED_VECTOR_DIMENSION,
            "totalChunksProcessed": total_chunks_processed,
            "pointsInserted": points_inserted,
            "pointsSkippedUnchanged": points_skipped_unchanged,
            "duplicatesDetected": duplicates_detected,
            "failedChunks": failed_chunks,
            "collectionPointCount": total_points,
            "idempotencyVerified": (points_inserted == 0 and duplicates_detected == 0) if existing_point_ids else True,
            "judgments": judgments_summary,
        }

        if not dry_run and not test_mode:
            os.makedirs(os.path.dirname(self.report_file), exist_ok=True)
            with open(self.report_file, "w", encoding="utf-8") as rf:
                json.dump(report, rf, indent=2, ensure_ascii=False)

        return report
