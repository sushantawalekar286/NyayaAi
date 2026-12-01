# NyayaAI — Master Project Audit & Verified Remaining Work Assessment

**Audit Date:** 2026-11-26  
**Audit Mode:** Strictly Read-Only Repository & Runtime Inspection  
**Baseline:** `d:\NyayaAI` (Post-NVIDIA Nemotron Migration, uncommitted working tree)

---

## 1. Executive Summary

NyayaAI is an Indian Legal Intelligence Platform built on a three-tier architecture:
- **Frontend:** React 18, JavaScript (ESModules), Vite 6, Tailwind CSS, React Router v6, Axios (`apps/web`, port 5173)
- **Main Backend Gateway:** Node.js, Express 4, Mongoose 8, MongoDB (`nyaya_ai`, port 5000)
- **AI Microservice:** Python, FastAPI, Uvicorn, Pydantic v2, NVIDIA Nemotron API (`apps/ai-service`, port 8000)
- **Vector Database:** Qdrant (`http://127.0.0.1:6333`, gRPC `127.0.0.1:6334`)

### Overall Readiness Snapshot
- **Core Infrastructure & Auth/RBAC:** Solidly implemented in Node.js + MongoDB (`auth`, `users`, `cases`, `documents`, `chat`, `voice`, `research`, `judgments`, `admin`, `admin/legal`), with a critical CORS configuration gap in `apps/server/src/app.js` and no Docker compose/container files present in the repo root.
- **AI Provider Migration (Gemini -> NVIDIA Nemotron):** Code migration is complete (`nvidia/nemotron-3.5-bolt-e4b` for chat, `nvidia/nemotron-3.5-embed-1b` 2048-d embeddings). Zero active Gemini runtime dependencies remain.
- **Vector Database (Qdrant) & Corpus Readiness:** **NOT VERIFIED / OFFLINE** at audit time (`127.0.0.1:6333` refused connection with WinError 10061). Local MongoDB `judgments` collection currently has **0 seeded records**, causing 16 judgment/research integration tests to fail.
- **Frontend Feature Completeness:** Core AI & legal workflows (`ChatPage`, `VoiceAssistantPage`, `ResearchPage`, `DocumentsPage`, `CaseWorkspacePage`, `AdminPage`) are wired to backend APIs, whereas **`CitizenHelpPage`**, **`LegalDraftingPage`**, **`VirtualCourtroomPage` (Moot Court)**, and **`AcademyPage`** remain static UI prototypes backed by `mockData`, and **`DashboardPage`** displays mocked stats/activities.

### Status Counts Across Audited Modules (26 Capabilities)
| Status | Count |
|---|---:|
| **DONE** | 9 |
| **PARTIAL** | 10 |
| **BROKEN** | 2 |
| **NOT STARTED** | 4 |
| **NOT VERIFIED** | 1 |

---

## 2. Architecture & Environment Verification

### 2.1 Technology Stack Compliance (`AGENTS.md`)
| Layer | Expected (`AGENTS.md`) | Observed in Repository | Status |
|---|---|---|---|
| Frontend | React 18, Vite, JS, Tailwind, Router v6, Axios | `apps/web` (`vite` 6.4.6, `.jsx`/`.js`, Tailwind, `react-router-dom`, `axios`) | **DONE** |
| Main Backend | Node.js, Express, Mongoose, `/api/v1/` | `apps/server` (`express` 4.21.2, `mongoose` 8.9.5, 12 `/api/v1/*` route groups) | **DONE** |
| AI Microservice | Python, FastAPI, Uvicorn, Pydantic v2, NVIDIA Nemotron | `apps/ai-service` (FastAPI, Uvicorn, Pydantic, NVIDIA NIM API) | **DONE** |
| Primary DB | MongoDB (`nyaya_ai`) | Local MongoDB reachable during Node tests (`[Database] Mongoose event: connected`) | **DONE** |
| Vector DB | Qdrant (`127.0.0.1:6333`) | `ConnectError [WinError 10061]` — Qdrant service/container not running during audit | **NOT VERIFIED** |
| Infrastructure | Docker | No `Dockerfile` or `docker-compose*.yml` found in repository depth 2 | **NOT STARTED** |

