# NyayaAI – System Architecture Blueprint (LOCKED)

> **Document Status: PERMANENT ARCHITECTURE BASELINE**  
> **Last Verified & Frozen:** Phase 2 Completion  
> **Primary Database:** MongoDB (`nyaya_ai`) &bull; **Vector Database:** Qdrant &bull; **AI Engine:** Python FastAPI + Gemini API

---

## 1. Executive System Overview

**NyayaAI** is an enterprise-grade AI-powered Indian Legal Intelligence Platform tailored for three distinct user archetypes:
1. **Citizens & Litigants**: Plain-language legal rights, consumer redressal, cyber fraud escalation, and NALSA legal aid access.
2. **Law Students & Scholars**: Bharatiya Nyaya Sanhita (BNS 2023) vs IPC statutory cross-mapping, 2.5M+ case law precedent discovery, and moot court / judiciary MCQ simulators.
3. **Advocates & Legal Practitioners**: Automated document risk analysis, statutory timeline & limitation tracking, case workspaces, and standardized legal notice drafting.

The platform is engineered as a decoupled, multi-tier microservice architecture that strictly enforces security boundaries, tenant isolation, and clear operational responsibilities.

---

## 2. Global System Topology

```mermaid
flowchart TD
    subgraph ClientTier["Presentation Tier (Client Browser)"]
        SPA["React 18 Single Page Application<br/>Vite + Tailwind CSS + React Router<br/>Port: 5173"]
    end

    subgraph GatewayTier["API Gateway & Core Application Tier (Publicly Exposed)"]
        NodeServer["Node.js + Express API Gateway<br/>Port: 5000<br/>Authentication, RBAC, Audit Logs, Case Management"]
    end

    subgraph DataTier["Primary Application Persistence Tier"]
        MongoDB[("MongoDB 7+ (Primary DB: nyaya_ai)<br/>25 Mongoose Collections<br/>Normalized Document Metastore")]
    end

    subgraph StorageTier["Unstructured Object Storage Tier"]
        S3Storage[("Private S3-Compatible Storage<br/>(MinIO / AWS S3 / Cloudflare R2)<br/>Legal Corpus, User Uploads, PDF Drafts")]
    end

    subgraph AITier["Intelligence & Semantic Processing Tier (Internal Microservice Only)"]
        FastAPIService["Python FastAPI Service<br/>Port: 8000<br/>RAG Orchestrator & Legal NLP Engine"]
        GeminiAPI["Google Gemini LLM Provider<br/>Statutory Synthesis & Legal Drafting"]
        QdrantDB[("Qdrant Vector Engine<br/>Statute, Judgment & Case Embeddings<br/>Dense + Sparse Hybrid Search")]
    end

    SPA -->|"HTTPS / REST (JWT Bearer)<br/>/api/v1/*"| NodeServer
    NodeServer -->|"TCP Connection Pool<br/>Mongoose 8 ODM"| MongoDB
    NodeServer -->|"Pre-signed PUT/GET URLs<br/>AWS SDK S3 Client"| S3Storage
    NodeServer -->|"Internal HTTP Request<br/>X-AI-Service-Secret Header"| FastAPIService
    FastAPIService -->|"Vector Similarity & Filters<br/>gRPC / REST Client"| QdrantDB
    FastAPIService -->|"Prompt + Grounded Context<br/>Google GenAI SDK"| GeminiAPI
```

---

## 3. Technology Stack Specification (LOCKED)

