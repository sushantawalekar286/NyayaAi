# Context Diagram (DFD Level 0) — Nyaya AI

The Level 0 Context Diagram treats **Nyaya AI** as a single unified software boundary exchanging requests, legal intelligence responses, telemetry, and external AI/storage transactions with human actors and external infrastructure services.

```mermaid
flowchart LR
    Citizen["Citizen User"]
    Student["Law Student User"]
    Lawyer["Lawyer / Advocate"]
    Admin["System Administrator"]
    NyayaSystem(("Nyaya AI Legal Intelligence Platform"))
    NVIDIA["NVIDIA NIM Cloud APIs"]
    Gemini["Google Gemini Live API - Optional"]
    LocalCorpora["Local Legal Datasets - Statutes / archive.zip / IndicLegalQA"]

    Citizen -->|"Legal Questions, Situation Descriptions, Voice Audio"| NyayaSystem
    NyayaSystem -->|"Citation-Verified Answers, Streaming Audio, Help Guides"| Citizen

    Student -->|"Research Queries, Case Files, Moot Inputs"| NyayaSystem
    NyayaSystem -->|"BNS/IPC Analysis, Precedents, Academy UI"| Student

    Lawyer -->|"FIRs, Notices, Contracts, Multi-Doc Comparisons, Case Dockets"| NyayaSystem
    NyayaSystem -->|"Structured Risk Reports, Briefs, Case Collaboration"| Lawyer

    Admin -->|"User Controls, KB Batch Triggers, Licence Actions"| NyayaSystem
    NyayaSystem -->|"System Health, Audit Logs, KB Ingestion Telemetry"| Admin

    NyayaSystem -->|"Prompts, Query Vectors, Document Text"| NVIDIA
    NVIDIA -->|"Nemotron Reasoning, 2048d Embeddings, Reranking, Parse"| NyayaSystem

    NyayaSystem -.->|"Realtime Native Audio Stream"| Gemini
    Gemini -.->|"Spoken Audio & Transcripts"| NyayaSystem

    LocalCorpora -->|"Verified Statutes, 48,294 SC PDFs, 10,841 QA Pairs"| NyayaSystem
```

## External Entities & Boundary Rules
- **Human Entities**: All four roles interact exclusively through the React 18 SPA connected to the Node.js Express `/api/v1/` API Gateway.
- **External Intelligence Providers**: NVIDIA NIM (`nemotron-3.5-bolt-e4b`, `nemotron-3.5-embed-1b`, `nemotron-3.5-rerank-8b`, `nemotron-3.5-parse`) and optional Gemini Live execute server-side only behind `apps/ai-service`.
- **Legal Data Sources**: Curated local datasets remain on server disk; raw dataset archives are never redistributed directly to end users.
