# Chapter 06 — Software Requirements Specification (SRS)

## 6.1 Functional Requirements

### FR-1: Authentication, Session & User Management
- Users shall register (`Citizen`, `Law Student`, `Lawyer`; `Admin` excluded from public self-escalation), authenticate with email/password (`bcryptjs`), rotate short-lived JWT access tokens (`15m`) via HttpOnly SHA-256 refresh sessions (`30d`), log out globally (`logout-all`), and perform password recovery.
- Administrators shall list/filter users, toggle `isActive` status (with self-lockout protection), modify user roles, and inspect `audit_logs`.

### FR-2: Grounded Legal Chat (Ask Legal AI)
- Authenticated users shall create, rename, list, stop, regenerate, and delete conversations backed by MongoDB `conversations` and `messages`.
- Queries shall retrieve top-ranked chunks from Qdrant under the active corpus header (`X-Legal-Corpus`), preserve temporal boundaries (IPC/CrPC/IEA vs. BNS/BNSS/BSA), and attach `CitationVerifier` verification metadata and `sourcesUsed`.

### FR-3: Situation-Based Case Research & Judgments
- Users shall submit factual legal narratives to `/api/v1/research/situation` and receive validated structured JSON decomposed into:
  - `FactExtractionOutput` (`F1, F2, ...` IDs distinguishing `USER_REPORTED`, `AI_INFERRED`, and `UNKNOWN`).
  - `ProsecutionAnalysisOutput` (potentially applicable offences, essential elements, missing facts).
  - `DefenceAnalysisOutput` (independent defences, applicability conditions, weakening facts, uncertainties).
- Users shall search judgments via keyword filters, semantic embeddings, statute filters (`by-statute`), side-by-side comparisons, and `precedent-finder`.

### FR-4: Document Upload, Forensics & Case Workspace
- `Law Student`, `Lawyer`, and `Admin` roles shall upload legal PDF/DOCX/TXT files up to server validation limits into private storage (`storageKey` + `sha256Checksum`).
- Documents shall support text extraction + OCR fallback, classification, summarization, FIR inspection, legal notice review, contract risk analysis, multi-document comparison (`2–5` docs), and tenant-scoped Document RAG chat.
- Case matters (`/api/v1/cases/:caseId/*`) shall manage collaborators (`case_members`), `evidence_items`, `timeline_events`, `case_parties`, `case_issues`, `case_precedents`, and versioned `CaseIntelligenceReport` briefs.

### FR-5: Real-Time Full-Duplex Voice Assistant
- Authenticated users shall establish VoiceSessions (`/api/v1/voice/sessions`), stream `16 kHz` microphone PCM frames over WebSocket `/api/v1/voice/ws/:sessionId`, receive streamed `24 kHz` audio chunks, view partial/final transcriptions and RAG sources, interrupt mid-speech (barge-in), and save conversation turns to `voice_sessions`.

### FR-6: Dual-Corpus Knowledge Base Administration
- `Admin` users shall discover local datasets, approve/deny non-commercial usage gates (never bypassing `LicenseSafeguardError` on `CC BY-NC-SA 4.0`), ingest `IndicLegalQA` and incremental batches of Supreme Court PDFs, pause/retry batches, and inspect live sync statistics.

### FR-7: Academic Preview Workflows (`PREVIEW_FEATURES`)
- Role-restricted preview interfaces shall present Citizen Help guides, Virtual Courtroom moot transcripts, Automated Legal Drafting templates, and Law Academy curriculum/MCQ study views.

## 6.2 Non-Functional Requirements

| Category | Requirement & Verifiable Baseline |
|---|---|
| **Security & Isolation** | Zero public access to FastAPI (`X-AI-Service-Secret`); strict JWT validation; Helmet CSP/headers; CORS origin validation; rate limiting (`500/15m` API, `30/15m` auth, `5/15m` password reset). |
| **Tenant Privacy** | Server-side injection of `owner_user_id` + `case_id` in Qdrant; ObjectId format validation; ownership/membership guards on every private resource. |
| **Legal Truthfulness** | Mandatory disclaimer (*"NyayaAI provides legal intelligence and research assistance, not formal legal counsel."*); `CitationVerifier` rejection of fabricated statutory citations; `INSUFFICIENT_COMMERCIAL_EVIDENCE` fail-closed guard. |
| **Storage Scalability** | Normalized 25-collection MongoDB design; zero binary file blobs inside MongoDB; S3-ready storage key contract. |
| **Fault Tolerance** | Single-pass JSON repair + deterministic fallback for Situation Research; OCR fallback (`RapidOCR` / `Tesseract`) for image PDFs; `local_pcm_rag` zero-cost fallback when `GEMINI_API_KEY` is absent. |

## 6.3 Hardware & Software Interface Requirements
- **Development Workstation**: Windows 10/11 (or Linux), `8 GB+` RAM recommended (`16 GB` recommended for batch ingestion + local STT), Node.js `v20+`, Python `3.10+`, MongoDB `7+`, Qdrant `1.9+`.
- **Network Interfaces**: HTTP/WebSocket client port `5173`, Express Gateway `:5000`, FastAPI internal `:8000`, Qdrant `:6333`, MongoDB `:27017`, HTTPS outbound to `integrate.api.nvidia.com`.