| Tier | Component | Approved Technology | Justification & Architectural Boundary |
|---|---|---|---|
| **Frontend** | Framework | React 18 (Vite 6) | Fast client-side rendering, hot-reloading, modular component tree. |
| | Language | JavaScript (ESModules) | Explicitly locked to JavaScript (TypeScript is prohibited). |
| | Styling | Tailwind CSS v4 | Utility-first design system with zero runtime CSS overhead. |
| | Routing | React Router v6 | Declarative client-side routing with nested layouts (`AppLayout`, `AuthLayout`, `PublicLayout`). |
| | HTTP Client | Axios | Centralized request/response interceptors, base URL configuration, timeout guards. |
| | Icons | Lucide React | Clean, scalable legal and UI iconography. |
| **Main Backend** | Runtime | Node.js (v20+) | High-throughput asynchronous event loop, optimal for I/O-bound web traffic and API gateway duties. |
| | Framework | Express.js 4 | Standardized REST API routing, robust middleware ecosystem (`helmet`, `cors`, `rate-limit`, `morgan`). |
| | ODM | Mongoose 8 | Strict schema enforcement, pre/post hooks, validation rules, index management. |
| | Security | JWT + bcryptjs | Stateless access tokens (15m expiry) + SHA-256 hashed refresh tokens stored in MongoDB with TTL. |
| **AI Backend** | Framework | Python 3.10+ & FastAPI | Native ecosystem for legal data science, vector processing, tokenization, and ASGI concurrency. |
| | Server | Uvicorn (ASGI) | Lightning-fast async request execution. |
| | LLM Engine | Google Gemini API | High-context window reasoning for statutory interpretation and legal synthesis. |
| | Validation | Pydantic v2 | Strict data contracts for LLM inputs and structured JSON legal outputs. |
| **Databases** | Primary Database | MongoDB (`nyaya_ai`) | Highly flexible document storage for users, cases, evidence, conversations, and statutory metadata. |
| | Vector Database | Qdrant | High-performance vector database supporting dense + sparse embeddings for hybrid statutory retrieval. |
| **Storage** | Object Store | S3-Compatible Object Storage | Dedicated repository for PDF/DOCX case filings, contracts, and gazettes. (Local storage abstraction in dev). |

---

## 4. Explicit Service Responsibilities

### 4.1 Node.js Application Gateway (`apps/server`)
Node.js is the **authoritative public gatekeeper** of NyayaAI. It owns:
1. **User Authentication & Lifecycle**:
   - User registration, password hashing (`bcrypt`), email normalization.
   - JWT token issuance, verification, and revocation via hashed refresh token records.
2. **Authorization & RBAC Enforcement**:
   - Role evaluation across `Citizen`, `Law Student`, `Lawyer`, and `Admin`.
   - Case tenancy check: Verifies that the requesting user owns the case or holds an active role in `case_members`.
3. **Application State & Metadata CRUD**:
   - All write and read operations against MongoDB's 25 collections.
   - Organizing docket dossiers, evidence checklists, hearing timelines, and drafting records.
4. **Pre-signed Object Storage URLs**:
   - Generates short-lived pre-signed PUT URLs for direct client uploads and GET URLs for secure document viewing.
   - Enforces file size limits (25MB) and MIME validation (`application/pdf`, `application/vnd.openxmlformats-officedocument.wordprocessingml.document`).
5. **AI Service Orchestration & Tenant Context Injection**:
   - Intercepts user requests, validates quota/permissions, and attaches verified user/case IDs before proxying requests to the Python AI service.
   - Holds the private `AI_SERVICE_SECRET`. Never exposes this secret to the client browser.
6. **Audit & Compliance Logging**:
   - Logs security-relevant actions (logins, role changes, document access, case deletion) into `audit_logs`.

### 4.2 Python FastAPI AI Service (`apps/ai-service`)
FastAPI is an **internal computation engine**. It owns:
1. **Retrieval-Augmented Generation (RAG)**:
   - Chunking, tokenization, and vector generation for legal statutes and judgment corpora.
   - Coordinating hybrid semantic search against Qdrant collections.
2. **Gemini LLM Synthesis**:
   - Constructing strictly grounded legal prompts with statutory excerpts, court citations, and procedural guidance.
   - Enforcing structured JSON responses for legal section cross-mapping and contract risk extraction.
3. **Document Intelligence & OCR Extraction**:
   - Analyzing uploaded agreements to identify contracting parties, key dates, indemnities, and jurisdictional ambiguities.
4. **Courtroom Simulation Logic**:
   - Maintaining stateful oral argument sessions, generating presiding bench queries, and evaluating student submissions.
5. **Speech & Acoustic Processing**:
   - Multilingual speech transcription and text-to-speech audio synthesis across English, Hindi, and Marathi.
6. **Strict Non-Responsibilities**:
   - FastAPI **never** performs public authentication, directly authenticates browser cookies, executes user CRUD, or serves as a public API.

---

## 5. End-to-End Communication Flows

### 5.1 Case Research & Precedent Retrieval Pipeline

