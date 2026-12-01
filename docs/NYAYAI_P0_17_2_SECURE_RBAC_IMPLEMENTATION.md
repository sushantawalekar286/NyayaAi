# NYAYAI P0.17.2 — Secure RBAC Implementation

## Final status: BLOCKED

**No application implementation was started.** The required backend-first authorization work conflicts with the explicit Legal Chat and Voice protections. The policy also does not settle whether Citizens retain the existing basic own-case and own-document APIs when denied the broader Case Workshop and Document Analysis features. Changing these access boundaries without approval could expose or unexpectedly deny access to sensitive legal records.

This report is the requested stop/decision report. It summarizes the P0.17.1 audit, the new P0.17.2 product baseline, the protected-code conflicts, and the approvals needed to proceed.

## 1. Initial findings from P0.17.1

The full static audit is in [`NYAYAI_P0_17_1_ROLE_PERMISSION_POLICY.md`](./NYAYAI_P0_17_1_ROLE_PERMISSION_POLICY.md). The relevant findings remain:

- Canonical stored roles are `Citizen`, `Law Student`, `Lawyer`, and `Admin`; registration aliases map to those values.
- `ROLE_PERMISSIONS` is defined, but `requirePermission(...)` is not applied on feature routes. Most feature APIs enforce authentication, then resource ownership or case membership.
- Existing permissions conflict with the current P0.17.2 product baseline: Citizen lacks `use_case_research`; Student lacks document-analysis, case-workspace, and drafting permissions but inherits Citizen Help; Lawyer lacks virtual-courtroom permission.
- Chat and Voice controllers allow Admin to bypass the owner check for certain by-ID conversation/session operations.
- Direct document access may accept an accepted case member without checking that member’s `view_documents` permission.
- Main application routes are authentication-protected, but feature-specific route guards are absent. The Admin page is the only explicit frontend role-guarded route.

## 2. Canonical roles and requested product matrix

The P0.17.2 matrix explicitly resolves the earlier Voice ambiguity: Voice-to-Voice is intended for all four canonical roles, even though its implementation is paused and must not be modified.

| Feature | Citizen | Student (`Law Student`) | Lawyer | Admin |
|---|---|---|---|---|
| Ask Legal AI | ALLOWED | ALLOWED | ALLOWED | ALLOWED |
| Situation-Based Case Research | ALLOWED | ALLOWED | ALLOWED | ALLOWED |
| Document Analysis | DENIED | ALLOWED | ALLOWED | ALLOWED |
| Case Workshop | DENIED | ALLOWED | ALLOWED | ALLOWED |
| Voice-to-Voice | ALLOWED | ALLOWED | ALLOWED | ALLOWED |
| Citizen Help | ALLOWED | DENIED | ALLOWED | ALLOWED |
| Virtual Courtroom | DENIED | ALLOWED | ALLOWED | ALLOWED |
| Legal Drafting | DENIED | ALLOWED | ALLOWED | ALLOWED |
| Law Academy | DENIED | ALLOWED | DENIED | ALLOWED |
| Admin Dashboard and operations | DENIED | DENIED | DENIED | ALLOWED, explicitly permission-scoped |

This is the product-access baseline, not a grant of access to another user’s private resources. In particular, Lawyer/Admin role membership must not replace document ownership, conversation ownership, or case membership checks.

## 3. Permission reconciliation required

The current configured map in [`permission.config.js`](../apps/server/src/middleware/permission.config.js) would need these changes to match the matrix:

| Permission | Required policy change |
|---|---|
| `use_case_research` | Add to Citizen. |
| `use_document_analysis` | Add to Law Student; retain for Lawyer/Admin. |
| `use_case_workspace` | Add to Law Student; retain for Lawyer/Admin. |
| `use_legal_drafting` | Add to Law Student; retain for Lawyer/Admin. |
| `use_citizen_help` | Remove from Law Student without accidentally removing the intended Lawyer/Admin access. |
| `use_virtual_courtroom` | Add to Lawyer; retain for Student/Admin. |
| Voice permission | No current feature permission exists. Define one and grant it to all four roles only if the Voice protection permits authorization-only changes. |
| `manage_own_cases`, `manage_own_documents` | Define separately from Case Workshop and Document Analysis before changing Citizen access to existing records or self-service operations. |
| Admin permissions | Keep separate `manage_users`, `manage_platform`, and `view_platform_audit_logs` controls; do not make Admin a private-resource owner. |

