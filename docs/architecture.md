# NyayaAI Architecture Specification – Phase 1 Foundation

NyayaAI is an AI-powered Indian Legal Intelligence Platform architected as a modular, three-tier microservice system designed for high availability, security, and extensibility.

---

## 1. System Topology Overview

The Phase 1 foundation establishes three decoupled runtime services with strict boundary isolation:

```mermaid
flowchart TD
    subgraph ClientLayer["Presentation Tier (Browser Client)"]
        ReactApp["React 18 + Vite (SPA)<br/>Port: 5173<br/>Tailwind CSS & React Router"]
    end

    subgraph GatewayLayer["API Gateway & Business Logic Tier"]
        NodeServer["Node.js + Express API Gateway<br/>Port: 5000<br/>Rate Limiting, Helmet, Morgan, CORS"]
        MongooseODM["Mongoose ODM Engine<br/>Non-blocking Connection Pool"]
    end

    subgraph DataLayer["Persistence Tier"]
        MongoDB[("MongoDB Database<br/>Local / Atlas Cluster")]
    end

    subgraph AIEngineLayer["Intelligence Tier (Internal Microservice)"]
        FastAPIService["Python FastAPI Engine<br/>Port: 8000<br/>Uvicorn ASGI Server"]
    end

    ReactApp -->|"HTTP / REST API<br/>BaseURL: /api/v1<br/>JSON Payload"| NodeServer
    NodeServer -->|"TCP Connection<br/>MONGODB_URI"| MongoDB
    NodeServer -.->|"Managed by"| MongooseODM
    NodeServer -->|"Internal Server-to-Server HTTP<br/>Header: X-AI-Service-Secret"| FastAPIService
```

---

## 2. Core Service Components

### 2.1 Web Frontend (`apps/web`)
- **Technology**: React 18, Vite 6, Tailwind CSS v4, React Router v6, Axios.
- **Port**: `5173`
- **Role**:
  - Delivers a responsive, accessible single-page application (SPA).
  - Handles client-side routing and state management.
  - Consumes APIs strictly through the central Axios instance (`src/services/api.js`).
  - Never accesses the Python AI service directly; all requests flow through the Node.js API Gateway.
  - Does not store or expose any private API credentials or service secrets.

### 2.2 Main Backend (`apps/server`)
- **Technology**: Node.js 24+, Express 4, Mongoose 8, Helmet, CORS, Morgan, Express Rate Limit.
- **Port**: `5000`
- **Role**:
  - Serves as the authoritative API Gateway and Orchestration layer.
  - Manages database schemas, authentication, user access control, and transaction logs.
  - Intercepts, rate-limits, and sanitizes all incoming public traffic.
  - Acts as a reverse-proxy bridge to the Python AI service via internal HTTP requests.
  - Holds the private shared secret (`AI_SERVICE_SECRET`) used to authenticate server-to-server calls.

### 2.3 AI Service (`apps/ai-service`)
- **Technology**: Python 3.14+, FastAPI, Uvicorn, Pydantic v2, Python Dotenv.
- **Port**: `8000`
- **Role**:
  - Dedicated computational layer for legal intelligence, vector embeddings, document parsing, and RAG operations.
  - Exposes high-performance asynchronous REST endpoints.
  - Validates internal server-to-server requests using `AI_SERVICE_SECRET`.
  - Isolated from public browser traffic; accessible only to authorized internal consumers.

### 2.4 Persistence Layer (MongoDB + Mongoose)
- **Role**: Document storage for users, legal query histories, bookmarks, and metadata.
- **Fault-Tolerant Non-Blocking Lifecycle**:
  - The Node.js server does not crash or block startup if MongoDB is unreachable or if `MONGODB_URI` is not set.
  - Real-time connection states (`disconnected`, `connected`, `connecting`, `disconnecting`) are reported dynamically via `GET /api/v1/health/database`.
  - When a valid local or Atlas MongoDB URI is provided, Mongoose automatically connects with exponential backoff and connection pooling.

---

## 3. Communication Protocols & Data Flow

```mermaid
sequenceDiagram
    autonumber
    actor User as Legal Practitioner / Citizen
    participant Web as React Web Client (5173)
    participant Node as Express Gateway (5000)
    participant DB as MongoDB Database
    participant AI as FastAPI AI Service (8000)

    User->>Web: Opens Dashboard / Health Monitor
    Web->>Node: GET /api/v1/health
    Node-->>Web: 200 OK { success: true, service: "node-server", status: "healthy" }

    Web->>Node: GET /api/v1/health/database
    Node->>DB: Query Mongoose Connection Status
    DB-->>Node: Status: Connected / Disconnected
    Node-->>Web: 200 OK { success: true, database: { connected, status, message } }

    Web->>Node: GET /api/v1/health/ai
    Node->>AI: GET /api/v1/health (Header: X-AI-Service-Secret)
    alt AI Service is running
        AI-->>Node: 200 OK { success: true, service: "python-ai-service", status: "healthy" }
        Node-->>Web: 200 OK { success: true, aiService: { status: "healthy" } }
    else AI Service is down or unreachable
        AI--xNode: Connection Refused / Timeout
        Node-->>Web: 503 Service Unavailable { success: false, aiService: { status: "unavailable" } }
    end
```

---

## 4. Security Architecture

1. **Defense-in-Depth & Network Isolation**:
   - The React frontend only knows about the Node.js API Gateway (`http://localhost:5000/api/v1`).
   - The Python AI microservice is not directly exposed to the public internet or browser clients.
2. **Secret Management**:
   - Zero hardcoded credentials in the repository.
   - `.env` files are strictly gitignored across all applications.
   - `.env.example` templates provide reference configuration shapes.
   - Server-to-server authentication utilizes `AI_SERVICE_SECRET` via the `X-AI-Service-Secret` header.
3. **HTTP Hardening**:
   - Helmet enforces strict HTTP response headers (HSTS, CSP, X-Frame-Options).
   - Strict CORS restricts cross-origin access to authorized origins (`FRONTEND_URL`).
   - Express rate limiter prevents denial-of-service and brute-force attempts on `/api/*`.

---

## 5. Future AI Integration Pathway (Phase 2+)

The Phase 1 foundation prepares clean interface boundaries for future capabilities:

```mermaid
flowchart LR
    NodeAPI["Node.js API Gateway"] -->|"Legal Query Request"| FastAPI["FastAPI Engine"]
    FastAPI -->|"Dense Embeddings"| Qdrant[("Qdrant Vector DB<br/>Indian Penal Code, Acts, Case Law")]
    FastAPI -->|"Augmented Context Prompt"| Gemini["Google Gemini API<br/>Reasoning & Summarization"]
    Gemini -->|"Legal Synthesis"| FastAPI
    FastAPI -->|"Structured Response"| NodeAPI
    NodeAPI -->|"Persist Query & History"| Mongo[("MongoDB")]
    NodeAPI -->|"Delivered via Stream/SSE"| ReactWeb["React Web Client"]
```

- **RAG Architecture**: Retrieval-Augmented Generation connecting statutory provisions, Supreme Court / High Court precedent documents, and legal constitutional indexes.
- **Vector Database**: Qdrant instance for similarity search across high-dimensional legal document embeddings.
- **LLM Reasoning**: Google Gemini API integration for statutory analysis, legal clause extraction, and bilingual summarization.
