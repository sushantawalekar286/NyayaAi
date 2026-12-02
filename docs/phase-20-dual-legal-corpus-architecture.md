# Phase 20 – Dual Legal Knowledge Base Architecture (Academic + Commercial)

> **Status:** `IMPLEMENTED` & `TESTED` (Commercial Corpus remains `EMPTY` / `NOT_APPROVED`)  
> **Architecture Baseline:** `d:\NyayaAI\AGENTS.md` (Locked Stack Preserved)  
> **Embedding Standard:** `nvidia/nemotron-3.5-embed-1b` (`2048` dimensions, `Cosine`)

---

## 1. Purpose & Legal Motivation

Nyaya AI operates currently as an academic legal-intelligence system backed by non-commercial research datasets alongside official statutory downloads whose commercial licensing/redistribution clearances have not yet been formally documented. To support academic research today **without creating intellectual property or licensing liabilities for future commercial deployment**, Phase 20 establishes strict physical, metadata, ingestion, and retrieval separation between two distinct corpora:

1. **`ACADEMIC_NON_COMMERCIAL`** — Isolated academic/research corpus permitted for non-commercial academic operation, preserving attribution, share-alike (`SA`), and source provenance flags.
2. **`COMMERCIAL_ELIGIBLE`** — Isolated fail-closed commercial corpus permitted only for sources with verified commercial licence terms or documented public-domain evidence plus explicit administrator approval.

---

## 2. Canonical Corpus Identities & Licence Taxonomy