`roleMiddleware` normalizes more aliases than `hasPermission` supports directly. Stored schema values are canonical today, but permission lookup should fail closed and use a consistent canonicalization policy before legacy aliases are relied on.

## 4. Backend routes and authorization scope

All routes below are mounted below `/api/v1` by [`app.js`](../apps/server/src/app.js). Existing feature route files were inspected; no routes were modified.

| Route family | Current protection | Required authorization before implementation can be considered complete |
|---|---|---|
| `/chat/*` — vector status, conversation CRUD, messages, stop, regenerate | `authMiddleware`; creator filtering/ownership checks in controllers; Admin can bypass ownership on by-ID operations | `use_legal_chat` plus strict conversation ownership and case membership. Remove the Admin bypass or obtain explicit approval for a separate, narrowly scoped and audited support permission. |
| `/research/*`, `/judgments/*`, `/legal/{sources,provisions,judgments}*` | `authMiddleware`; global legal corpus, no feature permission | `use_case_research`; no client-supplied tenant filters. Private case context, if introduced, must use server-authorized case access. |
| `/documents/*` — upload/list/read/download/delete, processing, extraction, classification, summary, FIR/notice/contract analysis, indexing, document chat and comparisons | `authMiddleware`; owner or case access checks in controllers; no feature permission | Separate basic `manage_own_documents` from `use_document_analysis`; enforce feature permission, document ownership, and applicable case-member document permissions on every direct and indirect access path. |
| `/cases/*` — CRUD, members, documents, evidence, timeline, parties, issues, intelligence, precedents | `authMiddleware`; case owner/accepted-member checks and per-case permissions on scoped operations; no global feature permission on the route group | `use_case_workspace` plus existing case ownership, membership, and per-case permissions. Resolve the Citizen own-case boundary first. |
| `/voice/sessions*` — create/list/read/turn/transcribe/interrupt/end/transcript | `authMiddleware`; session owner checks; Admin can bypass ownership on by-ID operations | New Voice feature permission for each role in the product matrix, plus session owner and case membership checks. Remove the Admin bypass or use a separately approved audited support permission. |
| `/citizen-help`, `/courtroom`, `/drafting`, `/academy` | Frontend routes only; no matching feature APIs found | Frontend visibility/route guards only until APIs exist; mock/paused features must not be presented as fully functional. |
| `/admin/users*`, `/admin/audit-logs` | `authMiddleware` plus `roleMiddleware(['Admin'])`; granular permission middleware is not applied | Keep Admin boundary; enforce `manage_users` for user operations and `view_platform_audit_logs` for audit logs. |
| `/admin/legal/*` | `authMiddleware` plus Admin role middleware | Keep Admin boundary and require `manage_platform` for approved corpus-management operations. |
| `/users/me`, `/users/profile` | Authentication; current-user record | Preserve self-only access; define an explicit update permission if role-permission enforcement is required for profile updates. |
| `/health/database`, `/health/ai` | Public today | Restrict detailed operational information or reduce responses to public-safe availability status. |

Existing case membership and document ownership checks must remain additional controls, not be replaced by role permissions. The direct-document access path needs its case-member permission behavior reconciled with `view_documents`.

## 5. Protected-module conflict and exact blockers

### A. Legal Chat

The P0.17.2 requirement that **every protected feature API** enforce its feature permission and that Admin not bypass ownership requires changes in Chat authorization:

- [`chat.routes.js`](../apps/server/src/routes/chat.routes.js) currently applies only `authMiddleware`; adding the required `use_legal_chat` route gate would modify a protected Chat route.
- [`chat.controller.js`](../apps/server/src/controllers/chat.controller.js) explicitly allows Admin to read, update, delete, or post to another user’s conversation by ID. Closing this access requires changing a protected Chat controller.
- A route-mount wrapper in `app.js` would still change the shared Chat route dependency, and `app.js` is already dirty. It is not a safe workaround for the explicit stop condition.

P0.17.2 says not to modify Chat routes/controllers or shared Chat dependencies and to stop if RBAC requires such a change. That condition is met.

