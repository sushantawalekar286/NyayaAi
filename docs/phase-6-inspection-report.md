# NyayaAI – Phase 6 Initial Repository & Model Inspection Report

> **Document Status:** COMPLETED  
> **Date:** November 15, 2026  
> **Target Phase:** Phase 6 Critical Model Correction & Live RAG Verification  
> **Repository Commit Baseline:** `48a93a8` (following `e88daae`)  
> **Evaluator:** Antigravity AI Engine

---

## 1. Executive Summary

A comprehensive repository inspection was conducted across documentation, core services, database schemas, test suites, and external AI dependencies prior to modifying code. 

The application architecture adheres to the locked **AGENTS.md** specification:
- **Presentation Tier**: React 18 + Vite 6 + Tailwind CSS (JavaScript ESModules, no TypeScript).
- **Application Gateway**: Node.js v20+ with Express 4, Mongoose 8 (`/api/v1/`).
- **Internal Intelligence Service**: Python 3.14 with FastAPI, Pydantic v2, Qdrant client, and Google GenAI SDK.
- **Persistence**: MongoDB 7+ (`nyaya_ai`, 25 frozen collections) and Qdrant Vector Engine (3 collections).

This inspection identifies the exact status of Google Gemini model configurations, vector dimensions, mock isolation, citation validation, and live test readiness.

---

## 2. Inventory of Inspected Files

### 2.1 Architecture & Governance Documentation
- `AGENTS.md`: Permanent architecture baseline; Node.js as primary gateway, FastAPI as internal intelligence worker, strict tenant isolation, temporal validity.
- `docs/architecture.md`: System topology, service boundaries, and communication flows.
- `docs/architecture-lock.md`: Governance contract and frozen 25 collection inventory.
- `docs/embedding-configuration.md`: Vector dimensions, MRL normalization, and mock isolation boundaries.
- `docs/rag-architecture.md`: Grounded context assembly, LLM prompting, and citation verification sequence.
- `docs/phase-6-implementation.md`: Milestones implemented in commit `e88daae`.
- `docs/database-schema.md`: Complete schema for `conversations`, `messages`, and Qdrant collections.
- `docs/api-contracts.md`: Internal `/api/v1/internal/*` contracts and public chat endpoints.
- `docs/security-architecture.md`: Tenant isolation, `X-AI-Service-Secret`, and RBAC boundaries.

### 2.2 Core Implementation Modules
- `apps/ai-service/app/services/embedding_service.py`: Interfaces Google GenAI SDK `embed_content`, enforces 768 dimensions via MRL, contains SHA-256 mock generator for test mode.
- `apps/ai-service/app/services/rag_service.py`: Implements legal system prompt, `CitationVerifier`, grounded context prompt builder, and Gemini answer generation.
- `apps/ai-service/app/services/qdrant_service.py`: Qdrant client manager with 3 collections (`legal_statute_chunks`, `legal_judgment_chunks`, `case_document_chunks`), payload indexes, model consistency validation, and tenant isolation.
- `apps/ai-service/app/services/vector_ingestion_service.py`: Ingestion pipeline reading 3,657 chunks from `data/legal-corpus/processed/chunks/`, generating deterministic MD5 IDs.
- `apps/ai-service/app/services/retrieval_service.py`: Statutory entity extraction, hybrid scoring ($0.65 \text{ dense} + 0.35 \text{ sparse}$), exact section match boost ($+0.25$), and lexical fallback labeled explicitly.
- `apps/ai-service/app/core/config.py`: Centralized environment settings using Pydantic `BaseSettings`.
- `apps/ai-service/app/api/routes/chat.py`: Internal endpoints `/api/v1/internal/chat/generate`, `/internal/legal/answer`, `/internal/legal/search`, `/internal/qdrant/health`.
- `apps/server/src/controllers/chat.controller.js` & `chat.routes.js`: Public chat thread management, message persistence, and AI service proxy.

---

## 3. Repository Search Findings

A global search was performed across all code, configuration, and documentation files:

| Search Target | Occurrences Found | Location & Status |
|---|---|---|
| `text-embedding-004` | 5 | Referenced as legacy/retired model in `docs/database-schema.md`, `docs/embedding-configuration.md`, `docs/legal-ingestion-guide.md`, `docs/phase-6-implementation.md`, and test fixture in `tests/test_live_rag.py`. Replaced in active code. |
| `gemini-1.5-flash` | 0 | Fully retired; zero occurrences in active codebase. |
| `embedding-001` | 0 | Fully retired; zero occurrences in active codebase. |
| `gemini-3.6-flash` | 8 | Configured in `app/core/config.py`, `.env.example`, `rag_service.py`, `ChatPage.jsx`, and `test_live_rag.py`. Official docs review indicates `gemini-3.8-flash` is the verified active/stable Flash model. |
| `gemini-embedding-2` | 24 | Configured in `app/core/config.py`, `embedding_service.py`, `qdrant_service.py`, `vector_ingestion_service.py`, docs, and tests. Verified as active Google multimodal embedding model. |
| SHA-256 mock embeddings | 2 | Located in `embedding_service.py` (lines 109–113) guarded by `mock_mode=True`. Isolated from live execution. |
| Mock fallbacks | Present | Local corpus lexical fallback exists in `retrieval_service.py` and is explicitly labeled `lexical_exact_section` / `lexical_keyword` rather than dense vector search. |

