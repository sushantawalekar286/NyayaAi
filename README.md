# Nyaya AI — Indian Legal Intelligence Platform

Nyaya AI is an AI-powered Indian Legal Intelligence Platform designed for **Citizens**, **Law Students**, **Lawyers**, and **Platform Administrators**. Built on a strict multi-tier microservice architecture combining **React 18**, **Node.js / Express**, **Python / FastAPI**, **MongoDB (`nyaya_ai`)**, **Qdrant Vector Search**, and **NVIDIA Nemotron / Google Gemini models**, Nyaya AI delivers statutory retrieval, citation-verified legal Q&A, structured prosecution/defence situation research, document forensics (OCR, FIR, legal notice, contract analysis, multi-document comparison), collaborative case workspaces, and full-duplex real-time voice assistance.

> **Current Corpus Governance Mode:** `ACADEMIC_NON_COMMERCIAL`  
> **Commercial Corpus Status:** `COMMERCIAL_ELIGIBLE` holds **`0` vectors** (`NOT_APPROVED` for commercial SaaS deployment; safeguarded by `LicenseSafeguardError`).

---

## 1. Abstract & Motivation

Legal literacy, case precedent discovery, and statutory cross-referencing in India face severe friction due to fragmented judgments, procedural complexity, and the historic 2024 statutory transition from colonial-era criminal codes (**IPC 1860**, **CrPC 1973**, **IEA 1872**) to modernized codes (**BNS 2023**, **BNSS 2023**, **BSA 2023**).

Nyaya AI addresses this gap by grounding generative legal intelligence strictly in retrieved Indian statutory provisions and judicial authorities, enforcing temporal code separation, verifying every AI citation against retrieved chunks via `CitationVerifier`, isolating private case files per tenant, and separating non-commercial academic datasets from future commercial-eligible corpora.

---

## 2. Problem Statement & Core Objectives

### Problem Statement
- General-purpose LLMs frequently hallucinate Indian statutory sections, mis-map IPC to BNS provisions, fabricate case citations, and mix private user uploads with untrusted context.
- Legal documents in Indian practice arrive as scanned/image PDFs (FIRs, contracts, legal notices) requiring reliable OCR and structured extraction.
- Academic NLP datasets such as Kaggle's *Indian Supreme Court Judgments* (`CC BY-NC-SA 4.0`) impose strict non-commercial restrictions that must never leak into future commercial deployments.

### Core Objectives
1. Enforce a locked, security-first gateway architecture (`React` -> `Node.js/Express` -> `Python/FastAPI`).
2. Ground all legal reasoning in `2048`-dimensional Qdrant hybrid vector search (`nvidia/nemotron-3.5-embed-1b`) and temporal statutory rules.
3. Validate citations substantively (`CitationVerifier`) and reject fabricated statutory references.
4. Provide structured situation-based research splitting Fact Extraction, Prosecution Assessment, and Defence Analysis with schema repair & deterministic fallbacks.
5. Support full-duplex PCM WebSocket voice interaction (`16 kHz` mic capture -> VAD/STT/RAG -> `24 kHz` streamed audio).
6. Enforce physical and metadata dual-corpus separation (`ACADEMIC_NON_COMMERCIAL` vs empty fail-closed `COMMERCIAL_ELIGIBLE`).

---

## 3. Modules & Implementation Status