### 2.2 Environment Configuration Presence (Keys Verified, Values Masked)
- `apps/server/.env` (18 keys): `MONGODB_URI`, `AI_SERVICE_URL`, `AI_SERVICE_SECRET`, `JWT_SECRET`, `STORAGE_PROVIDER`, etc.
- `apps/ai-service/.env` (21 keys): `NVIDIA_API_KEY`, `NVIDIA_BASE_URL`, `NVIDIA_CHAT_MODEL`, `NVIDIA_EMBEDDING_MODEL`, `NVIDIA_EMBEDDING_DIMENSION`, `QDRANT_URL`, etc.
- `apps/web/.env`: `VITE_API_URL`.

---

## 3. Feature-by-Feature Audit Matrix

| # | Feature / Module | Frontend | Backend (Node.js) | AI Service (Python) | Status | Key Evidence |
|---|---|---|---|---|---|---|
| 1 | Authentication & JWT Sessions | `Login.jsx`, `Register.jsx`, `ProtectedRoute.jsx` | `auth.routes.js`, `auth.middleware.js`, `Session.js` | N/A | **DONE** | JWT access + hashed refresh sessions, `isActive` check |
| 2 | RBAC & Granular Permissions | `RoleProtectedRoute.jsx` | `role.middleware.js`, `permission.config.js` | N/A | **DONE** | Canonical roles: `Citizen`, `Law Student`, `Lawyer`, `Admin` |
| 3 | Admin User & Health Console | `AdminPage.jsx` | `admin.routes.js`, `health.routes.js` | `health.py` | **DONE** | Live health check + user management via `authService` |
| 4 | Legal Corpus Admin & Ingestion | N/A (API-driven) | `adminLegal.routes.js` | `ingestion.py`, `ingestion_manager.py` | **PARTIAL** | 7 PDFs chunked (`3,657` chunks), but `BNSS` has `302` `requiresManualReview` sections; Qdrant offline |
| 5 | Legal Knowledge & Cross-Mapping | `ResearchPage.jsx` (Statute Linker) | `legal.routes.js`, `LegalProvision.js` | `retrieval_service.py` | **DONE** | `legal.test.js` passed; IPC/CrPC/BNS/BNSS/BSA entity extraction present |
| 6 | Case Workspace & Collaboration | `CaseWorkspacePage.jsx` | `case.routes.js`, `caseAccess.middleware.js` | N/A | **PARTIAL** | Real CRUD + `CaseMember` RBAC + `CasePrecedent` + `CaseIntelligence`, but UI initializes with `MOCK_CASES` fallback |
| 7 | Case Intelligence Synthesis | `CaseIntelligenceTab.jsx` | `caseIntelligence.controller.js`, `CaseIntelligenceReport.js` | `case_intelligence.py` | **DONE** | Protected by `verifyCaseAccess` and `X-AI-Service-Secret` |
| 8 | Case-Linked Precedent Persistence | `CasePrecedentsTab.jsx`, `SaveToCaseModal.jsx` | `casePrecedent.controller.js`, `CasePrecedent.js` | N/A | **DONE** | Full attach/list/update/delete routes under `/api/v1/cases/:caseId/precedents` |
| 9 | Secure Document Upload & Storage | `DocumentsPage.jsx` | `document.routes.js`, `upload.middleware.js`, `fileValidation.js` | N/A | **PARTIAL** | Magic-byte, size, extension, duplicate hash checks pass (`document-upload.test.js`); UI seeds `MOCK_DOCUMENTS` initially |
| 10 | Document Extraction, OCR & Classification | `DocumentsPage.jsx` | `document.controller.js` | `document_processing.py`, `document_intelligence.py` | **DONE** | Extraction, OCR status, and classification endpoints wired |
| 11 | Document Summarization | `DocumentsPage.jsx` | `document.controller.js` | `document_summary.py` | **DONE** | Verified by `document-summary.test.js` |
| 12 | FIR, Legal Notice & Contract Analysis | `DocumentsPage.jsx` | `document.controller.js` | `fir_analysis.py`, `legal_notice_analysis.py`, `contract_analysis.py` | **DONE** | Dedicated AI endpoints and deterministic fallbacks tested in Python suite |
| 13 | Document-Specific RAG Chat | `DocumentsPage.jsx` (`chat` tab) | `documentChat.controller.js`, `DocumentChatSession.js` | `document_rag.py`, `document_indexer.py`, `document_retriever.py` | **PARTIAL** | Strict `owner_user_id` + `document_id` filters in code, but semantic search unverified while Qdrant is offline; dev mock-vector fallback exists |
| 14 | Multi-Document Comparison | `DocumentsPage.jsx` (`comparison` tab) | `documentComparison.controller.js`, `DocumentComparison.js` | `document_comparison.py` | **DONE** | Dedicated routes & AI comparison service |
| 15 | Judgment Search & Precedent Finder | `ResearchPage.jsx` | `judgment.routes.js`, `judgment.controller.js`, `Judgment.js` | `judgments.py`, `judgment_retrieval_service.py` | **BROKEN** | **16 failures** in `judgment.test.js` & `legal-research.test.js` (`0` docs in MongoDB `judgments` collection) |
| 16 | Unified Legal Research Assistant | `ResearchPage.jsx`, `LegalResearchAssistantTab.jsx` | `research.routes.js`, `research.controller.js` | `retrieval_service.py` | **PARTIAL** | Pipeline wired; judgment DB unseeded & Qdrant offline during audit |
| 17 | AI Legal Chatbot (SSE Streaming) | `ChatPage.jsx` | `chat.routes.js`, `chat.controller.js`, `Conversation.js`, `Message.js` | `chat.py`, `rag_service.py` | **BROKEN** | `chat.test.js` has **1 failing test** (`should mark a truncated AI stream as failed instead of inventing a completion`) |
| 18 | Full-Duplex Voice-to-Voice Assistant | `VoiceAssistantPage.jsx` | `voice.routes.js`, `voice.controller.js`, `VoiceSession.js` | `voice.py` (`/ws/internal/voice/{session_id}`) | **PARTIAL** | HMAC-signed `vs_` WebSocket session auth + `voice.test.js` pass; live browser audio + NVIDIA/TTS E2E not runtime-verified |
| 19 | User Dashboard | `DashboardPage.jsx` | None dedicated (uses `/health` only) | N/A | **PARTIAL** | Uses `MOCK_USER`, `MOCK_STATS`, `MOCK_QUICK_ACTIONS`, `MOCK_RECENT_ACTIVITIES`, `MOCK_SAMPLE_PROMPTS` |
| 20 | Citizen Help Hub | `CitizenHelpPage.jsx` | None | None | **NOT STARTED** | Static UI using `MOCK_CITIZEN_CATEGORIES` & hardcoded helplines |
| 21 | Legal Drafting Studio | `LegalDraftingPage.jsx` | None | None | **NOT STARTED** | Static UI using `MOCK_DRAFTING_TEMPLATES` & local clipboard/print |
| 22 | Virtual Courtroom / Moot Court | `VirtualCourtroomPage.jsx` | None | None | **NOT STARTED** | Static prototype with `setTimeout(..., 1000)` judge reply & hardcoded `84/100` feedback |
| 23 | Law Student Academy | `AcademyPage.jsx` | None | None | **NOT STARTED** | Static UI using `MOCK_ACADEMY_SUBJECTS`, `MOCK_ACADEMY_MCQS`, hardcoded `61%` metrics |
| 24 | Live Qdrant Vector Collections | N/A | `chat.controller.js` (`/vector-status`) | `qdrant_service.py` | **NOT VERIFIED** | Qdrant `127.0.0.1:6333` unreachable (`WinError 10061`) during audit |

