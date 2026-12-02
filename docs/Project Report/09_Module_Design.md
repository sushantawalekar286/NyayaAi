# Chapter 09 — Module Design

Nyaya AI's feature landscape is cleanly partitioned into **Backend-Integrated Production Modules** and **Frontend Preview Modules** (`PREVIEW_FEATURES` in `apps/web/src/features/auth/featureAccess.js`). This chapter documents the exact responsibilities of each module as verified in source code.

## 9.1 Implemented Core Modules

### M1: Authentication, User Profile & Audit Module
- **Files**: `auth.routes.js`, `user.routes.js`, `admin.routes.js`, `auth.controller.js`, `AuthContext.jsx`, `Login.jsx`, `Register.jsx`, `ProfilePage.jsx`.
- **Capabilities**: Registration with explicit role assignment (`Citizen`, `Law Student`, `Lawyer`), credential check via `bcryptjs`, JWT issuance (`15m`), refresh token rotation (`sessions`), `logout-all`, password reset workflow, and security audit trail persistence (`audit_logs`).

### M2: Ask Legal AI (Grounded RAG Chat)
- **Files**: `ChatPage.jsx`, `ChatWindow.jsx`, `ChatSourcePanel.jsx`, `chat.routes.js`, `chat.py`, `rag_service.py`.
- **Capabilities**: Multi-turn legal conversations stored in `conversations` & `messages`, vector search against `academic_legal_*` Qdrant collections, `CitationVerifier` section/act validation, temporal IPC vs. BNS separation, and interactive citation side panels.

### M3: Case Research & Judgment Discovery
- **Files**: `ResearchPage.jsx`, `SituationResearchTab.jsx`, `JudgmentSearchTab.jsx`, `PrecedentAnalysisTab.jsx`, `LegalResearchAssistantTab.jsx`, `research.routes.js`, `judgment.routes.js`, `situation_research.py`, `situation_research_service.py`, `judgments.py`.
- **Capabilities**:
  - *Situation-Based Research*: 3-stage Pydantic JSON extraction (`FactExtractionOutput` -> `ProsecutionAnalysisOutput` -> `DefenceAnalysisOutput`) with deterministic key normalization, single-pass schema repair, and safe fallback.
  - *Judgments & Precedents*: Filter search, vector semantic search, statute linkage (`by-statute`), side-by-side comparison, and save-to-case attachment.

### M4: Document Upload, Forensics & RAG Chat
- **Files**: `DocumentsPage.jsx`, `document.routes.js`, `upload.middleware.js`, `storage.service.js`, `document_processing.py`, `document_intelligence.py`, `document_summary.py`, `fir_analysis.py`, `legal_notice_analysis.py`, `contract_analysis.py`, `document_comparison.py`, `document_rag.py`.
- **Capabilities**: Hardened single-file upload outside MongoDB, text extraction + OCR (`RapidOCR` / `Tesseract`), classification, summarization, domain analyzers (FIR, Legal Notice, Contract), `2–5` document multi-document comparison, and per-document Qdrant RAG indexing (`case_document_chunks`).

### M5: Collaborative Case Workspace & Case Intelligence
- **Files**: `CaseWorkspacePage.jsx`, `CaseIntelligenceTab.jsx`, `CasePrecedentsTab.jsx`, `case.routes.js`, `caseAccess.middleware.js`, `case_intelligence.py`, `case_intelligence_orchestrator.py`.
- **Capabilities**: Full Case CRUD, collaborator permission matrix (`CaseMember`), verified `EvidenceItem`, `TimelineEvent`, `CaseParty`, `CaseIssue`, `CasePrecedent`, and versioned `CaseIntelligenceReport` executive briefs.

### M6: Real-Time Full-Duplex Voice Assistant
- **Files**: `VoiceAssistantPage.jsx`, `audioUtils.js`, `voice.routes.js`, `voice.ws.gateway.js`, `voice.py`, `session_manager.py`, `local_stt.py`, `local_pcm_tts.py`, `gemini_live_bridge.py`, `vad_service.py`.
- **Capabilities**: End-to-end streaming voice assistant supporting 7 Indian/English languages, WebSocket auth proxying, `local_pcm_rag` offline synthesis + optional `gemini_live` native audio, barge-in interruption, and persisted transcripts (`voice_sessions`).

### M7: Admin Platform Governance & Dual-Corpus KB Manager
- **Files**: `AdminPage.jsx`, `KnowledgeBasePanel.jsx`, `admin.routes.js`, `adminLegal.routes.js`, `ingestion.py`, `sc_kb_discovery_service.py`, `sc_kb_ingestion_service.py`, `indic_qa_ingestion_service.py`.
- **Capabilities**: User lifecycle controls, service health checks, audit logs, local dataset discovery, non-commercial licence guard inspection, `IndicLegalQA` indexing (`10,841` records), and checkpoint-resumable Supreme Court PDF batch processing.

## 9.2 Frontend Preview / In-Development Modules (`PREVIEW_FEATURES`)

Verified directly inside `apps/web/src/pages/` and explicitly tagged in `featureAccess.js`:

| Preview Module | Source File | Current Behaviour & Limitation |
|---|---|---|
| **Citizen Help Portal** | `CitizenHelpPage.jsx` | Interactive client-side filter over `MOCK_CITIZEN_CATEGORIES` & government helpline cards (`112`, `1930`, `15100`, `1091/181`, `1915`); no backend AI query endpoint wired. |
| **Virtual Courtroom** | `VirtualCourtroomPage.jsx` | Practice moot transcript with preset bench scenario and simulated `setTimeout` judicial reply; no live LLM bench backend API connected. |
| **Automated Legal Drafting** | `LegalDraftingPage.jsx` | Form-driven preview of `MOCK_DRAFTING_TEMPLATES` with live interpolation, clipboard copy, and browser print; no server DOCX/AI synthesis pipeline connected. |
| **Law Student Academy** | `AcademyPage.jsx` | Static study curriculum cards and MCQ quiz practice (`MOCK_ACADEMY_SUBJECTS`, `MOCK_ACADEMY_MCQS`); progress metrics are mock display data without backend persistence. |
