# NyayaAI — Phase 9 Implementation Roadmap
## Case Intelligence: Step-by-Step Execution Plan

> **STATUS: LOCKED IMPLEMENTATION ROADMAP**  
> **MODULE: Phase 9 — Case Intelligence**  
> **BRANCH: `feature/phase-9-case-intelligence` | BASELINE COMMIT: `a05a3b5`**

---

## Roadmap Overview

Phase 9 integrates all Phase 8 legal document intelligence features into a unified, multi-document **Case Intelligence Workspace**:

```mermaid
flowchart LR
    S1["Step 1: Architecture, Schemas & API Design"] --> S2["Step 2: Database Models & Schemas"]
    S2 --> S3["Step 3: Python AI Case Intelligence Engine"]
    S3 --> S4["Step 4: Case Intelligence Integration (Backend + Frontend)"]
    S4 --> S5["Step 5: Security Hardening, Tenancy Audits & Final Polish"]
```

---

## Step 1: Architecture Review, Requirements & Database/API Design (Completed)
* **Objective:** Design the complete architectural baseline, database schemas, REST contracts, AI pipelines, and roadmap for Phase 9 without altering frozen code.
* **Features:**
  - Architecture review of existing case-management code (`cases`, `case_members`, `documents`, `evidence_items`, `timeline_events`).
  - Database schema specifications for `case_parties`, `case_issues`, `case_intelligence_reports`, and schema extensions.
  - REST API contracts for intelligence, chronology, parties, and issues.
  - Python AI microservice orchestration design.
* **Files Created/Modified:**
  - `docs/phase-9-architecture.md`
  - `docs/phase-9-database-design.md`
  - `docs/phase-9-api-contracts.md`
  - `docs/phase-9-ai-architecture.md`
  - `docs/phase-9-implementation-roadmap.md`
* **Dependencies:** Phase 8 completion (baseline commit `a05a3b5`).
* **Completion Criteria:** All 5 architectural documents authored, Git branch created, zero unauthorized code/schema changes.
* **Status:** **COMPLETED** (Commit `5ab7805`).

---

## Step 2: Case Data Models, Extended Schemas & Case Workspace Persistence (Completed)
* **Objective:** Implement Mongoose models for new Phase 9 collections and non-breaking extensions on existing models.
* **Features:**
  - Implemented `apps/server/src/models/CaseParty.js` with role enums, entity types, presumption of innocence checks, and cross-case validation.
  - Implemented `apps/server/src/models/CaseIssue.js` with category enums, statutory version tracking, priority, and cross-case validation.
  - Implemented `apps/server/src/models/CaseIntelligenceReport.js` with report versioning, generation mode, storageKey, and execution metadata.
  - Safely extended `apps/server/src/models/Case.js` (`intelligenceStatus`, `lastAnalyzedAt`, `activeIntelligenceReportId`).
  - Safely extended `apps/server/src/models/TimelineEvent.js` (`source`, `documentId`, `pageNumber`, `sourceExcerpt`, `confidence`, `isVerified`, `dateCertainty`).
  - Created automated test suite `apps/server/tests/case-models.test.js` (25/25 passing).
* **Files Created/Modified:**
  - `apps/server/src/models/CaseParty.js` (Created)
  - `apps/server/src/models/CaseIssue.js` (Created)
  - `apps/server/src/models/CaseIntelligenceReport.js` (Created)
  - `apps/server/src/models/Case.js` (Modified)
  - `apps/server/src/models/TimelineEvent.js` (Modified)
  - `apps/server/tests/case-models.test.js` (Created)
* **Database Impact:** 3 new collections (`case_parties`, `case_issues`, `case_intelligence_reports`), 2 extended schemas with compound indexes.
* **Tests:** 25 passing unit tests covering validation, enums, defaults, cross-case protections, and versioning. Regression test suite verified.
* **Completion Criteria:** All models instantiate cleanly, pass validation tests, and preserve backward compatibility.
* **Status:** **COMPLETED**.

---

## Step 3: Python AI Case Intelligence Engine & Internal Pipelines
* **Objective:** Implement the Python FastAPI case intelligence orchestration engine, Pydantic schemas, and Gemini/fallback pipelines.
* **Features:**
  - Pydantic v2 request/response schemas for case intelligence (`case_intelligence.py`).
  - Multi-document chronology synthesizer with date conflict detection and ISO formatting (`case_chronology_synthesizer.py`).
  - Party disambiguation engine with strict presumption of innocence (`case_party_disambiguator.py`).
  - Legal issue and statutory mapping engine (BNS 2023 vs IPC 1860, BNSS 2023 vs CrPC 1973, BSA 2023 vs IEA 1872) (`case_issue_mapper.py`, `case_statutory_mapper.py`).
  - Contradiction and missing information analyzer (`case_contradiction_detector.py`).
  - Internal endpoint `POST /api/v1/internal/cases/intelligence/generate` and root alias `/internal/cases/intelligence/generate` secured by `X-AI-Service-Secret` (`case_intelligence.py`).
  - Robust deterministic rule-based fallback generator with `<UNTRUSTED_CASE_DATA>` prompt injection isolation (`case_intelligence_orchestrator.py`).
