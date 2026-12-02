# System Architecture Diagram — Nyaya AI

This diagram depicts the locked multi-tier microservice architecture defined in `AGENTS.md` and implemented across `apps/web`, `apps/server`, and `apps/ai-service`.

```mermaid
flowchart TB
    subgraph ClientLayer["Client Presentation Tier - Vite / React 18 (Port 5173)"]
        UI["Pages, Role Guards & Components"]
        AxiosClient["Axios REST Client + Refresh Interceptor"]
        AudioWorklet["Web Audio PCM Worklet - 16 kHz Capture / 24 kHz Play"]
    end

    subgraph GatewayLayer["Public API Gateway Tier - Node.js 20 / Express 4 (Port 5000)"]
        SecurityMW["Helmet, CORS Validator, Rate Limiters"]
        AuthRBAC["JWT Auth Middleware + Permission Matrix + Case Tenancy"]
        RestControllers["REST Controllers - /api/v1/*"]
        WSProxy["Voice WebSocket Gateway - /api/v1/voice/ws/:sessionId"]
        StorageAdapter["Private Storage Service - Path Traversal Safe"]
    end

    subgraph PersistenceLayer["Primary Persistence & File Storage"]
        Mongo[("MongoDB nyaya_ai - 25 Collections")]
        PrivateFS[("Private Object Storage - Local Dev / S3 Config")]
    end

    subgraph IntelligenceLayer["Internal AI Microservice - Python / FastAPI (Port 8000)"]
        InternalAuth["Secret Guard - X-AI-Service-Secret + X-Legal-Corpus"]
        RAGAndVerify["RAG Service, Retrieval Service & CitationVerifier"]
        Analyzers["Document, FIR, Notice, Contract, Comparison & Case Intelligence"]
        DocOCR["PDF Extractor & OCR Engine - PyPDF, PyPDFium2, RapidOCR, Tesseract"]
        VoiceEngine["Voice Manager - local_pcm_rag & gemini_live"]
    end

    subgraph VectorAndModels["Vector Engine & External Model APIs"]
        Qdrant[("Qdrant Vector Search - 2048d Cosine")]
        NVIDIA["NVIDIA NIM - Nemotron Bolt, Embed 1B, Rerank 8B, Parse"]
        Gemini["Google Gemini Live API - Optional Cloud Audio"]
    end

    UI --> AxiosClient
    UI --> AudioWorklet
    AxiosClient -->|"HTTPS REST + Bearer JWT"| SecurityMW
    AudioWorklet <-->|"WSS / WS Duplex PCM"| WSProxy

    SecurityMW --> AuthRBAC --> RestControllers
    RestControllers --> Mongo
    RestControllers --> StorageAdapter --> PrivateFS
    RestControllers -->|"Internal HTTP + X-AI-Service-Secret"| InternalAuth
    WSProxy <-->|"Internal WS + HMAC Session Token"| InternalAuth
    WSProxy --> Mongo

    InternalAuth --> RAGAndVerify
    InternalAuth --> Analyzers
    InternalAuth --> VoiceEngine
    Analyzers --> DocOCR

    RAGAndVerify <--> Qdrant
    Analyzers <--> Qdrant
    VoiceEngine <--> Qdrant

    RAGAndVerify --> NVIDIA
    Analyzers --> NVIDIA
    DocOCR --> NVIDIA
    VoiceEngine -.-> NVIDIA
    VoiceEngine -.-> Gemini
```

## Key Architectural Boundaries
- **Public Ingress**: Only Express (`Port 5000`) accepts public API requests; FastAPI (`Port 8000`) enforces `X-AI-Service-Secret` on internal endpoints.
- **Data Isolation**: MongoDB stores normalized relational documents without PDF binary blobs; Qdrant maintains separated academic, commercial (`0` vectors), and `owner_user_id`-scoped private collections.
