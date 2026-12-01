# NyayaAI – API Contracts & Endpoint Specification (LOCKED)

> **Document Status: PERMANENT API SPECIFICATION**  
> **API Version:** `v1` &bull; **Base Path:** `/api/v1/`  
> **Authoritative Public Gateway:** Node.js Express Server (Port 5000)  
> **Internal Microservice:** Python FastAPI (Port 8000)

---

## 1. Global API Standards & Conventions

### 1.1 Base URL & Pathing
- All public client requests MUST target `/api/v1/{module}`.
- All internal microservice calls between Node.js and Python MUST target `/api/v1/internal/{module}`.
- Resource naming uses plural kebab-case (e.g. `/api/v1/case-members`, `/api/v1/saved-references`).

### 1.2 Authentication Headers
- **Public Client to Node.js**:
  `Authorization: Bearer <jwt_access_token>` (Access token expiry: 15 minutes).
- **Node.js to Python FastAPI (Internal)**:
  `X-AI-Service-Secret: <AI_SERVICE_SECRET>` (Never exposed to the client browser).

### 1.3 Standard Response Formats

#### Success Response Envelope (`HTTP 200 / 201`)
```json
{
  "success": true,
  "data": {
    "item": { ... }
  },
  "message": "Operation completed successfully",
  "meta": {
    "page": 1,
    "limit": 20,
    "total": 142
  }
}
```

#### Error Response Envelope (`HTTP 4xx / 5xx`)
```json
{
  "success": false,
  "error": {
    "code": "VALIDATION_ERROR",
    "message": "Password must be at least 8 characters with at least one number",
    "details": [
      {
        "field": "password",
        "issue": "too_short"
      }
    ]
  }
}
```

---

## 2. Public API Module Contracts

---

### Module 1: Authentication (`/api/v1/auth`)

| Method | Endpoint | Access | Purpose |
|---|---|---|---|
| `POST` | `/api/v1/auth/register` | Public | Create new account (Citizen, Student, Lawyer). |
| `POST` | `/api/v1/auth/login` | Public | Authenticate user, return JWT access token + refresh token. |
| `POST` | `/api/v1/auth/refresh` | Public | Exchange refresh token for fresh access token. |
| `POST` | `/api/v1/auth/logout` | Authenticated | Revoke active session and delete refresh token hash. |
| `POST` | `/api/v1/auth/forgot-password`| Public | Request password recovery email. |
| `POST` | `/api/v1/auth/reset-password` | Public | Update password using verified token. |
| `GET` | `/api/v1/auth/me` | Authenticated | Retrieve current user profile and role. |

#### Contract: `POST /api/v1/auth/login`
- **Request Body**:
  ```json
  {
    "email": "r.sharma@delhibar.org.in",
    "password": "SecurePassword123!"
  }
  ```
- **Response Body (`200 OK`)**:
  ```json
  {
    "success": true,
    "data": {
      "user": {
        "id": "6735a123f1a2b3c4d5e6f701",
        "fullName": "Adv. Rajeshwar Sharma",
        "email": "r.sharma@delhibar.org.in",
        "role": "Lawyer",
        "enrollmentNumber": "D/1482/2016"
      },
      "accessToken": "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9...",
      "refreshToken": "7c8b2d19f4a0e..."
    },
    "message": "Authentication successful"
  }
  ```

---

### Module 2: User Profile & Preferences (`/api/v1/users`)

| Method | Endpoint | Access | Purpose |
|---|---|---|---|
| `GET` | `/api/v1/users/profile` | Authenticated | Fetch current user settings & credentials. |
| `PUT` | `/api/v1/users/profile` | Authenticated | Update phone, language preference, court affiliation. |
| `PUT` | `/api/v1/users/role` | Authenticated | Switch active role view (e.g. Lawyer to Scholar view). |

---

### Module 3: Case Workspace Management (`/api/v1/cases`)

| Method | Endpoint | Access | Purpose |
|---|---|---|---|
| `GET` | `/api/v1/cases` | Authenticated | List all cases owned or shared with the user. |
| `POST` | `/api/v1/cases` | Authenticated (Lawyer) | Create a new case docket. |
| `GET` | `/api/v1/cases/:caseId` | Authenticated | Fetch case overview, status, and stats. |
| `PUT` | `/api/v1/cases/:caseId` | Authenticated | Update next hearing date, judge, status. |
| `DELETE` | `/api/v1/cases/:caseId` | Authenticated (Owner) | Archive case file (soft delete). |
| `GET` | `/api/v1/cases/:caseId/timeline` | Authenticated | Retrieve chronological hearing events. |
| `POST` | `/api/v1/cases/:caseId/timeline` | Authenticated | Add a hearing milestone or order summary. |
| `GET` | `/api/v1/cases/:caseId/evidence` | Authenticated | List exhibits and BSA admissibility statuses. |
| `POST` | `/api/v1/cases/:caseId/evidence` | Authenticated | Index new physical/electronic exhibit. |

