# Deployment Diagram — Nyaya AI Runtime Topology

This diagram illustrates the current local development runtime layout alongside the production target deployment topology defined in the locked architecture (`AGENTS.md`).

```mermaid
flowchart TD
    subgraph UserDevice["Client Device - Browser"]
        BrowserSPA["Browser Running React 18 SPA"]
    end

    subgraph DevHost["Application Host Node - Windows / Linux"]
        WebVite["Vite Dev Server or Static CDN - Port 5173"]
        NodeProcess["Node.js 20 Express + WS Gateway - Port 5000"]
        FastAPIProcess["Python 3.10+ Uvicorn FastAPI Worker - Port 8000"]
        LocalStorage[("Private Local Storage - apps/server/storage/private")]
        CorpusDisk[("Local Legal Archives - archive.zip & IndicLegalQA")]
        WinTTS["Windows System.Speech 24 kHz Worker & faster-whisper"]
    end

    subgraph DataNodes["Database & Vector Infrastructure"]
        MongoNode[("MongoDB 7+ Server - 127.0.0.1:27017 / nyaya_ai")]
        QdrantNode[("Qdrant Vector Engine - 127.0.0.1:6333")]
        S3Cloud[("Target Prod S3 / MinIO / Cloudflare R2 Bucket")]
    end

    subgraph CloudAI["External Cloud Model APIs"]
        NVIDIACloud["NVIDIA NIM Endpoint - integrate.api.nvidia.com"]
        GeminiCloud["Google Gemini Live Endpoint - Optional"]
    end

    BrowserSPA -->|"HTTP / Static Assets"| WebVite
    BrowserSPA -->|"REST + WebSocket :5000"| NodeProcess
    NodeProcess -->|"Mongoose TCP :27017"| MongoNode
    NodeProcess -->|"Active Dev File I/O"| LocalStorage
    NodeProcess -.->|"Production S3 Config Target"| S3Cloud
    NodeProcess -->|"Localhost Internal HTTP + WS :8000"| FastAPIProcess

    FastAPIProcess -->|"HTTP/gRPC :6333"| QdrantNode
    FastAPIProcess -->|"Batch KB Ingestion"| CorpusDisk
    FastAPIProcess -->|"Local Voice Processing"| WinTTS
    FastAPIProcess -->|"HTTPS + Bearer API Key"| NVIDIACloud
    FastAPIProcess -.->|"Optional Cloud Native Audio"| GeminiCloud
```

## Deployment & Isolation Notes
- **Internal Service Binding**: FastAPI (`Port 8000`), Qdrant (`Port 6333`), and MongoDB (`Port 27017`) run behind the Node.js gateway (`Port 5000`) and do not expose public unauthenticated routes.
- **Storage Transition**: Local development uses `STORAGE_PROVIDER=local` (`storage/private`) with identical storage-key contracts designed for S3/MinIO/R2 production deployment.
