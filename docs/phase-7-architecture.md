# NyayaAI – Phase 7 Architecture: Case Law Research & Precedent Analysis

> **STATUS: DRAFT SPECIFICATION & PLANNING BASELINE**  
> **Phase**: Phase 7 — Case Law Research & Precedent Analysis  
> **Date**: November 15, 2026  
> **Service Architecture**: React 18 + Node.js/Express + Python FastAPI + MongoDB + Qdrant + Google Gemini

---

## 1. Executive Overview

Phase 7 extends NyayaAI's legal intelligence capabilities from statutory provisions into **Indian case law, judicial precedents, and judgment analytics**. It enables citizens, law students, and advocates to:
1. Search across Supreme Court and High Court judgments using structured filters and semantic queries.
2. Analyze judgments with granular separation of facts, party arguments, court observations (*obiter dicta*), and binding legal principles (*ratio decidendi*).
3. Discover relevant precedents for specific legal issues, with explicit classification of judicial authority (Binding, Persuasive, Distinguishable, Overruled).
4. Perform side-by-side comparative analysis of two judicial authorities.
5. Connect statutory provisions (e.g., BNS Section 103, BNSS Section 187) directly to landmark case precedents while preserving the historical distinction between colonial precedents (IPC/CrPC) and modern statutory codes.

---

## 2. System Topology & Dual-Mode Retrieval Flow

```mermaid
sequenceDiagram
    autonumber
    actor User as Advocate / Student
    participant Web as React Web Client (:5173)
    participant Gateway as Node.js Gateway (:5000)
    participant Mongo as MongoDB (nyaya_ai)
    participant AI as Python FastAPI Engine (:8000)
    participant Qdrant as Qdrant Vector Engine (:6333)

    User->>Web: Searches: "Anticipatory bail personal liberty Section 482 BNSS"
    Web->>Gateway: GET /api/v1/judgments/search?q=... (Bearer JWT)
    Gateway->>Gateway: Authenticate JWT & Extract Tenant Context
    
    alt Exact Lexical & Metadata Search (Mode 1)
        Gateway->>Mongo: Query judgments collection (text index + filters)
        Mongo-->>Gateway: Matched Judgment Documents
    else Semantic / Precedent Vector Search (Mode 2)
        Gateway->>AI: POST /api/v1/internal/judgments/search (X-AI-Service-Secret)
        AI->>Qdrant: Dense Search (legal_judgment_chunks, 768d gemini-embedding-2)
        Qdrant-->>AI: Top Relevant Judgment Chunks
        AI-->>Gateway: Ranked Results with Source Passages
    end

    Gateway-->>Web: Standard Response Envelope (results, metadata, source provenance)
    Web-->>User: Render Interactive Precedent Cards & Source Viewer
```

---

## 3. Mandatory Legal Accuracy Safeguards

To prevent mischaracterization of judicial rulings:

1. **Ratio Decidendi vs Obiter Dicta**:
   - The platform strictly distinguishes between the binding legal principle (*ratio decidendi*) that forms the basis of the decision, and passing judicial remarks (*obiter dicta*).
   - Obiter dicta must never be labeled as binding law.
2. **Precedent Classification & Court Hierarchy**:
   - **Binding Precedent**: Decisions of the Supreme Court of India bind all courts in India (Article 141 of the Constitution). Decisions of a High Court bind subordinate courts within its territorial jurisdiction.
   - **Persuasive Precedent**: Decisions of other High Courts, coordinate benches of equal strength, or dissenting opinions.
   - **Distinguishable**: Judgments addressing different factual matrices or distinguishable statutory contexts.
   - **Overruled / Reversed**: Judgments that have been explicitly overturned by a larger bench or subsequent constitutional amendment. Must only be marked when verified in official metadata.
3. **Statute-to-Case Temporal Validity**:
   - Colonial codes (IPC 1860, CrPC 1973, IEA 1872) are distinguished from modern enactments (BNS 2023, BNSS 2023, BSA 2023).
   - Historical precedents interpreting IPC provisions cannot be represented as direct judicial interpretations of BNS without explicit statutory cross-mapping analysis.
4. **Zero Hallucination Tolerance**:
   - The system never invents judges, citations, case numbers, or paragraph references.
   - If an item is missing from the official record, it is marked as `null` or `"Not available in source record"`.

---

## 4. Service Boundaries & Responsibilities

| Tier | Service | Phase 7 Responsibility |
|---|---|---|
| **Presentation Tier** | React 18 (`apps/web`) | Case Search interface, filters drawer, judgment details modal, precedent finder, side-by-side comparison view, and source passage inspector. |
| **Gateway Tier** | Node.js Express (`apps/server`) | Public REST endpoints `/api/v1/judgments/*`, user authentication, RBAC, MongoDB `judgments` queries, pagination, and AI service proxying. |
| **Internal AI Tier** | Python FastAPI (`apps/ai-service`) | Ingestion pipeline for judgment PDFs, paragraph chunking, Qdrant search on `legal_judgment_chunks`, structured judgment analysis, and precedent synthesis. |
| **Vector Store** | Qdrant (`localhost:6333`) | Collection `legal_judgment_chunks` (768d, Cosine, `gemini-embedding-2`). Strict tenant isolation prevents public judgment search from leaking private case filings. |
| **Primary Persistence** | MongoDB (`localhost:27017`) | Collection `judgments` (Collection #17 in frozen 25 inventory) storing canonical metadata, ratio, and structured analysis. |