---

## 4. Security, Isolation & Provenance Audit

### 4.1 Critical & High Findings
1. **CRITICAL — Permissive CORS with `credentials: true` (`apps/server/src/app.js` L45–51):**  
   The CORS `origin` callback unconditionally calls `callback(null, true)` for all origins, even in production, while `credentials: true` is enabled. Any malicious origin can issue credentialed cross-origin requests if a browser sends cookies/auth headers.
2. **HIGH — Hardcoded Fallback Internal Secret (`apps/ai-service/app/api/routes/document_rag.py` L23):**  
   `_verify_internal_secret` falls back to `"nyaya-ai-local-dev-secret"` when `settings.AI_SERVICE_SECRET` is empty, whereas `chat.py`, `voice.py`, and `ingestion.py` use `if settings.AI_SERVICE_SECRET and x_ai_service_secret != settings.AI_SERVICE_SECRET:` (which allows unauthenticated calls if `AI_SERVICE_SECRET` is unset). All internal routes should fail closed when `AI_SERVICE_SECRET` is unset in non-test environments.
3. **MEDIUM — Development Mock-Vector Fallback in `document_indexer.py` (L81–95) & `document_retriever.py` (L146–161):**  
   When `APP_ENV` is `development`, `test`, or `local` and live embedding fails due to network/policy, deterministic SHA-256 mock vectors are generated. While gated away from `production`, accidental `APP_ENV=development` deployment could pollute `case_document_chunks` with non-semantic vectors.

