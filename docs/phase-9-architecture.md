# NyayaAI — Phase 9 Architecture Specification
## Case Intelligence: Unified Legal Case Workspace & Reasoning Engine

> **STATUS: ARCHITECTURAL SPECIFICATION & DESIGN (LOCKED)**  
> **BASELINE COMMIT: `a05a3b5` | BRANCH: `feature/phase-9-case-intelligence`**  
> **TECHNOLOGY STACK: React 18, Node.js/Express, MongoDB/Mongoose, Python/FastAPI, Qdrant**

---

## 1. Executive Summary & Module Vision

**NyayaAI Case Intelligence** is a multi-dimensional case analysis and litigation management system designed for Indian legal workflows. While Phase 8 established deep single-document and multi-document intelligence (FIRs, legal notices, contracts, RAG, comparisons), **Phase 9 synthesizes an entire legal case matter** across:
1. User-provided matter details, pleadings, and client communications.
2. Multiple uploaded and analyzed documents (FIRs, police complaints, notices, replies, contracts, affidavits, and court orders).
3. Evidentiary records and exhibits cataloged under the **Bharatiya Sakshya Adhiniyam, 2023 (BSA)**.
4. Procedural milestones, orders, and hearing dates.
5. AI-synthesized legal issues, statutory provisions (BNS/IPC, BNSS/CrPC), chronologies, and contradictions.

Case Intelligence operates as an **analytical assistant**, strictly distinguishing **user-asserted facts**, **document-extracted statements**, **unproven allegations**, **AI-derived observations**, and **adjudicated judicial findings**. It never generates unsubstantiated legal advice, never assumes guilt from an FIR, and preserves strict legal provenance across all findings.

---

## 2. System Topology & Service Boundaries

```mermaid
flowchart TD
    subgraph Client["Frontend Client (React 18 + Vite)"]
        UI["Case Workspace UI<br/>(Overview, Timeline, Parties, Issues, Exhibits, AI Intelligence)"]
    end

    subgraph Gateway["Node.js / Express API Gateway (:5000)"]
        AUTH["Auth & RBAC Middleware<br/>(JWT, Role Checks)"]
        GUARD["verifyCaseAccess & requireCasePermission"]
        CASE_CTRL["Case & Intelligence Controllers"]
        STORAGE["Private Object Storage Abstraction<br/>(S3 / MinIO / Local Disk)"]
        DB[(MongoDB 7+ 'nyaya_ai'<br/>cases, case_members, case_parties,<br/>timeline_events, case_issues,<br/>documents, evidence_items)]
    end

    subgraph InternalAI["Internal AI Microservice (FastAPI :8000)"]
        SEC["X-AI-Service-Secret Guard"]
        ORCH["Case Intelligence Orchestrator"]
        CHRONO["Chronology Synthesizer & Conflict Detector"]
        PARTIES["Party Disambiguation Engine"]
        ISSUES["Legal Issue & Statutory Mapper (BNS/IPC)"]
        CONTRA["Contradiction & Missing Info Detector"]
        GEMINI["Google Gemini 1.5 Pro / Flash"]
        FALLBACK["Deterministic Rule-Based Synthesizers"]
        QDRANT[(Qdrant Vector DB :6333<br/>'case_document_chunks')]
    end

    UI -->|HTTPS /api/v1/cases/:caseId/...| AUTH
    AUTH --> GUARD
    GUARD --> CASE_CTRL
    CASE_CTRL --> DB
    CASE_CTRL --> STORAGE
    CASE_CTRL -->|Server-to-Server HTTP + X-AI-Service-Secret| SEC
    SEC --> ORCH
    ORCH --> CHRONO & PARTIES & ISSUES & CONTRA
    CHRONO & PARTIES & ISSUES & CONTRA --> GEMINI
    CHRONO & PARTIES & ISSUES & CONTRA -.->|Fallback on timeout/error| FALLBACK
    ORCH -->|Tenant-filtered vector search| QDRANT
    STORAGE -.->|Passes extracted document JSONs| ORCH
```

### 2.1 Architectural Invariants (Per AGENTS.md)
1. **Public Gateway Isolation:** The browser connects exclusively to Node.js `/api/v1/`. The Python AI microservice has zero public ingress and accepts only authenticated server-to-server requests stamped with `X-AI-Service-Secret`.
2. **Normalized Storage & Zero Binary Blobs:** Document binaries and large AI synthesis artifacts (`.case-intelligence.json`) reside strictly in Private Object Storage. MongoDB stores normalized metadata, relationships, and queries.
3. **Tenant & Case Isolation:** Document and case access is server-enforced (`ownerId` check + `CaseMember` role validation). Python AI routines never receive tenant-unfiltered queries; Node.js passes server-verified IDs.
4. **Presumption of Innocence & Truthfulness:** All allegations in FIRs or pleadings are flagged `isProvenFact: false`. AI-identified issues are classified as observations, not judicial determinations.

---

## 3. Integration with Phase 8 Document Intelligence

