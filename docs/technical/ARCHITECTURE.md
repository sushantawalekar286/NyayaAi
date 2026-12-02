# Nyaya AI — Technical Architecture Guide

> **Architecture Baseline:** Locked Stack (`AGENTS.md`)  
> **Deployment Mode:** `ACADEMIC_NON_COMMERCIAL` (Dual-Corpus Enabled)  
> **Canonical Architecture Spec:** [architecture.md](../architecture.md) • [phase-20-dual-legal-corpus-architecture.md](../phase-20-dual-legal-corpus-architecture.md)

---

## 1. High-Level Multi-Tier Topology

Nyaya AI is engineered as a decoupled, four-tier architecture separating browser presentation, public API gateway governance, AI/vector orchestration, and persistent storage:

1. **Presentation Tier (`apps/web`, Port `5173`)**: React 18 Single Page Application built with Vite 6, JavaScript (ESModules), Tailwind CSS v4, React Router v6, Axios, and Lucide React.
2. **Public API Gateway & Core Backend (`apps/server`, Port `5000`)**: Node.js v20+ + Express.js 4 + Mongoose 8 + `ws` WebSocket gateway. Owns all browser REST + WebSocket ingress (`/api/v1/*`), JWT + refresh session lifecycle, RBAC authorization, case ownership tenancy checks, private file streaming, and `X-Legal-Corpus` header injection.
3. **Internal AI Microservice (`apps/ai-service`, Port `8000`)**: Python 3.10+ + FastAPI + Uvicorn ASGI service. Isolated from public browser access and authenticated strictly via `X-AI-Service-Secret` (plus HMAC-SHA256 voice session tokens on WebSocket streams). Owns NVIDIA NIM / Gemini LLM orchestration, RAG retrieval, `CitationVerifier`, structured legal extraction/analysis, OCR/PDF parsing, and duplex PCM voice streaming.
4. **Persistence, Vector, & Storage Tier**:
   - **MongoDB (`nyaya_ai`)**: 25 Mongoose collections storing normalized user, session, case, document metadata, chat, judgment, voice session, and corpus governance records.
   - **Qdrant (`127.0.0.1:6333`)**: 2048-dimensional Cosine similarity collections partitioned across legacy, `ACADEMIC_NON_COMMERCIAL`, `COMMERCIAL_ELIGIBLE`, and private `case_document_chunks`.
   - **Private File Storage (`apps/server/src/services/storage.service.js`)**: Path-traversal-safe private object key layout (`user-documents/{userId}/{caseIdOrStandalone}/{documentId}/...`), backed by private local storage in development and S3-compatible configuration keys (`STORAGE_PROVIDER`, `STORAGE_BUCKET`) in production.

```mermaid
flowchart LR
    Browser["React 18 SPA (Port 5173)"]
    Gateway["Node.js + Express Gateway (Port 5000)"]
    MongoDB[("MongoDB - nyaya_ai (25 Collections)")]
    Storage[("Private Object Storage (Local Dev / S3-Compatible)")]
    FastAPI["Python FastAPI AI Worker (Port 8000)"]
    Qdrant[("Qdrant Vector Engine (2048-dim Cosine)")]
    NVIDIA["NVIDIA NIM APIs (Nemotron LLM / Embed / Rerank / Parse)"]
    Gemini["Google Gemini Live Audio API (Optional Cloud Mode)"]

    Browser -->|"HTTPS REST + WS (/api/v1/*) JWT Bearer"| Gateway
    Gateway -->|"Mongoose 8 ODM"| MongoDB
    Gateway -->|"Stream / Read / Delete Keys"| Storage
    Gateway -->|"Internal HTTP + WS (X-AI-Service-Secret + X-Legal-Corpus)"| FastAPI
    FastAPI -->|"Cosine Hybrid Vector Search"| Qdrant
    FastAPI -->|"Embeddings / Rerank / LLM / Parse"| NVIDIA
    FastAPI -.->|"Native Audio WS (When GEMINI_API_KEY Set)"| Gemini
```

---

## 2. Service Responsibility Matrix

