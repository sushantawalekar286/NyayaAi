# Nyaya AI — REST & WebSocket API Reference

> **Base Public URL:** `http://localhost:5000/api/v1`  
> **Internal AI Service URL (Node-Only):** `http://localhost:8000` (guarded by `X-AI-Service-Secret`)  
> **Canonical Envelope:** `{ "success": true, "data": { ... }, "message": "..." }`

---

## 1. Authentication & Security Headers

| Mechanism | Header / Cookie / Query | Scope |
|---|---|---|
| **Public REST Access** | `Authorization: Bearer <accessToken>` | All protected `/api/v1/*` routes (`JWT_EXPIRES_IN=15m`) |
| **Refresh Cookie / Token** | HttpOnly cookie + SHA-256 session store | `POST /api/v1/auth/refresh`, `POST /api/v1/auth/logout` |
| **Browser Voice WebSocket** | `/api/v1/voice/ws/:sessionId?sessionToken=...&accessToken=...` | Authenticated upgrade proxied by Node.js |
| **Internal AI Bridge** | `X-AI-Service-Secret`, `X-Legal-Corpus` | Node.js -> FastAPI internal endpoints only |

---

## 2. Public Node.js Gateway Endpoints (`/api/v1/*`)

Verified directly against `apps/server/src/app.js` and `apps/server/src/routes/*.js`:

### 2.1 System Health (`/api/v1/health`)
| Method | Endpoint | Access | Purpose |
|---|---|---|---|
| `GET` | `/api/v1/health` | Public | Node.js server liveness |
| `GET` | `/api/v1/health/database` | Public | MongoDB connection status |
| `GET` | `/api/v1/health/ai` | Public | Node-to-FastAPI bridge health |

### 2.2 Authentication & Profile (`/api/v1/auth`, `/api/v1/users`)
| Method | Endpoint | Access | Purpose |
|---|---|---|---|
| `POST` | `/api/v1/auth/register` | Public (Rate-limited 30/15m) | Register user with role (`Citizen`, `Law Student`, `Lawyer`) |
| `POST` | `/api/v1/auth/login` | Public (Rate-limited 30/15m) | Issue JWT + create hashed refresh session |
| `POST` | `/api/v1/auth/refresh` | Cookie / Refresh Token | Rotate refresh session & issue new JWT |
| `POST` | `/api/v1/auth/logout` | Session | Revoke current refresh session |
| `POST` | `/api/v1/auth/forgot-password` | Public (Rate-limited 5/15m) | Trigger password reset token flow |
| `POST` | `/api/v1/auth/reset-password` | Reset Token | Reset password & revoke active sessions |
| `GET` | `/api/v1/auth/me` | Authenticated | Current authenticated user profile |
| `POST` | `/api/v1/auth/logout-all` | Authenticated | Revoke all user sessions |
| `GET` | `/api/v1/users/me`, `/profile` | Authenticated | Fetch user profile |
| `PATCH` / `PUT` | `/api/v1/users/me`, `/profile` | Authenticated | Update user profile metadata |

### 2.3 Legal Chat & Statutes (`/api/v1/chat`, `/api/v1/legal`)
| Method | Endpoint | Access | Purpose |
|---|---|---|---|
| `GET` | `/api/v1/chat/vector-status` | `use_legal_chat` + Boundary | Check Qdrant & embedding health |
| `GET` / `POST` | `/api/v1/chat/conversations` | `use_legal_chat` + Owner check | List or create legal chat conversations |
| `GET` / `PATCH` / `DELETE` | `/api/v1/chat/conversations/:convId` | Owner check | Inspect, rename, or delete conversation |
| `POST` | `/api/v1/chat/conversations/:convId/messages` | Owner check | Send query -> grounded RAG response with citations |
| `POST` | `/api/v1/chat/conversations/:convId/stop` | Owner check | Stop active generation stream |
| `POST` | `/api/v1/chat/conversations/:convId/messages/:messageId/regenerate` | Owner check | Regenerate assistant turn |
| `GET` | `/api/v1/legal/sources`, `/sources/:id` | Authenticated | Browse verified statutory acts & sources |
| `GET` | `/api/v1/legal/provisions`, `/provisions/:id` | Authenticated | Search statutory sections & BNS/IPC mappings |
| `GET` | `/api/v1/legal/judgments`, `/judgments/:id` | Authenticated | Read MongoDB judgment summaries |