---

## 4. Current Google Gemini Compatibility Analysis

Official Google Generative AI documentation and SDK capabilities were cross-referenced:
- **Generation Model**: `gemini-3.8-flash` is the active, stable workhorse Flash model supporting 1M input context, function calling, structured outputs, and native reasoning. Earlier models (`gemini-1.5-flash`, `gemini-2.0-flash`, `gemini-2.5-flash`, `gemini-3.5-flash`) have reached end-of-life or scheduled deprecation.
- **Embedding Model**: `gemini-embedding-2` is Google's active multimodal embedding model.
- **Embedding Dimensions**: Native dimension is 3072; supports Matryoshka Representation Learning (MRL) down to 768 or 1536 via `output_dimensionality=768`. Non-default dimensions are automatically normalized by the model.
- **Task Type Handling**: In `gemini-embedding-2`, `task_type` must NOT be passed in `EmbedContentConfig` (unlike legacy `gemini-embedding-001`). For text tasks, Google recommends prefix instructions (e.g., `task: semantic similarity | text: ...`) or standard text inputs.
- **SDK & Runtime**: `google-genai` version 3.3.0 is installed in `.venv` under Python 3.14.5.

---

## 5. Mock Vector Isolation & Credential Safeguards

1. **Isolation in `EmbeddingService`**:
   - When `mock_mode=False` and `GEMINI_API_KEY` is missing or invalid, `generate_embedding()` immediately raises `MissingCredentialsError`.
   - SHA-256 deterministic vectors are generated **only** when `mock_mode=True` in explicit test runs.
2. **Isolation in `VectorIngestionService`**:
   - If `GEMINI_API_KEY` is missing and `test_mode=False` / `dry_run=False`, ingestion aborts and returns `status: "blocked_missing_credentials"`.
3. **Isolation in `RetrievalService`**:
   - If Qdrant is unreachable or lacks points, the system falls back to exact statutory lexical matching and marks the result as `lexical_exact_section` or `lexical_keyword`, with `dense_score: 0.0`. It does NOT fabricate a semantic vector score.
4. **Isolation in `QdrantService`**:
   - `ModelMismatchError` is raised if a point payload contains a model identifier differing from `APPROVED_EMBEDDING_MODEL`.

---

## 6. Legal Corpus & Qdrant Status

- **Raw PDFs**: 7 statutory PDFs intact in `data/legal-corpus/raw/` (BNS 2023, BNSS 2023, BSA 2023, Constitution of India, Consumer Protection Act 2019, CrPC 1973, IPC 1860).
- **Processed Chunks**: 7 JSON chunk files in `data/legal-corpus/processed/chunks/` containing **3,657 chunks** and **2,517 statutory provisions**.
- **Collection Configuration**: All 3 collections (`legal_statute_chunks`, `legal_judgment_chunks`, `case_document_chunks`) are configured for 768 dimensions and Cosine distance.
- **Active Qdrant Host**: Qdrant daemon is not currently running locally on port 6333; mocked memory storage satisfies unit test suites. Real vector indexing requires live Qdrant container and valid `GEMINI_API_KEY`.

---

## 7. Baseline Test Execution Results

Prior to any modifications, existing test suites were executed:

1. **Python AI Service Tests** (`apps/ai-service/tests/`):
   - Total Tests: 44
   - Passed: 44
   - Errors: 0
   - Live Integration Status: **BLOCKED** (Reported clearly due to absence of `GEMINI_API_KEY` in environment).
2. **Node.js Express Gateway Tests** (`apps/server/tests/`):
   - Total Tests: 85 across 26 suites
   - Passed: 85
   - Failed: 0
   - Phase 6 Chat Tests: 10/10 passed (`tests/chat.test.js`).
3. **Frontend Production Build** (`apps/web`):
   - Vite 6.4.6 build completed in 5.44s with 0 errors.

---

## 8. Prescribed Corrections Plan

Based on this inspection, the following targeted corrections will be executed:
1. **Centralize & Validate Gemini Model Identifiers**:
   - Set generation model to `gemini-3.8-flash` (with environment override).
   - Set embedding model to `gemini-embedding-2` with 768 dimensions.
   - Enforce that `gemini-embedding-2` does not supply `task_type` in `EmbedContentConfig`.
2. **Strengthen Legal Citation Validation**:
   - Verify that citations reference actual retrieved chunks with existing gazette page numbers.
   - Flag ungrounded or fabricated sections as `UNSUPPORTED_FABRICATION`.
   - Maintain BSA-to-IEA mappings as `pending_verification` (PENDING_REVIEW) because the historical Indian Evidence Act PDF is not part of the active corpus.
   - Explicitly distinguish Modern Enactments from Colonial (Repealed) codes.
3. **Safe Qdrant Ingestion & Idempotency**:
   - Preserve existing collection names (`legal_statute_chunks`, `legal_judgment_chunks`, `case_document_chunks`).
   - Validate 768 dimensions and model metadata on every point.
   - Run ingestion verification to prove 100% idempotency (0 duplicates on second run).
4. **Honest Integration & Status Reporting**:
   - Mark tests as PASS, FAIL, or BLOCKED without mock substitution for live calls.
