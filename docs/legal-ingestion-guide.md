# NyayaAI – Legal PDF Ingestion & Corpus Guide

> **Document Status: OPERATIONAL GUIDE (Phase 5)**  
> **Audience:** System Administrators, AI Engineers, and DevOps Contributors  

---

## 1. Pipeline Overview

The legal ingestion pipeline converts registered legal PDFs into normalized, chunked statutory provisions for downstream persistence and proposed vector indexing. Semantic readiness is not implied by successful extraction or chunking.

```
data/legal-corpus/raw/ (*.pdf)
        │
        ▼
[pdf_extractor.py]
  - Validates %PDF- magic bytes and unencrypted integrity
  - Extracts text per page preserving exact 1-indexed page bounds
  - Detects scanned/image-only PDFs (flags requires_ocr=True)
  - Saves raw extraction to processed/extracted-text/{source_id}_extracted.json
        │
        ▼
[text_cleaner.py]
  - Normalizes Unicode typographic characters, smart quotes, and dashes
  - Removes recurring gazette banners and page headers
  - Normalizes blank lines while strictly preserving legal text and subsection labels
  - Saves cleaned text to processed/cleaned-text/{source_id}_cleaned.json
        │
        ▼
[statute_parser.py]
  - Identifies Chapter, Section number, Heading, Subsections (1), (2), Clauses (a), (b)
  - Extracts penalty/punishment clauses
  - Enforces temporal validity (effectiveFrom, effectiveTo, isCurrent)
  - Injects cross-statutory mappings (BNS ↔ IPC, BNSS ↔ CrPC, BSA ↔ IEA)
        │
        ▼
[chunker.py]
  - Generates section-bounded deterministic chunks (chunk_{act}_{sec}_{idx})
  - Saves structured chunks to processed/chunks/{source_id}_chunks.json
        │
        ▼
[legalSync.service.js] (Node.js Gateway)
  - Bulk upsert into MongoDB collections: legal_sources and legal_provisions
  - 100% idempotent (unique compound index on { actShortCode: 1, sectionNumber: 1 })
```

---

## 2. Ingestion Execution Commands

### 2.1 Dry-Run Ingestion (Not Currently Side-Effect Free)
Do not run `run_ingestion_pipeline(dry_run=True)` as a read-only check. The current implementation creates output directories and calls `create_corpus_chunks`, which writes or overwrites `data/legal-corpus/processed/chunks/{source_id}_chunks.json` even in dry-run mode. It avoids writing the extracted/cleaned JSON files and ingestion report, but it does not keep chunk generation in memory. This audit did not execute the pipeline.

### 2.2 Live Pipeline Ingestion (Batch Mode)
Processes all registered legal sources in `data/legal-corpus/metadata/legal-sources.json`, saving extracted texts and chunk files:

> A live run writes extracted/cleaned/chunk outputs and updates ingestion metadata. Review and back up those generated artifacts before running; no live ingestion was performed during the current audit.

```bash
python -c "
import os, sys
sys.path.insert(0, 'apps/ai-service')
from app.services.ingestion_manager import run_ingestion_pipeline
report = run_ingestion_pipeline(dry_run=False)
print('Live ingestion complete. Total Chunks:', report['totalChunksGenerated'])
"
```

### 2.3 Single-Document Ingestion
To ingest or re-parse a single statute by its source ID:

```bash
python -c "
import os, sys
sys.path.insert(0, 'apps/ai-service')
from app.services.ingestion_manager import run_ingestion_pipeline
report = run_ingestion_pipeline(source_ids=['src_bns_2023'], dry_run=False)
print(report)
"
```

### 2.4 Synchronizing Chunks to MongoDB
To persist validated provisions into the canonical `nyaya_ai` MongoDB database:

```bash
node apps/server/src/scripts/syncCorpus.js
```

---

## 3. Admin API Endpoints (`/api/v1/admin/legal/`)

All corpus management operations require Bearer JWT authentication and `role === 'Admin'`:

| Method | Endpoint | Description |
|---|---|---|
| `GET` | `/api/v1/admin/legal/sources` | List all legal sources with ingestion statuses |
| `GET` | `/api/v1/admin/legal/sources/:id` | Get single source metadata and provision counts |
| `POST` | `/api/v1/admin/legal/ingest` | Trigger ingestion pipeline (supports `dryRun: true/false`, `sourceIds: []`) |
| `GET` | `/api/v1/admin/legal/status` | Read latest `ingestion-report.json` telemetry |
| `POST` | `/api/v1/admin/legal/retry` | Automatically retry failed sources |
| `GET` | `/api/v1/admin/legal/statistics` | Aggregated corpus counts by Act |
| `POST` | `/api/v1/admin/legal/sync-db` | Trigger MongoDB bulk upsert from generated chunk files |

---

## 4. Public Legal Knowledge Endpoints (`/api/v1/legal/`)

Available for authenticated users (Lawyer, Law Student, Citizen):

| Method | Endpoint | Query Parameters | Description |
|---|---|---|---|
| `GET` | `/api/v1/legal/sources` | `sourceType`, `search`, `page`, `limit` | Browse legal sources |
| `GET` | `/api/v1/legal/sources/:id` | None | Get source details |
| `GET` | `/api/v1/legal/provisions` | `actShortCode`, `sectionNumber`, `isCurrent`, `search` | Filter & browse statutory sections |
| `GET` | `/api/v1/legal/provisions/:id` | None | Get provision with cross-mapping & amendment details |
| `GET` | `/api/v1/legal/judgments` | `court`, `citation`, `search` | Browse judgments repository |

---

## 5. Qdrant & Embedding Vectorization Boundary

### Current Status (Verified 2026-11-24)
- Docker Desktop runs Qdrant 1.20.2 in `nyayaai-qdrant`; named volume `nyayaai-qdrant-data` is mounted at `/qdrant/storage`.
- The local API and health endpoints respond. After approval, the container was recreated with HTTP and gRPC bound only to `127.0.0.1`; Qdrant API-key authentication is still not configured.
- `/collections` is empty. `legal_statute_chunks`, `legal_judgment_chunks`, and `case_document_chunks` do not exist; no legal vectors or live legal ingestion were performed in this audit.
- Runtime targets are `gemini-embedding-2`, 768 dimensions, and Cosine distance. These are configuration expectations, not evidence that any historical vectors are compatible.
- Semantic retrieval is not ready: collections are missing and embedding-model provenance is unverified. Local lexical retrieval remains available and must not be described as semantic retrieval.
- Do not start a second Qdrant container or initialize collections. See [Qdrant and RAG Verification](./ai-stabilization/QDRANT_AND_RAG_VERIFICATION.md) for the read-only findings and the pending loopback-only proposal.
