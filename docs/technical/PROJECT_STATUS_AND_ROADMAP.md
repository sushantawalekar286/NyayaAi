# Nyaya AI — Project Status and Future Roadmap

> **Active Corpus Mode:** `ACADEMIC_NON_COMMERCIAL`  
> **Commercial Clearance Status:** `NOT_APPROVED` (`COMMERCIAL_ELIGIBLE` collections = `0` vectors)

---

## 1. Implementation Matrix Across Modules

| Module | Status | Evidence / Technical Reality |
|---|---|---|
| **Authentication & Security Layer** | **Implemented** | JWT (`15m`), SHA-256 refresh sessions (`sessions`), `bcryptjs`, RBAC (`Citizen`, `Law Student`, `Lawyer`, `Admin`), Helmet, CORS, rate limiters |
| **Ask Legal AI (RAG Chat)** | **Implemented** | Grounded RAG queries over Qdrant + MongoDB statutes, `CitationVerifier` enforcement, BNS/IPC regime checks, source provenance panels |
| **Situation-Based Case Research** | **Implemented** | Multi-stage structured JSON pipeline (`FactExtractionOutput` -> `ProsecutionAnalysisOutput` -> `DefenceAnalysisOutput`) with deterministic fallback & schema validation |
| **Judgment Search & Precedent Finder** | **Implemented** | Hybrid keyword/filter + semantic vector search over Qdrant & MongoDB judgments, statutory filter, side-by-side comparison |
| **Document Upload & Deep Analysis** | **Implemented** | Private storage key layout, PDF/DOCX extraction + OCR fallback (`pytesseract`/`rapidocr`), Summarizer, FIR Analysis, Legal Notice Analysis, Contract Analysis, Document Comparison, Document Chat RAG |
| **Case Workspace & Case Intelligence** | **Implemented** | Case CRUD, member matrix, normalized evidence/parties/issues/timelines/precedents, versioned Executive Case Brief orchestration |
| **Real-Time Voice Assistant** | **Implemented** | WebSocket proxy (`apps/server/src/services/voice.ws.gateway.js`) + FastAPI WS (`/ws/internal/voice/{sessionId}`), Web Audio worklet (`16 kHz` in / `24 kHz` PCM out), `local_pcm_rag` (`faster-whisper` + Windows `System.Speech`) & optional `gemini_live` |
| **Dual-Corpus Governance & Admin KB** | **Implemented** | `ACADEMIC_NON_COMMERCIAL` vs `COMMERCIAL_ELIGIBLE`, `LicenseSafeguardError`, `AdminPage.jsx`, `KnowledgeBasePanel.jsx` |
| **IndicLegalQA Ingestion (`10,841` QA Pairs)** | **Implemented** | Reconciled from `10K` + `10K_Revised` -> `10,841` vectors in `academic_legal_qa_chunks` + `indic_legal_qa_records` |
| **Supreme Court PDF Ingestion (~48K Archive)** | **Partially Implemented (In Progress)** | Checkpoint-resumable batch ingestion (`ingest_sc_kb.py`); `633` judgments (`17,261` live vectors) indexed into `academic_legal_judgment_chunks` out of `48,294` discovered PDFs; batch runs ongoing |
| **Citizen Help Portal** | **In Development (Preview UI)** | Frontend UI with `MOCK_CITIZEN_CATEGORIES` & helpline cards (`PREVIEW_FEATURES`); not yet wired to dedicated backend AI endpoints |
| **Virtual Courtroom Simulation** | **In Development (Preview UI)** | Frontend moot hearing transcript UI with simulated timer responses (`PREVIEW_FEATURES`); backend interactive judge engine pending |
| **Automated Legal Drafting Studio** | **In Development (Preview UI)** | Frontend form-driven statutory templates (`MOCK_DRAFTING_TEMPLATES`) with copy/print (`PREVIEW_FEATURES`); AI-assisted custom drafting API pending |
| **Law Student Academy & MCQs** | **In Development (Preview UI)** | Frontend curriculum & MCQ cards (`MOCK_ACADEMY_SUBJECTS`, `MOCK_ACADEMY_MCQS`); backend quiz persistence & adaptive scoring pending |
| **Commercial Knowledge Corpus (`COMMERCIAL_ELIGIBLE`)** | **Blocked (`0` Vectors / `NOT_APPROVED`)** | Architectural isolation complete; intentionally empty pending commercial licensing or official public-domain e-SCR / India Code ingestion |

---

## 2. Live Database & Vector Snapshot (Observed)

- **MongoDB (`nyaya_ai`)**: 25 active collections (`users`: 6, `legal_sources`: 13, `legal_provisions`: 2,517, `judgments`: 6, `legal_datasets`: 2, `indic_legal_qa_records`: 10,841, `sc_knowledge_documents`: 462+ synced checkpoint docs, `audit_logs`: 157, `voice_sessions`: 34).
- **Qdrant (`2048` dimensions, `Cosine`)**:
  - `academic_legal_statute_chunks`: `2,808` vectors
  - `academic_legal_qa_chunks`: `10,841` vectors
  - `academic_legal_judgment_chunks`: `17,261` vectors (`633` judgments indexed so far out of `48,294` PDFs)
  - `commercial_legal_*`: `0` vectors across all three commercial collections

---

## 3. Near-Term & Long-Term Roadmap

### Short-Term Technical Priorities
1. **Complete Academic Supreme Court Batch Ingestion**: Resume resumable checkpoint batches across remaining unprocessed entries of the `48,294`-PDF `archive.zip` dataset, handling OCR-heavy scans cleanly and tracking retry telemetry.
2. **Backend Integration for Preview Modules**: Connect Citizen Help, Virtual Courtroom (multi-turn judicial evaluator), Legal Drafting Studio (statute-grounded DOCX/PDF drafting), and Law Academy quiz analytics to authenticated `/api/v1/` + FastAPI endpoints.
3. **Production S3 / MinIO Adapter Activation**: Enable live S3/MinIO SDK client transport alongside the existing private storage key contract and pre-signed URL workflow.

### Long-Term Governance & Production Priorities
1. **Verified Commercial Source Pipeline**: Ingest primary public-domain official statutes (India Code / Gazette notifications) and official Supreme Court e-SCR records with explicit legal counsel verification (`permission_evidence_ref`) to populate `COMMERCIAL_ELIGIBLE`.
2. **Full Role-Isolated Live RBAC Verification**: Execute multi-role E2E test suites across dedicated isolated accounts for all four roles (`Citizen`, `Law Student`, `Lawyer`, `Admin`), closing the partial live-verification gap noted in [NYAYAI_P0_17_8_LIVE_RBAC_VERIFICATION.md](../NYAYAI_P0_17_8_LIVE_RBAC_VERIFICATION.md).
3. **Multilingual Indic Legal Support & Performance Caching**: Introduce Redis caching (when formally approved per `AGENTS.md`) and expand Hindi/regional legal retrieval and voice prompts.
