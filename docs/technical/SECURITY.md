# Nyaya AI — Security, RBAC & Data Protection

> **Security Model:** Defense-in-Depth & Zero-Trust Client Boundary  
> **Canonical Spec:** [security-architecture.md](../security-architecture.md) • [NYAYAI_P0_17_8_LIVE_RBAC_VERIFICATION.md](../NYAYAI_P0_17_8_LIVE_RBAC_VERIFICATION.md)

---

## 1. Six-Layer Defense-in-Depth Model

1. **HTTP Edge Hardening (`apps/server/src/app.js`)**:
   - `helmet` security headers.
   - Strict `corsOriginValidator` with `credentials: true` and whitelisted allowed headers (`Content-Type`, `Authorization`, `X-Requested-With`).
   - Global API rate limiter (`500` requests / 15 min on `/api`), plus strict auth limiter (`30` / 15 min on login/register) and password reset limiter (`5` / 15 min).
   - `10mb` JSON/URL-encoded request body cap and custom pure-Node multipart parser rejecting malformed/oversized uploads (`MAX_FILE_SIZE`).
2. **Stateless JWT + Hashed Refresh Sessions (`apps/server/src/middleware/auth.middleware.js`, `sessions`)**:
   - `JWT_EXPIRES_IN=15m` HMAC access tokens; disabled or deleted users are rejected immediately (`403 ACCOUNT_DISABLED`, `401 USER_NOT_FOUND`).
   - `REFRESH_TOKEN_EXPIRES_DAYS=30` refresh tokens hashed with SHA-256 prior to persistence in MongoDB with automatic TTL expiration.
   - `bcryptjs` password hashing.
3. **Role-Based Access Control (`permission.config.js` & `role.middleware.js`)**:
   - Canonical roles: `Citizen`, `Law Student`, `Lawyer`, `Admin` (alias normalization maps `student`/`advocate`/`administrator` safely).
   - Feature guards enforced both in React (`FeatureProtectedRoute`) and Express (`requireFeaturePermission(...)`, `requirePermission(...)`, `roleMiddleware(...)`).
4. **Tenant & Private Resource Isolation (`caseAccess.middleware.js`, `private-resource-boundary`)**:
   - Every `/api/v1/cases/:caseId/*` route verifies ObjectId validity, case existence, and direct ownership (`ownerId`) or accepted collaboration (`case_members`).
   - `chatPrivateResourceBoundary` and `voicePrivateResourceBoundary` prevent cross-user conversation/voice inspection.
   - Qdrant private document retrieval filters strictly by server-verified `owner_user_id` and `case_id`; browser filters are never trusted.
5. **Internal AI Microservice Boundary**:
   - FastAPI never handles end-user login or passwords.
   - Every internal call requires `X-AI-Service-Secret` (`hmac.compare_digest` / `verify_internal_secret`).
   - Voice WebSockets double-verify both `X-AI-Service-Secret` (server-to-server) and a short-lived HMAC-SHA256 `sessionToken` scoped to `sessionId:userId:expiresAt:caseId`.
   - `X-Legal-Corpus` is injected exclusively by Node.js, preventing client bypass of commercial corpus safeguards.
6. **Append-Only Security Auditing (`audit_logs`)**:
   - Auth events, case access denials, user role/status changes, and admin governance actions append structured records to `audit_logs`.

---

## 2. Role Permission Matrix (Verified Against `permission.config.js` & `featureAccess.js`)

| Feature / Capability | Citizen | Law Student | Lawyer | Admin | Implementation Status |
|---|:---:|:---:|:---:|:---:|---|
| Dashboard & Profile | Allowed | Allowed | Allowed | Allowed | Implemented |
| Ask Legal AI (RAG Chat) | Allowed | Allowed | Allowed | Allowed | Implemented |
| Situation-Based Case Research | Allowed | Allowed | Allowed | Allowed | Implemented |
| Voice-to-Voice Assistant | Allowed | Allowed | Allowed | Allowed | Implemented (`local_pcm_rag` / optional Gemini Live) |
| Document Upload & Deep Analysis | Denied | Allowed | Allowed | Allowed | Implemented |
| Case Workspace & Collaboration | Denied | Allowed | Allowed | Allowed | Implemented |
| Citizen Help Portal | Allowed | Denied | Allowed | Allowed | Preview / Static UI Module |
| Virtual Courtroom Simulation | Denied | Allowed | Allowed | Allowed | Preview / Simulated UI Module |
| Automated Legal Drafting Studio | Denied | Allowed | Allowed | Allowed | Preview / Template UI Module |
| Law Student Academy & MCQs | Denied | Allowed | Denied | Allowed | Preview / Static UI Module |
| Admin Users, Audit Logs & KB Panel | Denied | Denied | Denied | Allowed | Implemented |

---

## 3. Dual-Corpus Legal Compliance Safeguard

`LicenseSafeguardError` (HTTP `403` / CLI exit `2`) guarantees fail-closed protection:
- Non-commercial Kaggle datasets (`CC BY-NC-SA 4.0`) cannot be ingested or copied into `COMMERCIAL_ELIGIBLE` even if an administrator passes commercial flags.
- Commercial queries currently return `INSUFFICIENT_COMMERCIAL_EVIDENCE` rather than falling back to academic or unverified files.
- Secret values (`NVIDIA_API_KEY`, `AI_SERVICE_SECRET`, `JWT_SECRET`, `VOICE_SESSION_SECRET`) are strictly kept server-side in `.env` files excluded from version control and never exposed to client code.