### 2.4 Judgments & Legal Research (`/api/v1/judgments`, `/api/v1/research`)
| Method | Endpoint | Access | Purpose |
|---|---|---|---|
| `GET` | `/api/v1/judgments/search` | Authenticated | Filter judgments (court, judge, year, act) |
| `POST` | `/api/v1/judgments/semantic-search` | Authenticated | Hybrid vector semantic judgment search |
| `POST` | `/api/v1/judgments/precedent-finder` | Authenticated | Ranked precedent finder & authority synthesis |
| `GET` | `/api/v1/judgments/by-statute` | Authenticated | Judgments mapped to statutory provision |
| `POST` | `/api/v1/judgments/compare` | Authenticated | Side-by-side judgment comparison matrix |
| `GET` | `/api/v1/judgments/:id/summary`, `/:id` | Authenticated | Judgment summary / full record |
| `POST` | `/api/v1/research/assistant`, `/synthesize` | `use_case_research` | Multi-source legal research synthesis |
| `POST` | `/api/v1/research/situation` | `use_case_research` | Structured fact -> prosecution -> defence analysis |

### 2.5 Document Upload, Analysis, Comparison & RAG (`/api/v1/documents`)
Requires `manage_own_documents` (`documentStorage`) or `use_document_analysis` (`documentAnalysis`):
- **Storage Lifecycle:** `POST /upload`, `GET /`, `GET /:docId`, `GET /:docId/download`, `GET /:docId/download-url`, `DELETE /:docId`.
- **Extraction & Classification:** `GET /ocr-status`, `POST /:docId/process`, `GET /:docId/processing-status`, `GET /:docId/extraction`, `POST /:docId/classify`, `GET /:docId/classification`, `GET /:docId/metadata`.
- **Specialized Legal Analyzers:** Each supports `POST /api/v1/documents/:docId/<type>`, `GET /<type>`, `GET /<type>/status`, `POST /<type>/retry` for:
  - `summarize` / `summary`
  - `fir-analysis`
  - `legal-notice-analysis`
  - `contract-analysis`
- **Document Indexing & Q&A:** `POST /:docId/index`, `GET /:docId/indexing-status`; Chat sessions: `POST/GET /chat/sessions`, `GET/DELETE /chat/sessions/:sessionId`, `POST/GET /chat/sessions/:sessionId/messages`.
- **Multi-Document Comparison:** `POST/GET /comparisons`, `GET /comparisons/:comparisonId`, `GET .../status`, `POST .../retry`, `DELETE .../:comparisonId`.

### 2.6 Case Workspace & Case Intelligence (`/api/v1/cases`)
Requires `caseSelfService` (`manage_own_cases`), `caseWorkspace` (`use_case_workspace`), `verifyCaseAccess`, and `requireCasePermission(...)`:
- **Matters:** `POST /`, `GET /`, `GET /:caseId`, `PUT /:caseId`, `DELETE /:caseId`
- **Collaboration & Docs:** `/:caseId/members`, `/:caseId/members/:memberId`, `/:caseId/documents`, `/:caseId/documents/upload-intent`
- **Normalized Sub-Resources (CRUD + `/verify` where supported):** `/:caseId/evidence`, `/:caseId/timeline`, `/:caseId/parties`, `/:caseId/issues`, `/:caseId/precedents`
- **Case Intelligence:** `POST /:caseId/intelligence/generate`, `GET .../status`, `GET .../intelligence`, `GET .../history`, `GET .../reports/:reportId`, `GET .../versions/:version`, `POST .../retry`

