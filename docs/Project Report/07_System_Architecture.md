# Chapter 07 — System Architecture

## 7.1 Architectural Design Philosophy

Nyaya AI is governed by a permanent architectural specification ([AGENTS.md](../../AGENTS.md) and [docs/architecture.md](../architecture.md)) built around four strict engineering invariants:
1. **Gateway Singularity**: Only Express (`Port 5000`) exposes public `/api/v1/*` HTTP and WebSocket endpoints.
2. **Internal Intelligence Isolation**: Python FastAPI (`Port 8000`) operates purely as an internal intelligence engine authenticated via `X-AI-Service-Secret` and scoped per-request via `X-Legal-Corpus`.
3. **Zero Binary Blobs in MongoDB**: Large legal PDFs, uploads, and exhibits reside outside MongoDB in private storage referenced by SHA-256 checksums and canonical object keys.
4. **Physical & Metadata Dual-Corpus Separation**: Non-commercial datasets live exclusively in `academic_legal_*` collections and can never populate or leak into `commercial_legal_*`.

Refer to the editable Mermaid system topology in [diagrams/system_architecture_diagram.md](diagrams/system_architecture_diagram.md) and monorepo breakdown in [diagrams/component_diagram.md](diagrams/component_diagram.md).

## 7.2 Four-Tier Architecture Breakdown

### Tier 1 — Presentation Tier (`apps/web`)
Implemented as a Vite-bundled React 18 SPA using JavaScript ESModules (`TypeScript` prohibited by lock rules). Features declarative routing (`AppRoutes.jsx`), layout shells (`PublicLayout`, `AuthLayout`, `AppLayout`), Axios automatic token refresh interception, `AuthContext` state, and client-side Web Audio worklets for duplex voice capture (`16 kHz` Int16 PCM) and playback (`24 kHz` AudioBuffer queuing).

### Tier 2 — API Gateway & Core Backend Tier (`apps/server`)
Built on Node.js + Express 4 (`server.js` + `app.js`):
- Attaches `attachVoiceWebSocketGateway(server)` to upgrade `/api/v1/voice/ws/:sessionId` requests on the same HTTP server port (`5000`).
- Executes middleware stack: `helmet` -> `cookieParser` -> strict CORS validator -> `morgan` -> `rateLimit` -> `express.json({ limit: '10mb' })` -> `authMiddleware` -> RBAC / tenancy guards.
- Resolves `getServerDeploymentCorpus()` (`ACADEMIC_NON_COMMERCIAL`) before proxying internal calls to FastAPI.

### Tier 3 — Intelligence & RAG Worker Tier (`apps/ai-service`)
Built on FastAPI + Uvicorn + Pydantic v2 (`app/main.py`):
- Request middleware (`bind_legal_corpus_context`) extracts `X-Legal-Corpus` into an async `ContextVar`.
- Mounts 15 internal routers covering Chat RAG, Judgment search/synthesis, Situation Research, Document Extraction/OCR, Classification, Summarization, FIR/Notice/Contract Analysis, Document Comparison, Document RAG, Case Intelligence, Voice WS/REST, and KB Batch Ingestion.

### Tier 4 — Persistence, Vector & Object Storage Tier
- **MongoDB (`nyaya_ai`)**: 25 normalized collections managed via Mongoose 8.
- **Qdrant (`127.0.0.1:6333`)**: `2048`-dimensional Cosine collections partitioned across academic, commercial, case-private, and legacy indices.
- **Private Storage (`storage.service.js`)**: Path-traversal-safe private directory `apps/server/storage/private` in development, mapping clean object key patterns to S3/MinIO/R2 environment configurations for production.

## 7.3 Architectural Decision Records (Summary)

As documented in [docs/architecture-decisions.md](../architecture-decisions.md), key ADRs enforce:
- **ADR-001**: Separation of Node.js CRUD/Security Gateway from Python FastAPI AI Worker.
- **ADR-002**: Normalized Mongoose collections referencing `caseId` rather than unbounded embedded arrays.
- **ADR-003**: Private object storage outside MongoDB with short-lived pre-signed download/upload tokens.
- **ADR-004**: Qdrant hybrid search with mandatory server-injected `owner_user_id` and `case_id` payload filters.
- **ADR-005 (Phase 20 Extension)**: Dual-corpus fail-closed licensing isolation across MongoDB, Qdrant, Express, FastAPI, and CLI ingestion tools.

See also [diagrams/deployment_diagram.md](diagrams/deployment_diagram.md) and [diagrams/api_request_flow_diagram.md](diagrams/api_request_flow_diagram.md).