Phase 9 acts as the unifying capstone over the Phase 8 Legal Document Intelligence infrastructure:

```mermaid
graph LR
    subgraph Phase8["Phase 8 Document Intelligence"]
        DOCS["Uploaded Documents<br/>(.extraction.json)"]
        SUMM["Doc Summaries<br/>(.summary.json)"]
        FIR["FIR Analysis<br/>(.fir-analysis.json)"]
        NOTICE["Legal Notice Analysis<br/>(.legal-notice-analysis.json)"]
        CONTRACT["Contract Analysis<br/>(.contract-analysis.json)"]
        RAG["Document RAG<br/>('case_document_chunks')"]
    end

    subgraph Phase9["Phase 9 Case Intelligence"]
        CASE_DOSSIER["Case Matter Dossier"]
        CASE_INTEL["Unified Case Intelligence<br/>(.case-intelligence.json)"]
        TIMELINE["Master Procedural & Evidentiary Chronology"]
        PARTIES_MAP["Party Role & Relationship Graph"]
        LEGAL_ISSUES["Substantive & Evidentiary Issues (BNS/BSA)"]
        GAPS_ALERTS["Contradiction & Missing Info Alerts"]
    end

    DOCS & SUMM & FIR & NOTICE & CONTRACT --> CASE_INTEL
    FIR & NOTICE & CONTRACT --> TIMELINE
    FIR & NOTICE & CONTRACT --> PARTIES_MAP
    FIR & NOTICE & CONTRACT --> LEGAL_ISSUES
    RAG --> CASE_INTEL
    CASE_DOSSIER --> CASE_INTEL
```

1. **Extraction Reuse:** When synthesizing case intelligence, Node.js gathers the already-extracted Phase 8 artifacts for all documents linked to the case (`caseId: caseDoc._id`), preventing redundant OCR or LLM re-extraction.
2. **Cross-Document Entity Linking:** Extracted parties from FIRs (Accused, Informant), Notices (Sender, Recipient), and Contracts (Parties A/B) are aggregated into unified `CaseParty` records with traceability to source documents.
3. **Chronological Alignment:** Dates extracted from FIRs (incident date, GD entry), Notices (dispatch, receipt, demand deadline), and procedural orders are unified into the case chronology.

---

## 4. Role-Based Access Control (RBAC) & Matter Collaboration

Case access adheres to the established dual-layer security model:
1. **User Global Role:**
   - `Citizen`: Can create and manage personal litigation files, view simplified AI case summaries, and upload documents.
   - `Law Student`: Can access authorized research matters, study case chronologies, and review statutory mappings.
   - `Lawyer`: Full case workspace features, BSA evidentiary indexing, strategic issue formulation, and collaboration.
   - `Admin`: System health, audit oversight, and tenant compliance.
2. **Case Collaboration Matrix (`CaseMember`):**
   - `owner`: Direct creator of the case. Full administrative, update, invite, and archival rights.
   - `lead_counsel`: Senior attorney; can manage documents, edit strategy, manage evidence, and invite associates.
   - `associate`: Can view/manage documents, record timeline events, edit evidence, and generate intelligence.
   - `paralegal`: Can upload documents, catalog evidence exhibits, and view timeline.
   - `viewer`: Read-only access to case documents, timeline, and intelligence reports.

---

## 5. Provenance, Evidentiary Rigor & Legal Safety

The architecture enforces strict evidentiary classification across all case data:

| Classification Layer | Source of Truth | Mutability | Evidentiary Weight | Presentation in UI |
|---|---|---|---|---|
| **User-Entered Matter Facts** | Client or Advocate direct input | User-editable | Subject to proof / party pleadings | Labeled: *"Party-Asserted Fact"* |
| **Extracted Document Excerpts** | Phase 8 OCR/Text parsing | Immutable excerpt | Verifiable document content | Labeled: *"Document Record (p. X)"* with source citation |
| **Pleading / FIR Allegations** | Extracted from police/opposing papers | Immutable record | Unproven allegation (`isProvenFact: false`) | Labeled: *"Unproven Allegation"* with disclaimer |
| **AI-Synthesized Issues & Chronology** | Python Gemini / Fallback engine | User can verify/dismiss | Machine observation | Labeled: *"AI Suggestion (Verification Required)"* |
| **Judicial Orders & Decrees** | Certified court orders / judgments | Immutable record | Judicial binding finding | Labeled: *"Adjudicated Court Order"* |

---

## 6. Audit & Compliance Governance
- All case intelligence generation events, manual timeline modifications, party additions, and issue edits are permanently recorded in MongoDB `audit_logs` via `recordAuditLog()`.
- Audit logs capture `userId`, `caseId`, `action` (`CASE_INTELLIGENCE_GENERATE`, `TIMELINE_EVENT_CREATE`, `CASE_ISSUE_UPDATE`, etc.), IP address, and changed fields.
- Soft-deletion is strictly enforced on `cases` (`isArchived: true`) to preserve historical legal records and client confidentiality.