| Service / Layer | Runtime | Owns | Explicitly Prohibited |
|---|---|---|---|
| `apps/web` | Browser (Vite / React 18) | UI state, JWT refresh interceptor, Web Audio PCM worklet (`16 kHz` in / `24 kHz` out), role-based navigation guards | Holding LLM API keys, holding `AI_SERVICE_SECRET`, choosing Qdrant collections, querying FastAPI directly |
| `apps/server` | Node.js / Express 4 | Auth, RBAC, Case Tenancy, Audit Logging, Private File Storage I/O, `X-Legal-Corpus` enforcement, WS Auth Proxy | Running ML models directly, embedding raw PDF binaries in MongoDB |
| `apps/ai-service` | Python / FastAPI | NVIDIA Nemotron & Gemini orchestration, Qdrant search, `CitationVerifier`, PDF/OCR extraction, local STT/TTS, Situation/Document analysis | Managing end-user sessions/passwords, executing MongoDB user CRUD, exposing public browser auth |

---

## 3. Core Subsystem Flows

### 3.1 Dual-Corpus Governance (`ACADEMIC_NON_COMMERCIAL` vs `COMMERCIAL_ELIGIBLE`)
Implemented in [legalCorpus.js](../../apps/server/src/constants/legalCorpus.js) and [legal_corpus.py](../../apps/ai-service/app/core/legal_corpus.py):
- Every request proxied by Node.js to FastAPI includes the server-resolved `X-Legal-Corpus` header (`NYAYA_DEPLOYMENT_CORPUS`, currently `ACADEMIC_NON_COMMERCIAL`).
- FastAPI middleware (`bind_legal_corpus_context` in [main.py](../../apps/ai-service/app/main.py)) binds `active_legal_corpus_var` (`ContextVar`) per request.
- In `COMMERCIAL_ELIGIBLE` mode, fail-closed filters permit only chunks with `corpus_id == "COMMERCIAL_ELIGIBLE"` and `commercial_use_allowed == True`, with zero fallback to academic or legacy collections. Currently, commercial collections remain empty (`0` vectors; `NOT_APPROVED`).

### 3.2 Real-Time Full-Duplex Voice Pipeline
- **Gateway Proxy (`apps/server/src/services/voice.ws.gateway.js`)**: Upgrades `/api/v1/voice/ws/:sessionId` only after validating JWT Bearer token, active account & role, MongoDB `VoiceSession` ownership, short-lived `sessionToken`, and `AI_SERVICE_SECRET`. Opens upstream WebSocket to FastAPI `/ws/internal/voice/{sessionId}` and persists finalized user and assistant turns into MongoDB `voice_sessions`.
- **Dual Audio Engine (`apps/ai-service/app/api/routes/voice.py`)**:
  - `gemini_live` mode (when `VOICE_ENGINE_MODE != "local_pcm"` and `GEMINI_API_KEY` is configured).
  - `local_pcm_rag` mode (active local default via `VOICE_ENGINE_MODE=auto` when cloud key is omitted): executes WebRTC/RMS VAD, noise suppression, `faster-whisper` local STT, RAG legal answer synthesis, and Windows `System.Speech` `24 kHz` PCM synthesis streamed identically over WebSocket.

### 3.3 Asynchronous & Structured Document Intelligence
- Uploads under `POST /api/v1/documents/upload` validate MIME type/size, store binary payloads outside MongoDB via `storage.service.js`, and store metadata + SHA-256 hash in `documents`.
- Analysis pipelines (Extraction, Classification, Summarization, FIR Analysis, Legal Notice Analysis, Contract Analysis, Document Comparison, and Document Chat RAG) dispatch bounded text segments + case/document metadata from Node.js to internal FastAPI routes and persist structured reports back to MongoDB.

---

## 4. Related Architectural Documents

- [architecture.md](../architecture.md) — Locked global system blueprint
- [architecture-decisions.md](../architecture-decisions.md) — ADRs 001–007
- [phase-20-dual-legal-corpus-architecture.md](../phase-20-dual-legal-corpus-architecture.md) — Physical & metadata dual-corpus separation
- [../Project Report/diagrams/system_architecture_diagram.md](../Project%20Report/diagrams/system_architecture_diagram.md) — Editable Mermaid diagram