---

### Module 4: Case Collaboration (`/api/v1/cases/:caseId/members`)

| Method | Endpoint | Access | Purpose |
|---|---|---|---|
| `GET` | `/api/v1/cases/:caseId/members` | Authenticated | List authorized team members on a case. |
| `POST` | `/api/v1/cases/:caseId/members` | Authenticated (Lead) | Invite associate or paralegal by email. |
| `PUT` | `/api/v1/cases/:caseId/members/:memberId` | Authenticated (Lead) | Update role (e.g. `associate` to `viewer`) and permissions. |
| `DELETE` | `/api/v1/cases/:caseId/members/:memberId` | Authenticated (Lead) | Revoke case collaboration access. |

---

### Module 5: Document Management (`/api/v1/documents`)

| Method | Endpoint | Access | Purpose |
|---|---|---|---|
| `POST` | `/api/v1/cases/:caseId/documents/upload-intent` | Authenticated | Request pre-signed S3 upload URL. |
| `POST` | `/api/v1/cases/:caseId/documents/:docId/process`| Authenticated | Trigger asynchronous OCR and intelligence parsing. |
| `GET` | `/api/v1/cases/:caseId/documents` | Authenticated | List all documents attached to a case. |
| `GET` | `/api/v1/documents/:docId/download-url` | Authenticated | Generate pre-signed GET URL for secure viewing. |
| `DELETE` | `/api/v1/documents/:docId` | Authenticated | Delete document record and purge object storage. |

---

### Module 6: Legal Chatbot (`/api/v1/chat`)

| Method | Endpoint | Access | Purpose |
|---|---|---|---|
| `GET` | `/api/v1/chat/conversations` | Authenticated | List user legal query threads. |
| `POST` | `/api/v1/chat/conversations` | Authenticated | Initialize new query conversation. |
| `GET` | `/api/v1/chat/conversations/:convId` | Authenticated | Fetch messages for a conversation thread. |
| `POST` | `/api/v1/chat/conversations/:convId/messages`| Authenticated | Send user query; proxies to Python for Gemini RAG. |
| `DELETE` | `/api/v1/chat/conversations/:convId` | Authenticated | Delete conversation thread. |

---

### Module 7: Case Law Research (`/api/v1/research`)

| Method | Endpoint | Access | Purpose |
|---|---|---|---|
| `GET` | `/api/v1/research/search` | Authenticated | Hybrid search for case precedents and statutes. |
| `GET` | `/api/v1/research/judgments/:judgmentId` | Authenticated | Fetch full judgment facts, issues, ratio, and paragraphs. |
| `GET` | `/api/v1/research/saved` | Authenticated | List bookmarked precedents and sections. |
| `POST` | `/api/v1/research/saved` | Authenticated | Bookmark a statutory section or judgment citation. |
| `DELETE` | `/api/v1/research/saved/:id` | Authenticated | Remove bookmark. |
| `POST` | `/api/v1/research/situation` | Authenticated | Analyze a natural-language legal situation using source-backed statutory and judgment retrieval. |

`POST /api/v1/research/situation` accepts `situation` (10–12,000 characters) and optional `incidentDate`, `location`, `peopleInvolved`, `actionsTaken`, and `evidenceAvailable` text fields. It returns the structured situation report in the standard Node success envelope. The corresponding internal FastAPI endpoint is `POST /api/v1/internal/research/situation` and requires `X-AI-Service-Secret`; it is not public.

Research synthesis endpoints return an explicit service error when the internal AI service is unavailable; they do not return success-shaped database/sample fallback memoranda.

---

### Module 8: Document Analysis (`/api/v1/analysis`)

| Method | Endpoint | Access | Purpose |
|---|---|---|---|
| `GET` | `/api/v1/analysis/:documentId` | Authenticated | Retrieve structured risk assessment, parties, and dates. |
| `POST` | `/api/v1/analysis/cross-map` | Authenticated | Compare specific BNS sections against old IPC equivalents. |

---

### Module 9: Voice Assistant (`/api/v1/voice`)

| Method | Endpoint | Access | Purpose |
|---|---|---|---|
| `POST` | `/api/v1/voice/transcribe` | Authenticated | Process audio stream in English, Hindi, or Marathi. |
| `POST` | `/api/v1/voice/synthesize` | Authenticated | Synthesize legal response into vernacular audio stream. |

---

### Module 10: Virtual Courtroom (`/api/v1/courtroom`)