### B. Voice-to-Voice

The matrix now explicitly grants Voice-to-Voice to all roles, but:

- [`voice.routes.js`](../apps/server/src/routes/voice.routes.js) currently has authentication only; adding a feature-permission gate changes the protected Voice route.
- [`voice.controller.js`](../apps/server/src/controllers/voice.controller.js) gives Admin a by-ID ownership bypass for other users’ sessions. Removing it changes the paused Voice implementation.
- P0.17.2 says Voice is paused and must not be modified.

Therefore, Voice permission enforcement and the Admin ownership fix cannot be completed under the current protection rules.

### C. Sensitive self-service boundary

The product matrix denies Citizens the full Document Analysis and Case Workshop features, while the existing permission map grants every role `manage_own_documents` and `manage_own_cases`. The matrix does not say whether Citizens retain limited storage/case self-service separate from those features. Enforcing a blanket denial on `/documents/*` or `/cases/*` could unexpectedly deny access to existing private legal records; allowing all endpoints would grant more than the stated feature policy.

**Approval needed:** explicitly define which own-document and own-case operations remain available to Citizens and whether those are separate from the named feature entitlements. No existing records should be migrated or deleted.

## 6. Existing authorization tests reviewed

The test files were inspected, not run:

- [`auth.test.js`](../apps/server/tests/auth.test.js) covers canonical registration roles, rejection of public Admin registration/invalid roles, and Admin user-management access.
- [`chat.test.js`](../apps/server/tests/chat.test.js) covers unauthenticated access, cross-user case-link rejection, and one non-Admin cross-user conversation denial. It does not test an Admin attempting to access another user’s conversation.
- [`voice.test.js`](../apps/server/tests/voice.test.js) covers unauthenticated access, case-link denial, and a stranger’s session denial. It does not test Admin access to another user’s session.
- [`document-upload.test.js`](../apps/server/tests/document-upload.test.js) and [`document-security-audit.test.js`](../apps/server/tests/document-security-audit.test.js) cover forged owner IDs and cross-user document metadata/download access. The reviewed matches did not show a test proving a case member without `view_documents` is denied through direct document-ID access.
- Case security and case-intelligence tests cover owner/member boundaries, but the reviewed suite does not establish a role-by-feature permission matrix for all four roles.

No P0.17.2 authorization tests, browser tests, or API tests were run because the mandatory stop condition applies before implementation. Existing test presence is not reported as a passing P0.17.2 result.

## 7. Files changed, database, and protected-module verification

**Files changed for P0.17.2:** this report only:

- [`NYAYAI_P0_17_2_SECURE_RBAC_IMPLEMENTATION.md`](./NYAYAI_P0_17_2_SECURE_RBAC_IMPLEMENTATION.md)

No application files were modified. `apps/server/src/app.js` was already dirty and remains untouched. Legal Chat, Voice, auth/JWT behavior, the existing Case Research analysis, MongoDB, Qdrant, and NVIDIA configuration were not changed. No database or vector operations were performed. No commit or push was made.

## 8. Required approval before proceeding

1. **Legal Chat exception:** authorize the minimum route-level `use_legal_chat` enforcement in `chat.routes.js` and controller changes needed to remove Admin’s private-conversation ownership bypass, or revise the task so Chat authorization/ownership behavior remains untouched. The latter leaves the requirement that every feature API be permission-gated unmet.
2. **Voice exception:** authorize permission-only changes to `voice.routes.js` and the ownership checks in `voice.controller.js` despite the Voice pause, or explicitly defer Voice API enforcement and accept that P0.17.2 cannot meet its all-feature authorization requirement.
3. **Citizen data boundary:** decide whether `manage_own_documents` and `manage_own_cases` remain as separate restricted self-service permissions or are denied along with Document Analysis and Case Workshop. Specify the allowed endpoint operations if retained.
4. **Support access:** the stated default is no Admin access to another user’s private Chat/Voice resources. If exceptional support access is desired, approve a distinct permission, purpose limitation, and audit requirements; do not retain the current implicit Admin bypass.

**Final result: BLOCKED — no protected or sensitive access policy was silently changed. Awaiting approval before any implementation.**