| Module | Location (`apps/web`, `apps/server`, `apps/ai-service`) | Status |
|---|---|---|
| **Auth, Sessions & RBAC** | JWT + SHA-256 refresh tokens, 4 roles (`Citizen`, `Law Student`, `Lawyer`, `Admin`) | **Implemented** |
| **Ask Legal AI (RAG Chat)** | `/api/v1/chat/*`, `CitationVerifier`, `RAGService`, source panel | **Implemented** |
| **Situation Case Research** | `/api/v1/research/situation`, Fact -> Prosecution -> Defence schemas | **Implemented** |
| **Judgments & Precedents** | `/api/v1/judgments/*`, `/api/v1/legal/*`, semantic & statutory search | **Implemented** |
| **Document Analysis & RAG** | `/api/v1/documents/*`, OCR fallback, FIR, Notice, Contract, Summary, Compare, Doc Chat | **Implemented** |
| **Case Workspace & Briefs** | `/api/v1/cases/*`, Evidence, Parties, Issues, Timeline, Precedents, Executive Brief | **Implemented** |
| **Voice-to-Voice Assistant** | `/api/v1/voice/*`, WS `/api/v1/voice/ws/:id`, `local_pcm_rag` & optional `gemini_live` | **Implemented** |
| **Admin Governance & KB UI** | `/api/v1/admin/*`, `/api/v1/admin/legal/*`, `AdminPage.jsx`, `KnowledgeBasePanel.jsx` | **Implemented** |
| **IndicLegalQA Knowledge Base** | `academic_legal_qa_chunks` (`10,841` unique QA pairs indexed & synced) | **Implemented** |
| **Supreme Court PDF Corpus** | `archive.zip` (`48,294` PDFs); checkpoint batch pipeline indexed `633` docs (`17,261` live vectors) | **Partially Implemented (In Progress)** |
| **Citizen Help / Virtual Courtroom / Drafting / Academy** | Marked `PREVIEW_FEATURES` in `featureAccess.js`; UI views backed by preview templates/simulations | **In Development (Preview UI)** |
| **Commercial Legal Corpus** | Isolated `commercial_legal_*` Qdrant collections (`0` vectors) | **Blocked (`NOT_APPROVED`)** |

---

## 4. Frozen Technology Stack

| Layer | Technologies |
|---|---|
| **Frontend** | React `18.3.1`, Vite `6.0.7`, JavaScript (ESModules), Tailwind CSS `v4`, React Router `v6`, Axios, Lucide React, Web Audio Worklets |
| **API Gateway** | Node.js `v20+`, Express `4.21.2`, Mongoose `8.9.5`, `ws`, `helmet`, `cors`, `express-rate-limit`, `jsonwebtoken`, `bcryptjs` |
| **AI Microservice** | Python `3.10+`, FastAPI, Uvicorn, Pydantic `v2`, `httpx`, `qdrant-client`, `pypdf`, `pypdfium2`, `pytesseract`, `rapidocr-onnxruntime`, `faster-whisper` (optional local STT) |
| **Models & APIs** | `nvidia/nemotron-3.5-bolt-e4b` (LLM), `nvidia/nemotron-3.5-embed-1b` (`2048`d embeddings), `nvidia/nemotron-3.5-rerank-8b`, `nvidia/nemotron-3.5-parse`, Gemini Live (optional cloud audio), Windows `System.Speech` `24 kHz` local PCM TTS |
| **Databases & Storage** | MongoDB `v7+` (`nyaya_ai`, 25 collections), Qdrant (`2048`-dim Cosine collections), Private Local / S3-Compatible Storage |

---

## 5. System Architecture Diagram

```mermaid
flowchart TD
    UserBrowser["Client Browser - React 18 SPA (Port 5173)"]
    NodeGateway["Node.js + Express Gateway + WS Proxy (Port 5000)"]
    MongoDB[("MongoDB nyaya_ai - 25 Normalized Collections")]
    ObjectStore[("Private Object Storage - Local / S3 Keys")]
    FastAPI["Python FastAPI Internal AI Worker (Port 8000)"]
    Qdrant[("Qdrant Vector Engine - 2048-dim Cosine")]
    NVIDIANim["NVIDIA NIM APIs - Nemotron Chat / Embed / Rerank / Parse"]
    GeminiLive["Google Gemini Live API - Optional Cloud Native Audio"]

    UserBrowser -->|"REST /api/v1/* + WS JWT Bearer"| NodeGateway
    NodeGateway -->|"Mongoose 8 ODM + Audit Logs"| MongoDB
    NodeGateway -->|"Stream Private Files + SHA-256 Keys"| ObjectStore
    NodeGateway -->|"Internal HTTP + WS (X-AI-Service-Secret + X-Legal-Corpus)"| FastAPI
    FastAPI -->|"Corpus & Tenant Filtered Hybrid Search"| Qdrant
    FastAPI -->|"RAG Synthesis, Embeddings, Rerank & OCR Parse"| NVIDIANim
    FastAPI -.->|"Optional Duplex Audio Bridge"| GeminiLive
```

---

## 6. Architecture Highlights