| Method | Endpoint | Access | Purpose |
|---|---|---|---|
| `POST` | `/api/v1/courtroom/sessions` | Authenticated | Create a moot courtroom oral argument practice session. |
| `GET` | `/api/v1/courtroom/sessions/:sessionId` | Authenticated | Fetch courtroom state and hearing transcript. |
| `POST` | `/api/v1/courtroom/sessions/:sessionId/arguments`| Authenticated | Submit oral argument; AI presiding bench responds. |
| `POST` | `/api/v1/courtroom/sessions/:sessionId/conclude` | Authenticated | Generate advocacy score report (Merit Grade & Feedback). |

---

### Module 11: Legal Drafting Studio (`/api/v1/drafting`)

| Method | Endpoint | Access | Purpose |
|---|---|---|---|
| `GET` | `/api/v1/drafting/templates` | Authenticated | List standard Indian legal drafting templates. |
| `POST` | `/api/v1/drafting/generate` | Authenticated | Generate draft notice, complaint, affidavit, or bail petition. |
| `GET` | `/api/v1/drafting/drafts` | Authenticated | List user draft records. |
| `PUT` | `/api/v1/drafting/drafts/:draftId` | Authenticated | Save edited draft body text. |
| `POST` | `/api/v1/drafting/drafts/:draftId/export-pdf` | Authenticated | Render formal court-styled PDF to object storage. |

---

### Module 12: Law Student Academy (`/api/v1/academy`)

| Method | Endpoint | Access | Purpose |
|---|---|---|---|
| `GET` | `/api/v1/academy/subjects` | Authenticated | List curriculum subjects (Constitutional Law, BNS, etc.). |
| `GET` | `/api/v1/academy/subjects/:subjectId/lessons`| Authenticated | Fetch lessons and landmark case summaries. |
| `GET` | `/api/v1/academy/quizzes` | Authenticated | Fetch Judicial Services preliminary exam practice questions. |
| `POST` | `/api/v1/academy/quizzes/submit` | Authenticated | Submit test answers; receives score and explanations. |
| `GET` | `/api/v1/academy/progress` | Authenticated | Fetch study streak, percentile rank, and syllabus progress. |

---

### Module 13: System Administration (`/api/v1/admin`)

| Method | Endpoint | Access | Purpose |
|---|---|---|---|
| `GET` | `/api/v1/admin/users` | Admin Only | Search & filter registered platform users. |
| `PUT` | `/api/v1/admin/users/:userId/status`| Admin Only | Activate, suspend, or update user permissions. |
| `GET` | `/api/v1/admin/audit-logs` | Admin Only | Review immutable security and audit trail. |
| `GET` | `/api/v1/admin/telemetry` | Admin Only | Poll live system status (Node, Mongo, FastAPI, Qdrant). |

---

## 3. Internal Node.js to Python FastAPI Contracts

All inter-service calls use the base path `/api/v1/internal/` and require the `X-AI-Service-Secret` header.

### 3.1 `POST /api/v1/internal/chat/generate`
- **Request from Node.js**:
  ```json
  {
    "userId": "6735a123f1a2b3c4d5e6f701",
    "caseId": null,
    "userMessage": "What are my rights upon arrest under BNSS 2023?",
    "history": [
      { "sender": "user", "content": "..." },
      { "sender": "assistant", "content": "..." }
    ]
  }
  ```
- **Response from FastAPI**:
  ```json
  {
    "content": "Upon arrest in India, an individual possesses immediate non-negotiable statutory safeguards under Section 35 of BNSS 2023...",
    "keyPoints": ["Right to know grounds of arrest", "Production within 24 hours"],
    "relevantSections": [
      { "act": "BNSS 2023", "section": "Section 35", "description": "Arrest procedures" }
    ],
    "citations": [
      { "title": "D.K. Basu v. State of WB", "citation": "(1997) 1 SCC 416", "court": "Supreme Court", "summary": "Arrest memos" }
    ],
    "tokenUsage": 624
  }
  ```

### 3.2 `POST /api/v1/internal/documents/analyze`
- **Request from Node.js**:
  ```json
  {
    "storageKey": "user-documents/usr_001/case_001/doc_001/Lease.pdf",
    "documentId": "6735a123f1a2b3c4d5e6f707",
    "caseId": "6735a123f1a2b3c4d5e6f705",
    "ownerUserId": "6735a123f1a2b3c4d5e6f701"
  }
  ```
- **Response from FastAPI**:
  ```json
  {
    "summary": "Commercial lease for 14,500 sq.ft...",
    "parties": [{ "role": "Lessor", "entityName": "CyberEdge LLP" }],
    "keyDates": [{ "event": "Lock-in Expiry", "date": "2027-10-31", "isLimitationDate": true }],
    "statutoryProvisions": ["Transfer of Property Act 1882: Section 105"],
    "riskObservations": [{ "severity": "High", "title": "Asymmetrical Indemnity", "description": "..." }]
  }
  ```
