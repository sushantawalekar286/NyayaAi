# Data Flow Diagram (DFD Level 2) — AI RAG & Situation Research Pipeline

This Level 2 DFD zooms into Processes **2.0** (Legal Chat RAG) and **3.0** (Situation-Based Case Research) inside `apps/ai-service`, tracing query transformation, corpus isolation, schema validation, and citation verification.

```mermaid
flowchart TD
    GatewayReq["Node.js Gateway Request with X-AI-Service-Secret and X-Legal-Corpus"]

    P21(("2.1 Bind Corpus ContextVar"))
    P22(("2.2 Generate 2048d Query Vector - Nemotron Embed 1B"))
    P23(("2.3 Corpus-Isolated Qdrant Vector Search"))
    P24(("2.4 Rerank & Temporal Regime Check - Nemotron Rerank"))
    P25(("2.5 Structured Synthesis or RAG Generation - Nemotron 3.5 Bolt"))
    P26(("2.6 JSON Schema Validation & Single Repair Pass"))
    P27(("2.7 CitationVerifier Grounding & Provenance Gate"))

    QAcademic[("Qdrant academic_legal_statute / judgment / qa")]
    QCommercial[("Qdrant commercial_legal_* - Currently 0 Vectors")]
    QCaseDocs[("Qdrant case_document_chunks - owner_user_id + case_id")]
    MongoResp[("MongoDB Messages / Reports")]

    GatewayReq --> P21
    P21 -->|"ACADEMIC_NON_COMMERCIAL"| P23
    P21 -->|"COMMERCIAL_ELIGIBLE Fail-Closed Filter"| P23
    GatewayReq --> P22
    P22 --> P23

    P23 <--> QAcademic
    P23 <--> QCommercial
    P23 <--> QCaseDocs

    P23 -->|"Top-K Candidate Chunks + Metadata"| P24
    P24 -->|"Ranked Context Windows + IPC/BNS Flags"| P25
    P25 -->|"Situation Research JSON / Narrative Answer"| P26
    P26 -->|"Valid Output or Deterministic Fallback"| P27
    P27 -->|"Verified Citations, Unsupported Flags & Payload"| MongoResp
```

## Safety Controls Visible at Level 2
- **Corpus Binding (`2.1`)**: FastAPI middleware extracts `X-Legal-Corpus` injected by Node.js, rejecting unauthorized values with HTTP `400`.
- **Single-Pass Schema Repair (`2.6`)**: Implemented for `FactExtractionOutput`, `ProsecutionAnalysisOutput`, and `DefenceAnalysisOutput` in `situation_research_service.py` to recover malformed JSON keys cleanly without relaxing Pydantic requirements.
- **Citation Verification (`2.7`)**: `CitationVerifier` cross-checks cited Acts, sections, and judgments against retrieved chunks and flags missing BSA-to-IEA verification or insufficient commercial context.
