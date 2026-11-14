# NyayaAI – Security Architecture & Data Protection Specification (LOCKED)

> **Document Status: PERMANENT SECURITY SPECIFICATION**  
> **Model:** Defense-in-Depth & Zero-Trust Client Architecture  
> **Applicability:** All Application Layers, Database Operations & AI Pipelines

---

## 1. Security Architecture Principles

NyayaAI handles privileged legal correspondence, court pleadings, and citizen dispute records. The security model enforces **Defense-in-Depth**:

```
[Layer 1: Edge & Network]  --> Helmet, Rate Limiter, CORS origin lockdown
[Layer 2: Gateway Auth]    --> Stateless JWT (15m) + SHA-256 Hashed Refresh Token (30d)
[Layer 3: Access Control]  --> Role-Based Access Control (RBAC) + Case Tenancy Filter
[Layer 4: Data Layer]      --> Normalized Mongoose validation + S3 Pre-signed URLs (15m)
[Layer 5: AI Engine]       --> Private Secret Auth (X-AI-Service-Secret) + Masked Vector RAG
[Layer 6: Auditing]        --> Append-only immutable audit_logs collection
```

---

## 2. Authentication & Session Architecture

### 2.1 Token Lifecycle & Hashing
1. **Access Token (JWT)**:
   - Lifespan: **15 minutes**.
   - Signature: HMAC-SHA256 (or RSA-256) using `JWT_SECRET`.
   - Payload: `{ userId: ObjectId, role: String, email: String, iat: Number, exp: Number }`.
   - Never contains passwords, refresh tokens, or database keys.
2. **Refresh Token (Hashed in MongoDB)**:
   - Lifespan: **30 days**.
   - Storage format: **SHA-256 hash** stored in the `sessions` collection.
   - **Zero Plaintext Token Storage**: If the database is compromised, raw refresh tokens cannot be used to forge sessions.
   - Revocation: `POST /api/v1/auth/logout` deletes the matching session document immediately.
   - Automatic Eviction: MongoDB TTL index on `expiresAt` purges expired sessions automatically without background worker cron scripts.
3. **Password Security**:
   - Algorithms: `bcryptjs` with salt work factor of **12 rounds**.
   - Complexity policy: Minimum 8 characters, at least 1 uppercase letter, 1 lowercase letter, and 1 numeric digit.

---

## 3. Role-Based Access Control (RBAC) Matrix

NyayaAI enforces four hierarchical and specialized user roles:

| Module / Capability | Citizen | Law Student | Lawyer | Admin |
|---|:---:|:---:|:---:|:---:|
| **Public Rights & Helpline Guides** | Read | Read | Read | Read / Write |
| **BNS vs IPC Cross-Mapping** | Read | Read | Read | Read / Write |
| **Case Law Precedent Search** | Standard (5/day) | Unlimited | Unlimited | Unlimited |
| **AI Legal Chat Queries** | Standard (10/day)| Unlimited | Unlimited | Unlimited |
| **Document Upload & OCR** | 1 Document | 5 Documents | Unlimited | Unlimited |
| **Case Workspace Creation** | No | 1 Practice Docket | Unlimited Active Dockets | System Dockets |
| **Legal Drafting Studio** | View / 1 Notice | Full Access | Full Access | Full Access |
| **Virtual Courtroom Simulation** | Spectator | Oral Arguments | Trial Practice | Benchmark Setup |
| **Law Student Academy & MCQs** | Basic | Full Curriculum | Advisory Review | Manage Quizzes |
| **System Telemetry & Audit Logs**| No | No | No | Full Read/Write |

---

## 4. Case Ownership & Tenant Isolation Model

Every private legal document, exhibit, and timeline event is strictly bound to its parent `caseId` and `ownerId`.

### 4.1 Tenancy Authorization Guard
Before fulfilling any operation on `/api/v1/cases/:caseId/*`, the Node.js API Gateway executes the following mandatory check:

