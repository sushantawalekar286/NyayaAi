# NyayaAI – Permanent Project Architecture & Development Rules

> **STATUS: LOCKED & IMMUTABLE**  
> This document defines the permanent, mandatory architecture baseline for **NyayaAI**.  
> Every engineer, AI agent, and contributor MUST follow these rules without exception.  
> Do not deviate from or modify this architecture without explicit, documented user approval.

---

## 1. Frozen Technology Stack

| Layer | Approved Technology | Prohibited Alternatives |
|---|---|---|
| **Frontend** | React 18, Vite, JavaScript (ESModules), Tailwind CSS, React Router v6, Axios, Lucide React | TypeScript (do not convert), Next.js, Redux, Vue, Angular |
| **Main Backend** | Node.js (v20+), Express.js (v4+), Mongoose (v8+), REST APIs | NestJS, Fastify, GraphQL, Koa, tRPC |
| **AI Microservice** | Python (v3.10+), FastAPI, Uvicorn, Pydantic v2, Google Gemini API | Django, Flask, LangChain server, Celery (initially) |
| **Primary Database** | MongoDB (v7+) with Mongoose ODM (Database: `nyaya_ai`) | PostgreSQL, MySQL, SQLite, DynamoDB, Firebase |
| **Vector Database** | Qdrant (v1.9+) Vector Search Engine | Pinecone, Weaviate, Milvus, ChromaDB, pgvector, Elasticsearch |
| **File Storage** | Private S3-Compatible Object Storage (MinIO / AWS S3 / Cloudflare R2) | Storing file binaries directly in MongoDB, public S3 buckets |
| **Future Caching / Jobs** | Redis (when explicitly approved) | RabbitMQ, Kafka, Memcached (unless approved) |

---

## 2. Immutable Architecture Principles

1. **Approved Stack is Permanently Frozen**: The technology choices listed above are locked. No additional databases, ORMs, or runtime engines may be introduced.
2. **Node.js is the Primary Application Gateway**: All public browser traffic enters exclusively through the Node.js Express server (`/api/v1/`). Node.js owns:
   - Authentication (JWT access tokens & hashed refresh tokens in MongoDB).
   - Role-Based Access Control (RBAC: `Citizen`, `Law Student`, `Lawyer`, `Admin`).
   - Business logic, case access control, and metadata CRUD.
   - Database persistence across all MongoDB collections.
   - Authorization validation before forwarding tasks to the AI microservice.
3. **Python FastAPI is an Internal Intelligence Worker**: FastAPI is **strictly an internal microservice**.
   - It is NEVER exposed directly to the public browser or internet.
   - It does NOT perform user authentication, manage sessions, or perform direct MongoDB user CRUD.
   - It is invoked solely by Node.js server-to-server requests authenticated via `X-AI-Service-Secret`.
   - Its sole responsibilities are Gemini LLM orchestration, Qdrant hybrid vector search, RAG pipelines, legal document parsing, voice processing, and judicial argument evaluation.
4. **Normalized Storage & Zero Binary Blobs in MongoDB**:
   - MongoDB documents MUST NOT store raw PDF/DOCX binary data. Large files reside strictly in Private Object Storage.
   - MongoDB stores only object storage keys, hash digests, page counts, and metadata.
   - Cases MUST NOT embed unbounded arrays of messages, documents, or evidence. Use normalized collections referencing parent `caseId` with proper indexing.
5. **Strict Server-Controlled Vector Isolation**:
   - In Qdrant, private case document chunks MUST always be filtered by server-verified `owner_user_id` and `case_id`.
   - The browser client is NEVER trusted to provide authorization filters. Node.js injects verified tenant filters into the AI service payload.
6. **Unified Public API Prefix**:
   - Every public API endpoint MUST be prefixed with `/api/v1/`.
   - Standard response envelopes (`{ success: true, data: ..., message: ... }`) and error formats MUST be used across all endpoints.
7. **Legal Provenance & Temporal Rigor**:
   - Indian legal data must maintain strict temporal validity. Statutes and provisions must track `effectiveFrom`, `effectiveTo`, and amendment history.
   - Never treat colonial statutes (IPC, CrPC, IEA) and new statutory codes (BNS, BNSS, BSA) as identical; cross-map them with explicit statutory version metadata.
8. **Permanent Collection & Field Contracts**:
   - Existing collection names, field names, and enum values cannot be renamed or dropped without an approved migration script and backward-compatibility strategy.
9. **No Breaking Changes**:
   - Existing routes and features established in Phase 1 and Phase 2 must remain fully operational.
10. **Escalation Over Assumption**:
   - If a technical requirement appears to conflict with this locked architecture, **STOP immediately and explain the issue to the user**. Never make silent architectural adjustments.

---

## 3. Directory Structure Layout

```
nyaya-ai/
├── apps/
│   ├── web/                    # React 18 + Vite + Tailwind frontend (Port 5173)
│   ├── server/                 # Node.js + Express API Gateway (Port 5000)
│   └── ai-service/             # Python + FastAPI Intelligence Engine (Port 8000)
├── docs/                       # Locked Architectural Specifications
│   ├── architecture.md         # System topology & communication flows
│   ├── database-schema.md      # Complete MongoDB (25 collections) & Qdrant schemas
│   ├── api-contracts.md        # /api/v1/ endpoint specifications & response shapes
│   ├── architecture-decisions.md # Architecture Decision Records (ADRs)
│   ├── architecture-lock.md    # Governance policy & stack freeze contract
│   └── security-architecture.md# RBAC, tenant isolation & defense-in-depth model
├── .agents/                    # Workspace agent rules & customization hooks
│   └── rules/
│       └── architecture-rules.md
├── AGENTS.md                   # This master rule file
├── .gitignore                  # Git hygiene rules
├── package.json                # Root monorepo workspace scripts
└── README.md                   # Project documentation & setup instructions
```

---

## 4. Database Governance & Migration Policy

- All database schema modifications require a formal written proposal detailing:
  1. Business/technical justification.
  2. Backward compatibility impact.
  3. Safe migration procedure (with non-destructive transformations).
  4. Explicit rollback plan.
- **Data destruction is strictly prohibited**: Existing user records, case files, or research history must never be purged during migrations.
- Timestamps (`createdAt`, `updatedAt`) are mandatory on all business entities.
- User email addresses MUST always be normalized (`lowercase: true`, `trim: true`) and protected by a unique index.
- Session refresh tokens MUST always be cryptographically hashed (SHA-256) before storage, never stored in plaintext.