* **Files Changed/Created:**
  - `apps/ai-service/app/schemas/case_intelligence.py` (Created)
  - `apps/ai-service/app/services/case_statutory_mapper.py` (Created)
  - `apps/ai-service/app/services/case_chronology_synthesizer.py` (Created)
  - `apps/ai-service/app/services/case_party_disambiguator.py` (Created)
  - `apps/ai-service/app/services/case_issue_mapper.py` (Created)
  - `apps/ai-service/app/services/case_contradiction_detector.py` (Created)
  - `apps/ai-service/app/services/case_intelligence_orchestrator.py` (Created)
  - `apps/ai-service/app/api/routes/case_intelligence.py` (Created)
  - `apps/ai-service/app/main.py` (Modified - registered router under `/api/v1` and root)
  - `apps/ai-service/tests/test_case_intelligence.py` (Created - 18 passing tests)
* **AI Impact:** Full internal multi-document reasoning pipeline with prompt injection defenses and strict evidentiary provenance.
* **Tests:** Python unittest suite (18/18 tests passed) verifying schema parsing, prompt boundary isolation, statutory mapping, and deterministic fallback. Full suite passing (182/182 tests).
* **Completion Criteria:** 100% test pass on internal case intelligence routes with mock and fallback coverage.
* **Status:** **COMPLETED**.

---

## Step 4: Complete Case Intelligence Integration — Backend + Frontend (Completed)
* **Objective:** Implement the end-to-end integration connecting the Python AI Case Intelligence Engine, Node.js API Gateway, MongoDB persistence, private object storage, and the React 18 Case Intelligence workspace UI.
* **Features:**
  - Node.js service-to-service communication with FastAPI engine (`apps/server/src/services/ai.service.js`).
  - Intelligence generation (`POST /api/v1/cases/:caseId/intelligence/generate`), status (`GET /api/v1/cases/:caseId/intelligence/status`), active report retrieval (`GET /api/v1/cases/:caseId/intelligence`), version history (`GET /api/v1/cases/:caseId/intelligence/history`), version retrieval (`GET /api/v1/cases/:caseId/intelligence/versions/:version`), and safe retry (`POST /api/v1/cases/:caseId/intelligence/retry`).
  - Automatic bidirectional sync of AI-extracted entities with deduplication:
    - Chronology milestones synced to `timeline_events` with `source: 'ai_extracted'`, `isVerified: false`.
    - Parties and witnesses synced to `case_parties` with strict presumption of innocence (`isProvenFact: false`), `isVerified: false`.
    - Legal issues synced to `case_issues` with statutory cross-walk (BNS/IPC, BNSS/CrPC, BSA/IEA), `isVerified: false`.
  - Advocate verification & manual management APIs:
    - Timeline event verification (`POST /api/v1/cases/:caseId/timeline/:eventId/verify`), update, and delete.
    - Case party verification (`POST /api/v1/cases/:caseId/parties/:partyId/verify`), CRUD.
    - Case issue verification (`POST /api/v1/cases/:caseId/issues/:issueId/verify`), CRUD.
  - Strict tenancy isolation (`verifyCaseAccess`), RBAC (`requireCasePermission('edit_strategy')`), concurrent execution locking, and graceful storage rollback.
  - React 18 Case Intelligence Workspace (`apps/web/src/pages/CaseWorkspace/components/CaseIntelligenceTab.jsx`):
    - Executive briefing & case theory card.
    - Procedural chronology with date-certainty badges, source citations, and advocate verification buttons.
    - Parties & roles matrix with visual "Allegation (Unproven)" badges and verification controls.
    - Framed legal issues & statutory cross-walk showing parallel colonial/new penal codes.
    - Contradictions & evidentiary gaps alert panels with dispute status.
    - Version history selector to switch between archived report revisions.
    - Manual entry modals for adding timeline events, parties, and legal issues.
    - Mandatory Indian legal disclaimer banner.
