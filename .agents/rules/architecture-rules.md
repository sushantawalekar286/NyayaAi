---
description: Permanent architecture rules and technology constraints for NyayaAI
globs: ["**/*"]
always_on: true
---

# NyayaAI Architecture & Development Guardrails

1. **Technology Stack is Frozen**:
   - Frontend: React 18, Vite, JavaScript (NOT TypeScript), Tailwind CSS, React Router, Axios.
   - Main Backend: Node.js, Express.js, Mongoose ODM, REST APIs.
   - AI Microservice: Python, FastAPI, Uvicorn, Google Gemini API.
   - Databases: MongoDB (primary: `nyaya_ai`), Qdrant (vector DB).
   - Storage: Private S3-compatible object storage.
   - Prohibited: MySQL, PostgreSQL, SQLite, Firebase, Elasticsearch, Pinecone, ChromaDB.

2. **Backend Roles & Boundaries**:
   - Node.js owns public authentication, JWT sessions, RBAC, authorization, MongoDB CRUD, case management, and audit logs.
   - Python FastAPI is an internal worker only. It never handles user authentication, sessions, or direct user CRUD.
   - Node.js communicates with Python FastAPI using internal HTTP requests authenticated with `X-AI-Service-Secret`.

3. **Database Rules**:
   - Database name: `nyaya_ai`.
   - Never store large PDF binary files directly in MongoDB. Store files in private object storage and save keys/metadata in MongoDB.
   - Do NOT embed unlimited arrays of messages, documents, or evidence in case documents. Keep relationships normalized with parent references.
   - Normalize user emails (`lowercase: true`, `trim: true`) with a unique index.
   - Store only SHA-256 hashed refresh tokens in the `sessions` collection with TTL indexing.

4. **API Rules**:
   - All public endpoints must use `/api/v1/`.
   - Standard envelope: `{ success: true, data: ..., message: ... }` or `{ success: false, error: { code, message, details } }`.

5. **Stop & Consult Rule**:
   - If a feature seems to require changing the stack, adding another database, or moving auth to Python, STOP and ask the user for explicit approval. Never make silent architectural adjustments.