Implemented in [legal_corpus.py](file:///d:/NyayaAI/apps/ai-service/app/core/legal_corpus.py) and mirrored in Node.js at [legalCorpus.js](file:///d:/NyayaAI/apps/server/src/constants/legalCorpus.js):

### 2.1 Corpus Identifiers
- `ACADEMIC_NON_COMMERCIAL`
- `COMMERCIAL_ELIGIBLE`

### 2.2 Explicit Licence States
- `COMMERCIAL_ALLOWED_VERIFIED` — Verified written commercial licence or publisher permission with a documented `permission_evidence_ref`.
- `PUBLIC_DOMAIN_VERIFIED` — Verified public-domain authority backed by explicit provenance & legal verification evidence (never inferred automatically without evidence).
- `NON_COMMERCIAL_ONLY` — Non-commercial dataset terms (e.g., `CC BY-NC-SA 4.0`). Permanently blocked from `COMMERCIAL_ELIGIBLE`.
- `REVIEW_REQUIRED` — Default for missing licences, incomplete source provenance, historical seed records, existing statutory downloads lacking explicit commercial sign-off, or secondary compilations referencing non-commercial primary works (`IndicLegalQA` `CC BY 4.0`). Blocked from `COMMERCIAL_ELIGIBLE`.
- `NOT_APPROVED` — Explicitly rejected by administrator or legal counsel.

**Fail-Closed Rules:**
- Any record with missing or `"MISSING"` licence defaults strictly to `REVIEW_REQUIRED`.
- Any internal admin flag or CLI parameter (`--corpus commercial` or `approve_commercial`) **cannot override** a non-commercial licence (`CC BY-NC-SA 4.0`) or missing `permission_evidence_ref` — `LicenseSafeguardError` (HTTP `403` / CLI exit `2`) is raised immediately.

---

## 3. Physical Vector Isolation in Qdrant

Verified collection specifications in [qdrant_service.py](file:///d:/NyayaAI/apps/ai-service/app/services/qdrant_service.py):
- **Vector Dimension:** `2048` (`APPROVED_VECTOR_DIMENSION`)
- **Distance Metric:** `Cosine` (`APPROVED_DISTANCE_METRIC`)
- **Embedding Model:** `nvidia/nemotron-3.5-embed-1b` (`APPROVED_EMBEDDING_MODEL`)

| Domain | Legacy Collection (Preserved) | Academic Isolated Collection | Commercial Isolated Collection |
|---|---|---|---|
| **Judgments** | `legal_judgment_chunks` | `academic_legal_judgment_chunks` | `commercial_legal_judgment_chunks` (`0` points — empty) |
| **Statutes** | `legal_statute_chunks` | `academic_legal_statute_chunks` | `commercial_legal_statute_chunks` (`0` points — empty) |
| **Secondary QA** | `indic_legal_qa_chunks` | `academic_legal_qa_chunks` | `commercial_legal_qa_chunks` (`0` points — empty) |
| **Private Cases** | `case_document_chunks` | *(Tenant-isolated by `owner_user_id` + `case_id`)* | *(Tenant-isolated by `owner_user_id` + `case_id`)* |

**Mandatory Metadata Stored on Every Dual-Corpus Chunk & Synced Document:**
`corpus_id`, `dataset_id` / `source_dataset`, `source_name`, `source_url`, `license_name`, `license_version`, `license_id`, `license_status`, `commercial_use_allowed`, `redistribution_allowed`, `attribution_required`, `attribution_text`, `share_alike_required`, `permission_evidence_ref`, `ingested_at`, `document_sha256` / `pdf_sha256`, `internal_document_id`, `extraction_method`, `ocr_status`, and `verification_status`.

---

## 4. Retrieval Selection & Server-Controlled Context Flow

```
Client Browser (Untrusted)
   │  (cannot select or override legal corpus)
   ▼
Node.js Express Gateway (/api/v1/*)
   │  Resolves server deployment mode:
   │  getServerDeploymentCorpus() -> NYAYA_DEPLOYMENT_CORPUS
   │  Injects internal header: X-Legal-Corpus
   ▼
Python FastAPI Middleware (main.py)
   │  Binds active_legal_corpus_var (ContextVar) per request
   ▼
Retrieval Services (RetrievalService / JudgmentRetrievalService / RAGService)
   ├── ACADEMIC_NON_COMMERCIAL:
   │     Queries academic_legal_* collections (or academic fallback)
   │     Preserves attribution + IndicLegalQA SECONDARY_QA_REFERENCE_NOT_PRIMARY_AUTHORITY
   └── COMMERCIAL_ELIGIBLE:
         Queries commercial_legal_* collections ONLY with payload filter:
         corpus_id == COMMERCIAL_ELIGIBLE AND commercial_use_allowed == True
         + Python post-filter rejecting NON_COMMERCIAL_ONLY / REVIEW_REQUIRED / NOT_APPROVED
         ZERO fallback to academic collections, legacy collections, or unreviewed local disk files
         Empty corpus -> INSUFFICIENT_COMMERCIAL_EVIDENCE (0 fabricated citations)
```

All downstream AI consumers inherit this ContextVar & explicit `corpus_id` isolation cleanly:
- **Legal Chat & Ask Legal AI** (`RAGService`, `/internal/chat/generate`, `/internal/chat/stream`, `/internal/legal/answer`)
- **Legal Search** (`RetrievalService`, `/internal/legal/search`)
- **Judgments & Precedent Finder** (`JudgmentRetrievalService`, `PrecedentFinderService`)
- **Legal Research Assistant** (`LegalResearchAssistantService`, `/internal/research/assistant`)
- **Situation-Based Case Research** (`SituationResearchService`, `/internal/research/situation`)
- **Voice Assistant Orchestrator** (`VoiceConversationOrchestrator`)

`CitationVerifier` and `ExtendedCitationVerifier` continue unchanged, ensuring `IndicLegalQA` remains tagged `SECONDARY_QA_REFERENCE_NOT_PRIMARY_AUTHORITY` and insufficient context never fabricates statutes or cases.

---

## 5. Ingestion Pipelines & CLI/Admin Governance

- **Academic Ingestion (`ingest-sc --corpus academic`, `ingest-qa --corpus academic`):**
  - Enforces non-commercial acknowledgement or academic deployment approval.
  - Preserves attribution, share-alike flags, OCR provenance, SHA-256 deduplication, and checkpoints into `academic_legal_judgment_chunks` / `academic_legal_qa_chunks`.
- **Commercial Ingestion (`ingest-sc --corpus commercial`, `ingest-qa --corpus commercial`):**
  - Validates source via `validate_corpus_admission(...)`.
  - Rejects `NON_COMMERCIAL_ONLY`, `REVIEW_REQUIRED`, `NOT_APPROVED`, missing licences, and missing `permission_evidence_ref`.
  - Requires explicit administrator approval with logged audit entry (`ADMIN_KB_LICENSE_APPROVAL_UPDATED` + `auditHistory`).
- **Admin UI Controls ([KnowledgeBasePanel.jsx](file:///d:/NyayaAI/apps/web/src/pages/Admin/KnowledgeBasePanel.jsx)):**
  - Displays physically separated Academic vs. Commercial corpus panels, dry-run audit trigger, dataset licence review table, mandatory evidence input for commercial promotion, rejection action, and audit history without exposing local filesystem paths or secrets.

---

## 6. Remaining Legal & Technical Risks

1. **Commercial Corpus Currently Empty (`0` Vectors):** Any deployment switched to `NYAYA_DEPLOYMENT_CORPUS=COMMERCIAL_ELIGIBLE` today will truthfully return `INSUFFICIENT_COMMERCIAL_EVIDENCE` until official commercial or verified public-domain sources are acquired, cleared by counsel, and ingested cleanly.
2. **Legacy Collection Deprecation Window:** Legacy `legal_*_chunks` collections are intentionally kept intact for zero-downtime rollback until downstream operational acceptance confirms full reliance on `academic_legal_*` / `commercial_legal_*`.
3. **Full ~48.1K Academic PDF Backfill Runtime:** At current local CPU OCR + NVIDIA NIM embedding speed (~5–6s/PDF), remaining academic ingestion spans ~70–80 hours via resumable batch execution (`--corpus academic --mode resume`).