### 2.7 Real-Time Voice Assistant (`/api/v1/voice`)
Requires `Citizen | Law Student | Lawyer | Admin` + `voicePrivateResourceBoundary`:
- **REST Control:** `POST /sessions`, `GET /sessions`, `GET /sessions/:sessionId`, `POST /sessions/:sessionId/turns`, `POST /sessions/:sessionId/turns/stream`, `POST /sessions/:sessionId/transcribe`, `POST /sessions/:sessionId/interrupt`, `POST /sessions/:sessionId/end`, `GET /sessions/:sessionId/transcript`
- **WebSocket Proxy:** `WS /api/v1/voice/ws/:sessionId?sessionToken=...&accessToken=...`

### 2.8 Admin Governance & Knowledge Base (`/api/v1/admin`, `/api/v1/admin/legal`)
Strictly gated to `Admin` role + granular permissions (`manage_users`, `view_platform_audit_logs`, `manage_platform`):
- **User & Audit Admin:** `GET /users`, `GET /users/:userId`, `PATCH/PUT /users/:userId/status`, `PATCH /users/:userId/role`, `GET /audit-logs`
- **Corpus & Dual-KB Operations (`/api/v1/admin/legal`):** `GET /sources`, `GET /sources/:id`, `POST /ingest`, `GET /status`, `POST /retry`, `GET /statistics`, `POST /sync-db`, `GET /kb/overview`, `POST /kb/discover`, `POST /kb/license-approval`, `POST /kb/ingest-batch`, `POST /kb/pause`, `POST /kb/qa/ingest`, `GET /kb/documents`, `POST /kb/sync`, `POST /kb/migrate`

---

## 3. Internal Python FastAPI Endpoints (`apps/ai-service`)

Protected by `X-AI-Service-Secret` + `X-Legal-Corpus` context middleware (mounted under `/api/v1` and internal root paths):

| Module (`apps/ai-service/app/api/routes/`) | Internal Routes |
|---|---|
| `health.py` | `GET /api/v1/health` |
| `chat.py` | `POST /internal/chat/generate`, `POST /internal/chat/stream`, `POST /internal/legal/answer`, `POST /internal/legal/search`, `GET /internal/qdrant/health` |
| `judgments.py` | `POST /internal/judgments/search`, `POST /internal/judgments/precedent-finder`, `POST /internal/judgments/summary`, `POST /internal/judgments/ingest`, `POST /internal/research/assistant`, `POST /internal/research/synthesize` |
| `situation_research.py` | `POST /internal/research/situation` |
| `document_processing.py` | `POST /internal/documents/extract`, `POST /internal/documents/extract-raw`, `GET /internal/documents/ocr-status` |
| `document_intelligence.py` | `POST /internal/documents/classify`, `POST /internal/documents/analyze-structure` |
| `document_summary.py` | `POST /internal/documents/summarize` |
| `fir_analysis.py` | `POST /internal/documents/fir-analysis` |
| `legal_notice_analysis.py` | `POST /internal/documents/legal-notice-analysis` |
| `contract_analysis.py` | `POST /internal/documents/contract-analysis` |
| `document_rag.py` | `POST /internal/documents/index`, `POST /internal/documents/delete-index`, `POST /internal/documents/chat/generate` |
| `document_comparison.py` | `POST /api/v1/internal/documents/compare` |
| `case_intelligence.py` | `POST /internal/cases/intelligence/generate` |
| `voice.py` | `POST /internal/voice/sessions/{id}/token`, `/turns`, `/turns/stream`, `/interrupt`, `/end`, `/transcribe`; `WS /ws/internal/voice/{session_id}` |
| `ingestion.py` | `POST /ingest`, `GET /status`, `GET/POST /kb/discovery`, `/kb/discover`, `/kb/overview`, `/kb/license-approval`, `/kb/ingest-batch`, `/kb/pause`, `/kb/qa/ingest`, `/kb/migrate`, `/kb/qa/evaluate`, `/kb/documents` |

---

## 4. Reference Specifications

- [api-contracts.md](../api-contracts.md) — Detailed Phase 1/2 API contract definitions
- [chat-api.md](../chat-api.md) — Legal Chat & citation verification payload shapes
