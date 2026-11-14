# NyayaAI – Legal PDF Ingestion & Corpus Guide

> **Document Status: OPERATIONAL GUIDE (Phase 5)**  
> **Audience:** System Administrators, AI Engineers, and DevOps Contributors  

---

## 1. Pipeline Overview

The legal ingestion pipeline converts official legal PDFs into normalized, chunked, and validated statutory provisions ready for vector indexing.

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

### 2.1 Dry-Run Ingestion (Safe Validation Mode)
Runs complete PDF extraction, cleaning, section parsing, and chunk generation in memory without modifying production metadata or writing to MongoDB:

```bash
# Set Python path to ai-service and run dry-run
python -c "
import os, sys
sys.path.insert(0, 'apps/ai-service')
from app.services.ingestion_manager import run_ingestion_pipeline
report = run_ingestion_pipeline(dry_run=True)
print('Dry-run complete. Duration:', report['durationSeconds'], 's')
"
```

### 2.2 Live Pipeline Ingestion (Batch Mode)
Processes all registered legal sources in `data/legal-corpus/metadata/legal-sources.json`, saving extracted texts and chunk files:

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

### Current Status
- Vectorization into Qdrant is **strictly paused** at the configuration boundary.
- **Why**: Qdrant is currently not running on `localhost:6333` and no approved `GEMINI_API_KEY` is present.
- **Rule Adherence**: No fake or random vectors are generated; no guessed collections are created.

### Prerequisites to Enable Phase 6 Vector Ingestion:
1. Start Qdrant vector database:
   ```bash
   docker run -p 6333:6333 -v qdrant_storage:/qdrant/storage qdrant/qdrant
   ```
2. Configure environment variables in `apps/ai-service/.env`:
   ```env
   QDRANT_URL=http://localhost:6333
   GEMINI_API_KEY=<your-google-gemini-api-key>
   ```
3. Vector specifications locked in architecture:
   - Collection 1: `legal_statute_chunks` (768 dimensions, Cosine distance)
   - Collection 2: `legal_judgment_chunks` (768 dimensions, Cosine distance)
   - Dense Embedding Model: Google Gemini `gemini-embedding-2` (768d MRL, replacing retired `text-embedding-004`)