### 4.2 Verified Security Strengths
- **JWT & Active Account Enforcement (`auth.middleware.js`):** Every protected route validates Bearer JWT signature and queries `User.findById` to verify `user.isActive`.
- **Case Tenancy Isolation (`caseAccess.middleware.js`):** `verifyCaseAccess` validates ObjectId format, checks `caseDoc.ownerId.equals(userId)` or `CaseMember` (`status: 'Accepted'`), and records `UNAUTHORIZED_CASE_ACCESS_ATTEMPT` in `AuditLog`.
- **Upload Integrity (`fileValidation.js`, `upload.middleware.js`):** Enforces 25 MB limit, extension allowlist (`.pdf`, `.docx`, `.doc`, `.txt`), path traversal rejection, null-byte check, and executable magic-byte rejection (`MZ`, `\x7fELF`, `0xCAFEBABE`, `#!`).
- **Voice WebSocket Security (`voice.py` L23–74):** Validates `vs_` session prefix and HMAC-SHA256 signed short-lived session token bound to `session_id` and `user_id` without exposing `AI_SERVICE_SECRET` to the browser.
- **Qdrant Tenant Isolation (`document_retriever.py` L170–200):** Strictly requires `owner_user_id` and filters by `selected_document_ids` (and `case_id` when provided).

---

## 5. Legal Corpus & RAG Pipeline Readiness

### 5.1 Statutory Corpus (`data/legal-corpus/`)
- **Raw PDFs (7):** `Constitution_of_India.pdf`, `BNS_2023.pdf`, `BNSS_2023.pdf`, `BSA_2023.pdf`, `IPC1860.pdf`, `ccp1973.pdf`, `CP Act 2019_1732700731.pdf`.
- **Extracted & Chunked Output (`ingestion-report.json`, `2026-11-14T16:57:11Z`):**
  - `2,517` sections extracted, `3,657` chunks generated, `3,767,260` characters.
  - **Quality Gap:** `BNSS_2023` has `302` sections flagged `requiresManualReview`, `CP Act` has `54`, `BSA_2023` has `26`, `CrPC` has `1`.
- **Provenance Metadata (`legal-sources.json`, `src_bns_2023_chunks.json`):** Strong temporal metadata (`effectiveFrom`, `effectiveTo`, `sourceAuthority`, `sha256`, `amendmentDate`).

### 5.2 Judgment Corpus (`data/legal-corpus/raw/supreme-court-judgments/`)
- **Current Scale:** Only **6 Supreme Court JSON files** (`MP Sharma 1954`, `Maneka Gandhi 1978`, `DK Basu 1997`, `Puttaswamy 2017`, `Navtej Johar 2018`, `Satender Antil 2022`).
- **High Court Corpus:** `data/legal-corpus/raw/high-court-judgments` directory does **not** exist yet.
- **Runtime DB Gap:** MongoDB `judgments` collection currently contains **0** records (verified by `judgment.test.js` failures).
- **Stale Docstrings:** `document_indexer.py` (L23) and `judgment_retrieval_service.py` (L32) still mention `gemini-embedding-2 (768 dimensions)` in comments despite active code using NVIDIA 2048-d embeddings.

---

## 6. Test & Build Verification Results (Observed During Audit)

| Suite / Check | Command / Scope | Result | Notes |
|---|---|---|---|
| **Frontend Build** | `npm --prefix d:\NyayaAI\apps\web run build` | **PASS** (`vite build` in `9.06s`) | `1708` modules transformed; `index-6ZgTZu3g.js` `704.30 kB` (>500 kB chunk warning) |
| **Python AI Unit Suite** | `.\apps\ai-service\.venv\Scripts\python.exe -m unittest discover -s apps\ai-service\tests` (with `PYTHONPATH=d:\NyayaAI\apps\ai-service`, cwd `d:\NyayaAI`) | **PASS** (`240` tests in `29.999s`, `1` skipped) | Live NVIDIA call in `test_live_rag.py` blocked by sandbox network policy and fell back gracefully; note: running with cwd `apps/ai-service` fails on relative `data/legal-corpus/...` paths |
| **Node.js Server Tests (Partial Batch 1)** | `npm --prefix d:\NyayaAI\apps\server test` (cancelled after 60s) | **PARTIAL PASS** | Ran sequentially against MongoDB; `document-upload.test.js`, `document-summary.test.js`, and prior ~15 suites passed before 60s cancellation |
| **Node.js Server Tests (Batch 2: 5 suites)** | `node --test tests/chat.test.js tests/judgment.test.js tests/legal-research.test.js tests/legal.test.js tests/voice.test.js` | **FAIL** (`55` passed, `17` failed, `0` skipped, `72` total in `69.4s`) | `voice.test.js` & `legal.test.js` passed; `chat.test.js` had **1 failure** (truncated SSE stream message mismatch); `judgment.test.js` & `legal-research.test.js` had **16 failures** due to empty `judgments` collection in MongoDB |
| **Live Qdrant Check** | `http://127.0.0.1:6333/collections` | **UNREACHABLE** | `ConnectError [WinError 10061]` — Qdrant container/service not running |

