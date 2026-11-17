# NyayaAI — Phase 9 Implementation Roadmap
## Case Intelligence: Step-by-Step Execution Plan

> **STATUS: LOCKED IMPLEMENTATION ROADMAP**  
> **MODULE: Phase 9 — Case Intelligence**  
> **BRANCH: `feature/phase-9-case-intelligence` | BASELINE COMMIT: `a05a3b5`**

---

## Roadmap Overview

Phase 9 integrates all Phase 8 legal document intelligence features into a unified, multi-document **Case Intelligence Workspace**. The implementation is structured into 8 distinct, verification-backed steps:

```mermaid
flowchart LR
    S1["Step 1: Architecture, Schemas & API Design (Current)"] --> S2["Step 2: Database Models & Schemas"]
    S2 --> S3["Step 3: Python AI Case Intelligence Engine"]
    S3 --> S4["Step 4: Node.js Orchestration & Intelligence APIs"]
    S4 --> S5["Step 5: Timeline & Parties Management APIs"]
    S5 --> S6["Step 6: Legal Issues & Contradiction Detection"]
    S6 --> S7["Step 7: Frontend Case Intelligence Workspace"]
    S7 --> S8["Step 8: Hardening, Security & Final Verification"]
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

## Step 4: Node.js Orchestration & Case Intelligence APIs (Next Step)
* **Objective:** Implement the Node.js case intelligence controller, storage persistence, and public REST endpoints.
* **Features:**
  - `POST /api/v1/cases/:caseId/intelligence/generate`
  - `GET /api/v1/cases/:caseId/intelligence`
  - `GET /api/v1/cases/:caseId/intelligence/status`
  - `POST /api/v1/cases/:caseId/intelligence/retry`
  - Object storage persistence of `.case-intelligence.json`.
  - Service-to-service communication with Python using `X-AI-Service-Secret`.
* **Files Likely to Change:**
  - `apps/server/src/controllers/caseIntelligence.controller.js` (New)
  - `apps/server/src/services/caseIntelligence.service.js` (New)
  - `apps/server/src/routes/case.routes.js` (Modified)
  - `apps/server/tests/case-intelligence.test.js` (New)
* **API Impact:** 4 new public endpoints under `/api/v1/cases/:caseId/intelligence`.
* **Tests:** Integration tests verifying authorization, status transitions, storage persistence, and error envelopes.
* **Completion Criteria:** Node.js successfully orchestrates case intelligence generation and returns standardized envelopes.

---

## Step 5: Timeline & Parties Management Endpoints
* **Objective:** Implement enhanced CRUD, filtering, and advocate verification workflows for Case Timeline and Case Parties.
* **Features:**
  - Timeline filtering by `source`, `isVerified`, `eventType`.
  - Event verification endpoint: `POST /api/v1/cases/:caseId/timeline/:eventId/verify`.
  - Case party listing, creation, updating, deletion, and verification.
  - Linking timeline events and parties to Phase 8 source documents.
* **Files Likely to Change:**
  - `apps/server/src/controllers/caseParty.controller.js` (New)
  - `apps/server/src/controllers/timeline.controller.js` (Modified)
  - `apps/server/src/routes/case.routes.js` (Modified)
  - `apps/server/tests/case-parties.test.js` (New)
  - `apps/server/tests/case-timeline-extended.test.js` (New)
* **API Impact:** 6 new/extended endpoints for parties and timeline verification.
* **Tests:** Integration tests for party CRUD, verification workflows, and IDOR prevention.
* **Completion Criteria:** Users can manage manual and AI-extracted parties and chronology events with full audit logging.

---

## Step 6: Legal Issues, Statutory Mapping & Contradiction Detection
* **Objective:** Implement endpoints for tracking legal issues, BSA/BNS statutory mapping, and contradiction alerts.
* **Features:**
  - Case issue listing, creation, updating, and verification endpoints.
  - Linking case issues to `EvidenceItem` exhibits and `Document` records.
  - Contradiction resolution and dismissal workflow.
  - Unified evidence mapping endpoint: `GET /api/v1/cases/:caseId/evidence-map`.
* **Files Likely to Change:**
  - `apps/server/src/controllers/caseIssue.controller.js` (New)
  - `apps/server/src/routes/case.routes.js` (Modified)
  - `apps/server/tests/case-issues.test.js` (New)
* **API Impact:** 5 new endpoints for issues and evidence mapping.
* **Tests:** Unit and integration tests covering issue categorization, status transitions, and cross-entity mapping.
* **Completion Criteria:** Advocates can track framed issues, attach evidence exhibits, and review contradiction alerts.

---

## Step 7: Frontend Case Intelligence Workspace
* **Objective:** Build responsive React 18 components within `CaseWorkspace` to visualize the complete case intelligence dossier.
* **Features:**
  - Case Intelligence Overview tab (Executive briefing, strengths, vulnerabilities, theory).
  - Enhanced Procedural & Evidentiary Timeline with filter pills and verification badges.
  - Case Parties Matrix with role indicators and contact cards.
  - Legal Issues & Statutory Mapping viewer with BSA/BNS badges.
  - Contradictions & Missing Information alert banners.
  - Interactive Evidence & Document Map.
* **Files Likely to Change:**
  - `apps/web/src/pages/CaseWorkspace/CaseWorkspacePage.jsx` (Modified)
  - `apps/web/src/pages/CaseWorkspace/components/CaseIntelligenceTab.jsx` (New)
  - `apps/web/src/pages/CaseWorkspace/components/CasePartiesTab.jsx` (New)
  - `apps/web/src/pages/CaseWorkspace/components/CaseIssuesTab.jsx` (New)
  - `apps/web/src/pages/CaseWorkspace/components/CaseContradictionsBanner.jsx` (New)
  - `apps/web/src/services/case.service.js` (Modified)
* **Frontend Impact:** Replaces placeholder mock tabs with live MongoDB/API connected components.
* **Tests:** Frontend build verification (`npm run build`) and component render tests.
* **Completion Criteria:** Complete case workspace UI functional with zero console errors.

---

## Step 8: Security Hardening, End-to-End Testing & Phase 9 Final Polish
* **Objective:** Final hardening, tenancy audit, prompt injection defense testing, comprehensive end-to-end testing, and documentation lock.
* **Features:**
  - Cross-tenant IDOR attack testing across all new case endpoints.
  - Large document budget stress testing.
  - Full suite execution (Python unittest + Node.js Jest + Vite build).
  - Final consolidated implementation report and documentation update.
* **Files Likely to Change:**
  - `apps/server/tests/case-security-audit.test.js` (New)
  - `docs/phase-9-implementation-report.md` (New)
* **Completion Criteria:** 100% test pass across all backend suites, clean Vite build, single final commit.