```mermaid
sequenceDiagram
    autonumber
    actor User as Advocate / Student
    participant Web as React Web Client (5173)
    participant Node as Express API Gateway (5000)
    participant Mongo as MongoDB (nyaya_ai)
    participant AI as FastAPI AI Service (8000)
    participant Qdrant as Qdrant Vector DB
    participant Gemini as Google Gemini API

    User->>Web: Searches: "Bail under Section 480 BNSS non-custodial guidelines"
    Web->>Node: GET /api/v1/research?q=... (Authorization: Bearer JWT)
    Node->>Node: Authenticate JWT & Extract User Context
    Node->>Mongo: Record search query in research_queries collection
    Node->>AI: POST /api/v1/internal/research/search<br/>(Header: X-AI-Service-Secret)
    AI->>AI: Generate Dense & Sparse Query Embeddings
    AI->>Qdrant: Hybrid Vector Search (legal_statute_chunks + legal_judgment_chunks)
    Qdrant-->>AI: Top Relevant Chunks (Satender Antil, Arnesh Kumar, Sec 35/480 BNSS)
    AI->>Gemini: Synthesize ratio decidendi & statutory cross-map
    Gemini-->>AI: Structured Precedent Brief & Section References
    AI-->>Node: 200 OK { citations, statutoryMapping, ratioDecidendi }
    Node-->>Web: 200 OK Standard Response Envelope
    Web-->>User: Renders interactive citation cards & full-text judgment modal
```

### 5.2 Private Document Upload & Analysis Pipeline

```mermaid
sequenceDiagram
    autonumber
    actor User as Legal Practitioner
    participant Web as React Web Client (5173)
    participant Node as Express API Gateway (5000)
    participant Mongo as MongoDB (nyaya_ai)
    participant S3 as Private Object Storage
    participant AI as FastAPI AI Service (8000)
    participant Qdrant as Qdrant Vector DB

    User->>Web: Uploads Lease_Agreement.pdf to Case NY-2024-DEL-0842
    Web->>Node: POST /api/v1/cases/:caseId/documents/upload-intent<br/>{ fileName: "Lease_Agreement.pdf", fileSizeBytes: 3560120, mimeType: "application/pdf" }
    Node->>Node: Verify Case Ownership / Membership in case_members
    Node->>Mongo: Create documents record (status: "uploading")
    Node->>S3: Generate Pre-signed PUT URL (15-min expiry)
    Node-->>Web: 200 OK { uploadUrl, documentId, storageKey }
    Web->>S3: Direct HTTP PUT binary stream to S3 Pre-signed URL
    S3-->>Web: 200 OK (Upload Succeeded)
    Web->>Node: POST /api/v1/cases/:caseId/documents/:docId/process
    Node->>Mongo: Update document status: "processing"
    Node->>AI: POST /api/v1/internal/documents/analyze<br/>{ storageKey, documentId, caseId, ownerUserId }
    AI->>S3: Fetch private document stream via storageKey
    AI->>AI: Extract text, chunk paragraphs, extract parties & critical dates
    AI->>Qdrant: Upsert into case_document_chunks<br/>Payload: { owner_user_id, case_id, document_id, chunk_text }
    AI-->>Node: Analysis Output { parties, keyDates, statutorySections, risks }
    Node->>Mongo: Insert into analysis_runs collection & update documents (status: "analyzed")
    Node-->>Web: 200 OK { document, analysisResult }
    Web-->>User: Renders party breakdown, limitation dates & risk badges
```

---

## 6. Secure Tenant & Vector Isolation Model

1. **Logical Separation of Vector Collections**:
   - Public statutory records reside in `legal_statute_chunks` (accessible to all authenticated users).
   - Public case judgments reside in `legal_judgment_chunks` (accessible to all authenticated users).
   - Confidential client files reside strictly in `case_document_chunks` (gated by mandatory filter masks).
2. **Server-Enforced Access Filters**:
   - When a user performs RAG against a case document, Node.js retrieves the authorized `caseId` and `userId` from the verified session.
   - The query sent to Qdrant MUST include the filter:
     ```json
     {
       "must": [
         { "key": "case_id", "match": { "value": "<authorized_case_id>" } },
         { "key": "owner_user_id", "match": { "value": "<authorized_user_id>" } }
       ]
     }
     ```
   - **Zero Trust Client**: The client browser is never permitted to specify or override vector filter criteria.