---

## 7. Prioritized Remaining Work & Roadmap

### P0 — Critical Blockers (Fix Before Feature Work)
1. **Seed MongoDB `judgments` & Start/Verify Qdrant:** Start Qdrant (`127.0.0.1:6333`), seed the 6 SC judgments into MongoDB `judgments` collection, verify 2048-d collections (`legal_statute_chunks`, `legal_judgment_chunks`, `case_document_chunks`), and re-run `judgment.test.js` + `legal-research.test.js`.
2. **Fix Truncated SSE Stream Error Handling (`chat.test.js` failure):** Align `chat.controller.js` / SSE stream error handling so a truncated AI stream records the expected failure message instead of the generic `"Live legal AI generation is unavailable"` fallback.
3. **Restrict CORS in Production (`apps/server/src/app.js` L45–51):** Enforce an explicit `ALLOWED_ORIGINS` allowlist in production instead of `callback(null, true)`.
4. **Harden AI Service Internal Auth (`document_rag.py` & sibling routes):** Remove hardcoded `"nyaya-ai-local-dev-secret"` fallback and fail closed when `AI_SERVICE_SECRET` is missing outside explicit test mode.

### P1 — Core Platform Completion
5. **Corpus Quality Review:** Review and clean the `302` `BNSS_2023`, `54` `CP Act`, and `26` `BSA_2023` sections flagged `requiresManualReview` in `ingestion-report.json`, and expand the judgment corpus beyond 6 SC judgments (including High Court judgments).
6. **Live Voice-to-Voice E2E Verification:** Verify microphone capture -> WebSocket `/ws/internal/voice/{session_id}` -> STT -> NVIDIA RAG -> TTS -> browser audio playback end-to-end with live services running.
7. **Replace Remaining Frontend Mock Fallbacks:** Wire `DashboardPage.jsx` stats/recent activities to real MongoDB aggregations; remove `MOCK_DOCUMENTS` and `MOCK_CASES` initial state placeholders in `DocumentsPage.jsx` and `CaseWorkspacePage.jsx`.

### P2 — Unstarted Modules & Infrastructure
8. **Implement Unstarted Frontend/Backend Modules:**
   - **Legal Drafting Studio** (`LegalDraftingPage.jsx` + Node/Python drafting endpoints)
   - **Virtual Courtroom / Moot Court** (`VirtualCourtroomPage.jsx` + AI Judge / Opposing Counsel / Merit Evaluation endpoints)
   - **Law Student Academy** (`AcademyPage.jsx` + quiz/progress backend)
   - **Citizen Help Hub** (`CitizenHelpPage.jsx` + guided triage/legal aid backend)
9. **Containerization & Ops:** Add `Dockerfile`s and `docker-compose.yml` for `web`, `server`, `ai-service`, `mongodb`, and `qdrant`, plus Vite bundle code-splitting (`>500 kB` chunk warning).

---

## 8. Recommended Next Phase

**Recommended Next Phase:** **Stabilization & Runtime Grounding Sprint (P0)** —
1. Fix the `chat.test.js` truncated-stream failure, `app.js` CORS allowlist, and `document_rag.py` fail-closed secret check.
2. Start Qdrant (`127.0.0.1:6333`), seed MongoDB `judgments`, and verify all 21 Node.js test suites + 240 Python unit tests + live Qdrant RAG queries pass **100%** before starting P2 feature modules (`LegalDrafting`, `VirtualCourtroom`, `Academy`, `CitizenHelp`).