* **Files Created/Modified:**
  - `apps/server/src/services/ai.service.js` (Modified)
  - `apps/server/src/controllers/caseIntelligence.controller.js` (Created)
  - `apps/server/src/controllers/caseParty.controller.js` (Created)
  - `apps/server/src/controllers/caseIssue.controller.js` (Created)
  - `apps/server/src/controllers/timeline.controller.js` (Modified)
  - `apps/server/src/routes/case.routes.js` (Modified)
  - `apps/server/tests/case-intelligence.test.js` (Created)
  - `apps/web/src/services/case.service.js` (Modified)
  - `apps/web/src/pages/CaseWorkspace/components/CaseIntelligenceTab.jsx` (Created)
  - `apps/web/src/pages/CaseWorkspace/CaseWorkspacePage.jsx` (Modified)
* **API Impact:** 18 REST endpoints supporting case intelligence generation, status polling, report version retrieval, entity synchronization, and advocate verification.
* **Database & Storage Impact:** Case intelligence reports archived in private object storage (`storageService.saveFile`); metadata and summary counters persisted in MongoDB `case_intelligence_reports`; automated deduplicated synchronization to `timeline_events`, `case_parties`, and `case_issues`.
* **Tests:** 12/12 passing integration tests in `apps/server/tests/case-intelligence.test.js` verifying authentication (401), cross-user tenancy guard (403), edit_strategy authorization (403), report generation and storage persistence, version increments, timeline/party/issue verification, presumption of innocence enforcement, and graceful storage failure recovery. All regression tests passing (87/87 Node, 182/182 Python).
* **Completion Criteria:** End-to-end integration between Python AI engine, Node.js API Gateway, MongoDB, object storage, and React frontend workspace fully operational, tested, and passing Vite production build.
* **Status:** **COMPLETED**.

---

## Step 5: Final Security Hardening, Tenancy Audit & Release Polish (Completed)
* **Objective:** Final security hardening, cross-tenant IDOR attack testing, advocate verification safeguards, transaction/storage reliability, and Phase 9 release signoff.
* **Features:**
  - Multi-tenant isolation verified: cross-user case access, cross-user party/issue/timeline access, and unshared case operations strictly blocked with 403 Forbidden.
  - Role-Based Access Control verified: read-only collaborators (`viewer`) blocked from generating intelligence or modifying/verifying parties, issues, and timeline milestones.
  - Cross-case reference injection prevention: party claims referencing documents from other cases, issues referencing foreign parties/documents, and timeline events referencing foreign documents strictly rejected with 400 `CROSS_CASE_REFERENCE_FORBIDDEN`.
  - Object storage key path traversal protection: manipulated keys with `..` or non-standard paths blocked with 400 `INVALID_STORAGE_PATH`.
  - Version retrieval verified via both `GET /reports/:reportId` and `GET /versions/:version`.
  - Advocate verification safeguards: certification records verifier identity and timestamp; presumption of innocence strictly preserved (`isProvenFact: false` invariant maintained even after advocate verification); audit logging distinguishes `CASE_PARTY_VERIFY`, `CASE_PARTY_CORRECTION`, `CASE_PARTY_REJECT`, `CASE_ISSUE_VERIFY`, `CASE_ISSUE_CORRECTION`, `CASE_ISSUE_REJECT`.
  - Concurrency locking guard: parallel generation calls rejected with 409 `ANALYSIS_ALREADY_IN_PROGRESS`.
  - Internal AI service secret guard: unauthorized access to internal FastAPI routes rejected with 403.
  - Resilient synchronization: per-item try-catches and schema enum normalization (`CASE_PARTY_ROLES`, `CASE_PARTY_ENTITY_TYPES`, `CASE_ISSUE_CATEGORIES`, `TIMELINE_EVENT_TYPES`) prevent single-item anomalies from failing entire report generations.
* **Files Created/Modified:**
  - `apps/server/src/controllers/caseIntelligence.controller.js` (Hardened)
  - `apps/server/src/controllers/caseParty.controller.js` (Hardened)
  - `apps/server/src/controllers/caseIssue.controller.js` (Hardened)
  - `apps/server/src/controllers/timeline.controller.js` (Hardened)
  - `apps/server/src/routes/case.routes.js` (Modified)
  - `apps/server/tests/case-security-audit.test.js` (Created - 13/13 passing tests)
  - `docs/phase-9-implementation-roadmap.md` (Updated)
* **Tests:** 13/13 passing tests in `apps/server/tests/case-security-audit.test.js`; 12/12 passing in `apps/server/tests/case-intelligence.test.js`; 25/25 passing in `apps/server/tests/case-models.test.js`; 30/30 passing in `apps/server/tests/cases.test.js`; 32/32 passing in `apps/server/tests/auth.test.js`; 182/182 passing in Python AI service; clean Vite production build.
* **Completion Criteria:** All Case Intelligence endpoints audited, zero IDOR vulnerabilities, strict presumption of innocence enforced, transaction failure resilience verified, all test suites passing.
* **Status:** **COMPLETED**.
