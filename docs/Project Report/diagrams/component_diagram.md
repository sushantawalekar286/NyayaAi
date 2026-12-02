# Software Component Diagram — Nyaya AI Monorepo

This component diagram maps concrete source directories and service modules across all three workspaces (`apps/web`, `apps/server`, and `apps/ai-service`).

```mermaid
flowchart LR
    subgraph WebApp["apps/web - Frontend Components"]
        WRoutes["AppRoutes.jsx & FeatureProtectedRoute.jsx"]
        WAuth["AuthContext.jsx & authService.js"]
        WChat["ChatPage.jsx & ChatSourcePanel.jsx"]
        WResearch["ResearchPage.jsx & SituationResearchTab.jsx"]
        WDocs["DocumentsPage.jsx & Doc Analysis Views"]
        WCase["CaseWorkspacePage.jsx & IntelligenceTab.jsx"]
        WVoice["VoiceAssistantPage.jsx & audioUtils.js"]
        WAdmin["AdminPage.jsx & KnowledgeBasePanel.jsx"]
        WPreview["CitizenHelp, VirtualCourtroom, LegalDrafting, Academy"]
    end

    subgraph NodeServer["apps/server - Gateway Components"]
        NApp["app.js & server.js"]
        NMW["auth, role, caseAccess, upload, rateLimit Middleware"]
        NRoutes["12 Express Route Modules"]
        NServices["ai.service, situationResearch, legalKnowledgeSync, storage.service"]
        NWS["voice.ws.gateway.js"]
        NModels["25 Mongoose Models"]
    end

    subgraph PythonAI["apps/ai-service - Intelligence Components"]
        PMain["main.py + legal_corpus.py + internal_auth.py"]
        PRoutes["15 FastAPI Route Modules"]
        PRAG["rag_service, retrieval_service, judgment_retrieval_service"]
        PNvidia["nvidia_generation_service, nvidia_embedding_service, nvidia_rerank_service"]
        PDoc["document_extractor, fir, legal_notice, contract, comparator, case_orchestrator"]
        PIngest["sc_kb_discovery, sc_kb_ingestion, indic_qa_ingestion"]
        PVoice["session_manager, local_stt, local_pcm_tts, vad_service, gemini_live_bridge"]
        PQdrant["qdrant_service.py"]
    end

    WRoutes --> WAuth
    WChat & WResearch & WDocs & WCase & WAdmin --> NApp
    WVoice --> NWS

    NApp --> NMW --> NRoutes
    NRoutes --> NServices --> NModels
    NRoutes --> NWS
    NServices -->|"HTTP JSON"| PMain
    NWS -->|"WebSocket"| PMain

    PMain --> PRoutes
    PRoutes --> PRAG & PDoc & PIngest & PVoice
    PRAG & PDoc & PIngest --> PQdrant
    PRAG & PDoc & PIngest --> PNvidia
```

## Directory Alignment
- **12 Express Routers**: `health`, `auth`, `users`, `admin`, `adminLegal`, `cases`, `documents`, `legal`, `chat`, `judgments`, `research`, `voice`.
- **25 Mongoose Models**: Exact schema parity with the `nyaya_ai` MongoDB collections.
- **15 FastAPI Routers**: Serving RAG, situation research, judgment discovery, document forensic pipelines, voice WebSockets, and dual-corpus batch ingestion.