- **API Architecture**: Every public route sits under `/api/v1/` on Express (`health`, `auth`, `users`, `admin`, `admin/legal`, `cases`, `documents`, `legal`, `chat`, `judgments`, `research`, `voice`) using standard `{ success, data, message }` envelopes. FastAPI is isolated behind `X-AI-Service-Secret`.
- **Database & Qdrant Architecture**: MongoDB stores 25 normalized collections (`users`, `sessions`, `cases`, `documents`, `sc_knowledge_documents`, `indic_legal_qa_records`, `voice_sessions`, etc.) with zero raw PDF binaries. Qdrant isolates `academic_legal_*`, `commercial_legal_*`, `case_document_chunks`, and legacy collections at `2048` dimensions.
- **AI & RAG Pipeline**: Query analysis -> `X-Legal-Corpus` binding -> Qdrant retrieval (`academic_legal_*` with payload metadata + optional rerank) -> Nemotron prompt grounding -> `CitationVerifier` -> persisted response.
- **Voice AI Architecture**: Browser Web Audio AudioWorklet captures `16 kHz` PCM frames over `/api/v1/voice/ws/:sessionId` -> Node.js verifies JWT, role, and `VoiceSession` -> FastAPI runs `local_pcm_rag` (VAD + local STT + RAG + `System.Speech` `24 kHz` PCM TTS) or `gemini_live` when configured, streaming audio chunks back with interruption support.
- **Security & RBAC**: 6-layer Defense-in-Depth (`helmet`, CORS, rate limiters, 15m JWT + 30d SHA-256 refresh sessions, RBAC permission matrix, `verifyCaseAccess` tenancy checks, `X-Legal-Corpus` header control, `audit_logs`).

---

## 7. Quick Installation & Runbook

See the complete setup manual at [docs/technical/SETUP_AND_INSTALLATION.md](docs/technical/SETUP_AND_INSTALLATION.md).

```powershell
# 1. Install Node workspaces
npm install

# 2. Create Python venv & install dependencies
python -m venv apps\ai-service\.venv
apps\ai-service\.venv\Scripts\python.exe -m pip install -r apps\ai-service\requirements.txt

# 3. Configure environment files from .env.example templates (never commit real .env files)
#    apps/web/.env, apps/server/.env, apps/ai-service/.env

# 4. Ensure MongoDB (27017) & Qdrant (6333) are running, then start all 3 tiers:
npm run dev:all
```

Automated test suites present in repository (`25` Node.js test files + `32` Python `pytest` files):
```powershell
npm test --workspace=apps/server
apps\ai-service\.venv\Scripts\python.exe -m pytest apps\ai-service\tests
```

---

## 8. Documentation & Academic Project Report

### Technical Guides (`docs/technical/`)
- [ARCHITECTURE.md](docs/technical/ARCHITECTURE.md) — Multi-tier architecture, dual-corpus isolation & voice/document subsystems
- [API_REFERENCE.md](docs/technical/API_REFERENCE.md) — Public `/api/v1/*` and internal FastAPI route inventory
- [DATABASE_DESIGN.md](docs/technical/DATABASE_DESIGN.md) — MongoDB 25 collections & Qdrant vector collections
- [SECURITY.md](docs/technical/SECURITY.md) — RBAC matrix, JWT/session hashing, tenancy & licence safeguards
- [SETUP_AND_INSTALLATION.md](docs/technical/SETUP_AND_INSTALLATION.md) — Prerequisites, `.env.example` keys, startup & testing
- [PROJECT_STATUS_AND_ROADMAP.md](docs/technical/PROJECT_STATUS_AND_ROADMAP.md) — Module completion matrix & roadmap

### Academic Project Report (`docs/Project Report/`)
- **[Project Report Index (README)](docs/Project%20Report/README.md)** — Complete 20-chapter academic project report, 12 editable Mermaid diagrams (`docs/Project Report/diagrams/`), and verified system screenshots (`docs/Project Report/assets/`).

### Locked Architecture Specifications (`docs/`)
- [architecture.md](docs/architecture.md) • [database-schema.md](docs/database-schema.md) • [api-contracts.md](docs/api-contracts.md) • [security-architecture.md](docs/security-architecture.md) • [architecture-decisions.md](docs/architecture-decisions.md) • [phase-20-dual-legal-corpus-architecture.md](docs/phase-20-dual-legal-corpus-architecture.md) • [legal-dataset-license-assessment.md](docs/legal-dataset-license-assessment.md)
