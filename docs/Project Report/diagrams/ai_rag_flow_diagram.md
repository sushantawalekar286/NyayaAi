# AI RAG Pipeline Flow Diagram — Nyaya AI

This flowchart traces both **Ask Legal AI RAG Chat** and **Situation-Based Case Research** from query submission through corpus-isolated Qdrant retrieval, NVIDIA Nemotron generation, schema validation, and `CitationVerifier`.

```mermaid
flowchart TD
    Start["User Query or Legal Situation Input"] --> Gateway["Node.js Gateway Resolves X-Legal-Corpus"]
    Gateway -->|"ACADEMIC_NON_COMMERCIAL"| Middleware["FastAPI Corpus Middleware Binds ContextVar"]
    Gateway -->|"COMMERCIAL_ELIGIBLE"| Middleware

    Middleware --> Embed["Generate 2048d Query Embedding - nemotron-3.5-embed-1b"]
    Embed --> BranchCorpus{"Active Deployment Corpus?"}

    BranchCorpus -->|"ACADEMIC_NON_COMMERCIAL"| AcademicSearch["Search academic_legal_statute, judgment, qa"]
    BranchCorpus -->|"COMMERCIAL_ELIGIBLE"| CommercialSearch["Search commercial_legal_* with Fail-Closed Filter"]

    CommercialSearch --> EmptyCheck{"Commercial Chunks Found?"}
    EmptyCheck -->|"No - 0 Vectors"| AbortCommercial["Return INSUFFICIENT_COMMERCIAL_EVIDENCE"]
    EmptyCheck -->|"Yes"| MergeContext

    AcademicSearch --> CaseCheck{"Case ID Supplied?"}
    CaseCheck -->|"Yes"| CaseFilter["Search case_document_chunks by owner_user_id + case_id"]
    CaseCheck -->|"No"| RerankStep
    CaseFilter --> RerankStep

    RerankStep["Rerank Context Windows - nemotron-3.5-rerank-8b"] --> MergeContext["Construct Sandboxed Grounded Prompt"]
    MergeContext --> PipelineType{"Request Type?"}

    PipelineType -->|"RAG Legal Chat"| GenAnswer["Generate Legal Analysis - nemotron-3.5-bolt-e4b"]
    GenAnswer --> CiteVerify["CitationVerifier Checks Acts, Sections & Regimes"]
    CiteVerify --> FinalChat["Persist & Return Grounded Response + Sources"]

    PipelineType -->|"Situation Research"| Stage1["Stage 1: FactExtractionOutput JSON"]
    Stage1 --> Stage2["Stage 2: ProsecutionAnalysisOutput JSON"]
    Stage2 --> Stage3["Stage 3: DefenceAnalysisOutput JSON"]
    Stage3 --> SchemaCheck{"Pydantic v2 Validation Passes?"}
    SchemaCheck -->|"No"| RepairOnce["Single Deterministic Key & Schema Repair Pass"]
    RepairOnce --> SafeFallback{"Valid After Repair?"}
    SafeFallback -->|"No"| FallbackJSON["Structured Fallback Analysis - Preserve Valid Findings"]
    SafeFallback -->|"Yes"| FinalResearch["Return Verified Structured Research Output"]
    SchemaCheck -->|"Yes"| FinalResearch
```

## Safeguard Guarantees
- **No Silent Corpus Fallback**: When `COMMERCIAL_ELIGIBLE` has zero approved chunks (`commercial_legal_* = 0`), retrieval terminates safely without touching `academic_legal_*` or legacy collections.
- **Temporal Code Rigor**: Prompt rules and `CitationVerifier` prevent silent conflation of colonial codes (`IPC`, `CrPC`, `IEA`) with replacement codes (`BNS`, `BNSS`, `BSA`).
