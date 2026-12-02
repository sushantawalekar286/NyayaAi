# Chapter 13 — Security, RBAC, and Data Governance

## 13.1 Six-Layer Defense-in-Depth Architecture

Nyaya AI safeguards confidential legal files and multi-role operations through six layered controls verified in `apps/server/src/app.js` and `apps/server/src/middleware/`:
1. **Edge Security**: `helmet` headers, strict `corsOriginValidator` with credential allowance limited to trusted frontend origins, `10mb` request body caps, and three-tier `express-rate-limit` throttling (`500` req/15m on `/api`, `30` req/15m on login/register, `5` req/15m on password resets).
2. **Authentication & Hashed Sessions**: Stateless `15m` HMAC JWTs paired with `30d` refresh tokens hashed with SHA-256 in MongoDB `sessions` (zero plaintext refresh token storage) and `12`-round `bcryptjs` password hashes. See [diagrams/authentication_sequence_diagram.md](diagrams/authentication_sequence_diagram.md).
3. **RBAC Enforcement**: Canonical role normalization (`Citizen`, `Law Student`, `Lawyer`, `Admin`) enforced both in React (`FeatureProtectedRoute`) and Express (`roleMiddleware`, `requirePermission`, `requireFeaturePermission`).
4. **Case Tenancy & Private Boundaries**: `verifyCaseAccess` checks direct ownership (`case.ownerId`) or accepted `case_members` membership before any `/api/v1/cases/:caseId/*` operation executes; `chatPrivateResourceBoundary` and `voicePrivateResourceBoundary` isolate private conversations and voice records; Qdrant `case_document_chunks` queries inject server-verified `owner_user_id` and `case_id` filters.
5. **Internal AI Boundary**: FastAPI refuses internal calls lacking matching `X-AI-Service-Secret` (`verify_internal_secret`) and locks corpus access to Node-injected `X-Legal-Corpus`.
6. **Immutable Audit Trail**: Security events, failed ownership checks, account status changes, and corpus operations append records to MongoDB `audit_logs`.

## 13.2 Canonical Role Permission Matrix

| Capability (`featureAccess.js` / `permission.config.js`) | Citizen | Law Student | Lawyer | Admin |
|---|:---:|:---:|:---:|:---:|
| Ask Legal AI & Situation Research | Allowed | Allowed | Allowed | Allowed |
| Voice-to-Voice Assistant | Allowed | Allowed | Allowed | Allowed |
| Document Analysis & Private Upload | Denied | Allowed | Allowed | Allowed |
| Case Workspace & Intelligence | Denied | Allowed | Allowed | Allowed |
| Citizen Help *(Preview UI)* | Allowed | Denied | Allowed | Allowed |
| Virtual Courtroom & Drafting *(Preview UI)* | Denied | Allowed | Allowed | Allowed |
| Law Academy *(Preview UI)* | Denied | Allowed | Denied | Allowed |
| Admin Users, Audit Logs & Dual-KB | Denied | Denied | Denied | Allowed |

## 13.3 Dual-Corpus Data & Licence Governance

To prevent licensing contamination between non-commercial academic datasets and future commercial products:
- `kaggle_sc_judgments` (`CC BY-NC-SA 4.0`) carries `licenseStatus = "NON_COMMERCIAL_ONLY"`, `commercialUseAllowed = false`, and `redistributionAllowed = false`.
- `indic_legal_qa` (`CC BY 4.0`) carries `authority_level = "SECONDARY_QA_REFERENCE_NOT_PRIMARY_AUTHORITY"` and requires legal review (`REVIEW_REQUIRED`) of UI/API attribution prior to commercial use.
- **Fail-Closed Exception (`LicenseSafeguardError`)**: Any CLI flag or admin API call attempting to write `NON_COMMERCIAL_ONLY` or unverified (`MISSING`) licence records into `COMMERCIAL_ELIGIBLE` raises HTTP `403` / exit code `2`, leaving `commercial_legal_*` empty (`0` vectors; `NOT_APPROVED`).