```javascript
// Middleware: verifyCaseAccess.js
export const verifyCaseAccess = async (req, res, next) => {
  const { caseId } = req.params;
  const userId = req.user._id;

  const caseDoc = await Case.findById(caseId);
  if (!caseDoc) {
    return res.status(404).json({ success: false, error: { code: 'CASE_NOT_FOUND', message: 'Case not found' } });
  }

  // 1. Check direct owner
  if (caseDoc.ownerId.equals(userId)) {
    req.case = caseDoc;
    req.memberRole = 'owner';
    return next();
  }

  // 2. Check collaboration membership
  const membership = await CaseMember.findOne({ caseId, userId, status: 'Accepted' });
  if (membership) {
    req.case = caseDoc;
    req.memberRole = membership.role;
    req.permissions = membership.permissions;
    return next();
  }

  // 3. Unauthorized access attempt -> Log to audit trail
  await AuditLog.create({
    userId,
    action: 'UNAUTHORIZED_CASE_ACCESS_ATTEMPT',
    resourceType: 'case',
    resourceId: caseId,
    ipAddress: req.ip,
  });

  return res.status(403).json({
    success: false,
    error: { code: 'FORBIDDEN', message: 'You do not have authorization to access this legal matter' }
  });
};
```

---

## 5. Qdrant Vector Tenant Filtering (Zero Trust Client)

When semantic queries are executed against confidential client files:
1. The client browser submits:
   `POST /api/v1/cases/NY-2024-DEL-0842/chat` with `{ message: "What is our lock-in liability?" }`.
2. **Node.js sanitizes the request**:
   - Verifies user has access to `NY-2024-DEL-0842`.
   - Extracts internal `caseId` (`6735a123f1a2b3c4d5e6f705`) and `ownerUserId` (`6735a123f1a2b3c4d5e6f701`).
3. **Node.js dispatches internal payload to Python FastAPI**:
   ```json
   {
     "query": "What is our lock-in liability?",
     "scope": "case_documents",
     "caseId": "6735a123f1a2b3c4d5e6f705",
     "ownerUserId": "6735a123f1a2b3c4d5e6f701"
   }
   ```
4. **FastAPI constructs the Qdrant filter**:
   ```python
   qdrant_filter = Filter(
       must=[
           FieldCondition(key="case_id", match=MatchValue(value=payload.caseId)),
           FieldCondition(key="owner_user_id", match=MatchValue(value=payload.ownerUserId)),
       ]
   )
   ```
5. **Security Guarantee**: A user can **never** search across or retrieve embeddings belonging to another legal matter or client.

---

## 6. Private Object Storage Security

1. **Private S3 Buckets**: Public read/write permissions are permanently disabled.
2. **Pre-signed URLs**:
   - Uploads: Pre-signed PUT URL generated with strict Content-Length constraints and 15-minute validity.
   - Downloads: Pre-signed GET URL generated only after case access verification.
3. **Strict Partitioning**:
   Object keys are partitioned by tenant: `user-documents/{userId}/{caseId}/{documentId}/{fileName}`.

---

## 7. AI Service Communication Hardening

- The Python FastAPI service binds to `0.0.0.0:8000` inside a private Docker/VPC network.
- Every internal endpoint validates the `X-AI-Service-Secret` header against `AI_SERVICE_SECRET`.
- Calls missing or presenting an invalid secret are rejected with `HTTP 401 Unauthorized`.
- The secret is strictly server-to-server; it is **never** embedded in frontend bundles or sent to client browsers.

---

## 8. Audit Logging & Regulatory Compliance

1. **Immutable Audit Events**:
   - User authentication success/failure.
   - Document upload, download, and deletion.
   - Case sharing invitations, role promotions, and revocations.
   - Administrative role elevations and telemetry reviews.
2. **Data Retention & Privacy**:
   - In accordance with legal ethics standards, client documents and generated drafts are not used to train global commercial LLM models.
   - Gemini API calls utilize Google Cloud's enterprise data privacy boundaries (zero training on customer API inputs).

---

## 9. Mock Vector Isolation & Credential Protection

1. **Test-Only Mock Quarantine**: Deterministic SHA-256 vectors exist solely within unit test suites when `mock_mode=True`. They are strictly prohibited from entering production Qdrant collections.
2. **Production Safeguards**:
   - `VectorIngestionService` aborts with `MockVectorIsolationViolation` if a mock embedding service is detected during non-test ingestion.
   - `QdrantService.upsert_points()` validates that vector payloads do not carry mock tags in live operational mode.
3. **Missing Credential Transparency**:
   - When `GEMINI_API_KEY` is not configured, the platform explicitly returns `status: "unavailable_missing_credentials"` or `status: "blocked_missing_credentials"`.
   - The platform never substitutes fake or mocked AI responses to simulate live integration.
4. **Credential Masking**:
   - Gemini API keys and `AI_SERVICE_SECRET` are never exposed in log outputs, error traces, or frontend client responses.
   - All `.env` files are excluded from version control via `.gitignore`.

