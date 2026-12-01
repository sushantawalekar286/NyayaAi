# NYAYAI P0.17.1 — Role Permission Policy

## Status

**PASS — policy audit and report completed.** This phase is read-only except for this report. No permission policy, application code, route, user record, MongoDB data, or Qdrant data was changed.

The report proposes a consistent policy but does not authorize implementation. The current backend map conflicts with the product direction, feature permissions are not wired to most routes, and existing Admin ownership exceptions require explicit review before any role-based navigation rollout.

## 1. Actual role identifiers

The canonical `User.role` enum in [`User.js`](../apps/server/src/models/User.js) is:

| Product name | Canonical stored identifier |
|---|---|
| Citizen | `Citizen` |
| Student | `Law Student` |
| Advocate | `Lawyer` |
| Admin | `Admin` |

Public registration maps aliases such as `student`, `lawstudent`, and `advocate` to those canonical values and rejects public Admin registration in [`auth.controller.js`](../apps/server/src/controllers/auth.controller.js). No new roles or renamed roles are proposed.

`generateAccessToken` includes `userId`, `email`, and `role` in [`jwt.util.js`](../apps/server/src/utils/jwt.util.js). `authMiddleware` verifies the token and loads the current active user from MongoDB before attaching `req.user`; the role used for backend authorization is therefore the database user, not an untrusted request field. Login and refresh return the safe user object with the canonical role. The frontend [`AuthContext.jsx`](../apps/web/src/features/auth/AuthContext.jsx) stores that user on login/refresh and clears it on logout or refresh failure.

## 2. Existing permission architecture

[`permission.config.js`](../apps/server/src/middleware/permission.config.js) defines `ROLE_PERMISSIONS`; [`role.middleware.js`](../apps/server/src/middleware/role.middleware.js) defines `roleMiddleware` and `requirePermission`.

| Stored role | Existing configured permissions |
|---|---|
| `Citizen` | `view_own_profile`, `manage_own_cases`, `use_legal_chat`, `use_citizen_help`, `manage_own_documents` |
| `Law Student` | All Citizen permissions, plus `use_case_research`, `use_academy`, `use_virtual_courtroom` |
| `Lawyer` | All Citizen permissions, plus `use_case_research`, `use_document_analysis`, `use_case_workspace`, `use_legal_drafting` |
| `Admin` | All Citizen permissions, plus `use_case_research`, `use_academy`, `use_virtual_courtroom`, `use_document_analysis`, `use_case_workspace`, `use_legal_drafting`, `manage_users`, `manage_platform`, `view_platform_audit_logs` |

The configuration also defines lowercase aliases for some role names. `roleMiddleware` normalizes aliases such as `advocate`, `lawstudent`, and `administrator`, while `hasPermission` does a direct `ROLE_PERMISSIONS[role]` lookup and does not use that normalizer. The User schema currently constrains persisted values to canonical roles, but callers using noncanonical aliases would not receive equivalent permission lookup behavior.

### Permission classification

| Permission(s) | Audit classification |
|---|---|
| `use_legal_chat` | Existing and matches the stated all-role product direction. |
| `use_case_research` | Existing but Citizen is missing it. |
| `use_document_analysis` | Existing for Lawyer/Admin; missing for Student. |
| `use_case_workspace` | Existing for Lawyer/Admin; missing for Student. |
| `use_legal_drafting` | Existing for Lawyer/Admin; missing for Student. |
| `use_citizen_help` | Existing, but Student inherits it from the shared Citizen permission array, contrary to the intended Student policy. |
| `use_virtual_courtroom` | Existing for Student/Admin; missing for Lawyer. |
| `use_academy` | Existing for Student/Admin and matches the stated direction. |
| `manage_own_cases`, `manage_own_documents` | Existing for all roles; their scope relative to the Citizen-excluded Case Workshop and Document Analysis features needs a product decision. |
| `manage_users`, `manage_platform`, `view_platform_audit_logs` | Existing Admin permissions, but current Admin endpoints use an Admin role gate rather than enforcing these granular permissions. |
| Voice feature permission | Missing. Voice routes currently have no feature-level role permission. |
| `view_own_profile` | Existing, but profile routes currently enforce authentication/identity rather than this permission. There is no separate profile-update permission. |

### Enforcement and use

Repository search found no `requirePermission(...)` usage on application routes. `roleMiddleware(...)` is used on `/api/v1/admin/*` and `/api/v1/admin/legal/*`; feature routes generally apply `authMiddleware` and then resource-level checks. Thus `ROLE_PERMISSIONS` is a defined policy map, but it does not currently enforce feature access for most APIs.

## 3. Proposed role-feature matrix

The following is the proposed **Sidebar and frontend-route** policy. These two frontend outcomes should match; frontend hiding is not backend authorization.

| Feature | Citizen | Student (`Law Student`) | Lawyer | Admin |
|---|---|---|---|---|
| Ask Legal AI | **ALLOWED** | **ALLOWED** | **ALLOWED** | **ALLOWED** |
| Situation-Based Case Research | **ALLOWED** | **ALLOWED** | **ALLOWED** | **ALLOWED** |
| Document Analysis | **DENIED** | **ALLOWED** | **ALLOWED** | **ALLOWED** |
| Case Workshop | **DENIED** | **ALLOWED** | **ALLOWED** | **ALLOWED** |
| Voice-to-Voice | **NEEDS REVIEW** | **NEEDS REVIEW** | **ALLOWED** | **ALLOWED** for approved features |
| Citizen Help | **ALLOWED** | **DENIED** | **ALLOWED** | **ALLOWED** |
| Virtual Courtroom | **DENIED** | **ALLOWED** | **ALLOWED** | **ALLOWED** |
| Legal Drafting | **DENIED** | **ALLOWED** | **ALLOWED** | **ALLOWED** |
| Law Academy | **DENIED** | **ALLOWED** | **DENIED** | **ALLOWED** |
| Admin user/platform tools | **DENIED** | **DENIED** | **DENIED** | **ALLOWED**, permission-scoped |

Voice access for Citizen and Student is **NEEDS REVIEW** because the latest product direction explicitly lists Voice-to-Voice for Lawyer but does not explicitly approve or deny it for Citizen/Student. Until approved, the safe default is no navigation/API access for those roles. Admin access is still subject to the feature being approved and accurately labelled; Admin status is not a blanket right to read another user’s private resources.

`manage_own_cases` and `manage_own_documents` need separate definitions from Case Workshop and Document Analysis. If Citizens are intended to retain basic self-service case/document storage, those should be narrowly scoped capabilities and not silently treated as access to the full professional workspace or AI analysis.

### Current UI and route behavior

- [`Sidebar.jsx`](../apps/web/src/components/layout/Sidebar.jsx) renders the same ten main navigation items for every authenticated user. Only the Admin & Users link is role-conditioned (`user.role === 'Admin'`); Profile is shown to everyone.
- [`AppRoutes.jsx`](../apps/web/src/routes/AppRoutes.jsx) places all feature routes under authentication-only `ProtectedRoute`. Only `/admin` uses `RoleProtectedRoute` with `['Admin']`.
- `RoleProtectedRoute` uses exact role strings. An empty `allowedRoles` list is unrestricted. Unknown/missing roles do not receive a fail-closed feature policy because the ordinary feature routes do not use that guard.
- AuthContext refreshes the current user from the server and clears local user state on logout/refresh failure. Account-switch and role-specific mobile behavior were not runtime-tested in this read-only phase.
- The navigation group layout can retain active links and mobile behavior, but a future implementation should filter each group before rendering it so a group with no visible features is omitted.

## 4. Feature availability and implementation status

| Feature | Repository evidence | Status |
|---|---|---|
| Ask Legal AI | Chat pages and authenticated Node chat/SSE routes exist; project status notes live detailed provider generation is not verified. | **Implemented; live provider behavior NOT VERIFIED** |
| Situation-Based Case Research | Existing situation UI, Node gateway, FastAPI structured analysis, retrieval, and citation checks exist. Prior P0.16 live checks included a structured-output failure and zero-source partial results for two scenarios. | **Implemented; source-limited and not consistently live-verified** |
| Document Analysis | Document upload, extraction, classification, summary, FIR/notice/contract analysis, RAG, and comparison UI/API exist. | **Implemented; live provider integrations NOT VERIFIED** |
| Case Workshop | Case CRUD, memberships, evidence, timeline, parties, issues, precedents, and intelligence APIs exist. | **Implemented; AI/intelligence integration is partial or NOT VERIFIED** |
| Voice-to-Voice | Node/FastAPI session and turn paths exist; project status reports real browser speech recognition/playback not fully verified. | **Partially implemented; not fully verified** |
| Citizen Help | Page uses `MOCK_CITIZEN_CATEGORIES` and hard-coded helplines; no corresponding feature API was found. | **UI mock/static content; live service NOT IMPLEMENTED** |
| Virtual Courtroom | Page contains sample transcript/feedback and simulated responses; no corresponding backend route exists. | **UI-only simulation; backend/AI NOT IMPLEMENTED** |
| Legal Drafting | Page uses `MOCK_DRAFTING_TEMPLATES` and local form/copy/print behavior; no corresponding backend route exists. | **UI-only/template mock; backend generation NOT IMPLEMENTED** |
| Law Academy | Page uses mock subjects, MCQs, and progress values; no corresponding backend route exists. | **UI mock; backend learning/progress service NOT IMPLEMENTED** |
| Admin user management | User list/status/role/audit endpoints and Admin UI exist. | **Implemented; currently role-gated, not granular-permission-gated** |
| Admin legal-corpus management | Admin source, status, ingestion, retry, statistics, and sync routes exist. | **Implemented; corpus/provider operations require separate runtime verification** |

Mock/partial modules must not be presented as fully functional. If shown before their APIs are implemented and verified, label them as a demo/preview or disable the action using a consistent existing product pattern; do not imply that a real AI judge, legal-document generator, learning progress service, or live citizen-help backend exists.

## 5. Backend authorization analysis

All paths below are mounted below `/api/v1` in [`app.js`](../apps/server/src/app.js). “Current gate” distinguishes authentication and resource ownership from role/permission checks.

### Feature endpoints

| Endpoint(s) | Current gate and resource boundary | Recommended backend permission |
|---|---|---|
| `GET /chat/vector-status` | Authenticated; no feature-role permission. Operational diagnostic, not a user conversation. | Admin-only `view_platform_health` (new) or remove from the user-facing API; do not expose operational details to every authenticated user. |
| `GET/POST /chat/conversations`; `GET/PATCH/DELETE /chat/conversations/:convId`; `POST /chat/conversations/:convId/messages`; `POST /chat/conversations/:convId/stop`; `POST /chat/conversations/:convId/messages/:messageId/regenerate` | Router requires authentication. Lists are filtered to the caller. By-ID operations check conversation ownership, but controllers permit `Admin` to bypass that ownership check. Linking a conversation to a case also has an Admin non-member exception. | `use_legal_chat` for every endpoint; keep creator ownership and case membership. Remove broad Admin data-access bypass; any support access needs a separate approved, audited, scoped permission. |
| `POST /research/assistant`, `POST /research/synthesize`, `POST /research/situation` | Authenticated only; no role permission or user-resource ownership check. Research is corpus-based. | `use_case_research`. No document/case ownership filter is needed for public corpus research; any private case context must retain server-derived ownership checks. |
| `GET /judgments/search`, `POST /judgments/semantic-search`, `POST /judgments/precedent-finder`, `GET /judgments/by-statute`, `POST /judgments/compare`, `GET /judgments/:id/summary`, `GET /judgments/:id` | Authenticated only; global judgment corpus. No feature-role permission. | `use_case_research`. |
| `GET /legal/sources[/:id]`, `GET /legal/provisions[/:id]`, `GET /legal/judgments[/:id]` | Authenticated only; global legal corpus. No feature-role permission. | `use_case_research`. |
| `POST /documents/upload`, `GET /documents`, `GET /documents/ocr-status`, `GET /documents/:docId`, `GET /documents/:docId/download`, `GET /documents/:docId/download-url`, `DELETE /documents/:docId` | Router requires authentication. Upload owner is set from `req.user`; list is owner-filtered. Direct document access generally checks owner or accepted case membership. Whether basic storage remains available to Citizens is unresolved. | `manage_own_documents` for approved self-service storage operations; separately gate any analysis operation with `use_document_analysis`. Citizen access to storage must be an explicit policy decision. |
| `POST /documents/:docId/process`, `GET /processing-status`, `GET /extraction`, `POST /classify`, `GET /classification`, `GET /metadata`, `POST /summarize`, `GET /summary`, `GET /summary/status`, `POST /summary/retry`, `POST /fir-analysis`, `GET /fir-analysis`, `GET /fir-analysis/status`, `POST /fir-analysis/retry`, `POST /legal-notice-analysis`, `GET /legal-notice-analysis`, `GET /legal-notice-analysis/status`, `POST /legal-notice-analysis/retry`, `POST /contract-analysis`, `GET /contract-analysis`, `GET /contract-analysis/status`, `POST /contract-analysis/retry`, `POST /index`, `GET /indexing-status` | Router requires authentication; document handlers use document access checks. No feature-role permission is applied. `verifyDocAccess` permits owner, case owner, or accepted case member; it returns membership permissions, but direct document handlers commonly test access existence rather than the member’s `view_documents` permission. | `use_document_analysis` plus document ownership and applicable case membership permission. Enforce `view_documents` for reads and a server-side write/analysis permission for mutations; do not trust client-supplied owner or case identifiers. |
| `/documents/chat/sessions[/:sessionId]` and `/documents/chat/sessions/:sessionId/messages` (create/list/get/delete/send/read) | Authenticated; sessions are owner-filtered/owner-checked, and source documents use `verifyDocAccess`. The case-member permission gap above needs review. | `use_document_analysis` or a separately approved `use_document_chat`, plus session ownership and document/case permission checks. |
| `/documents/comparisons` and `/documents/comparisons/:comparisonId[/status|/retry]` (create/list/get/status/retry/delete) | Authenticated; comparisons are owner-filtered/owner-checked; source documents use `verifyDocAccess`. | `use_document_analysis`, plus comparison ownership and document/case permission checks. |
| `POST/GET /cases` | Authenticated. Create derives `ownerId` from `req.user`; list filters to owned or accepted-member cases. There is no global role permission. | `use_case_workspace` for the Case Workshop. Define whether Citizen `manage_own_cases` is a separate restricted service before denying it; do not let it silently grant the full workshop. |
| `GET/PUT/DELETE /cases/:caseId` | Authenticated; `verifyCaseAccess` requires owner or accepted member; delete additionally requires owner. No global role permission. | `use_case_workspace` plus existing case access/owner rules. |
| `/cases/:caseId/members[/:memberId]` | Authenticated; case access. Membership writes require existing per-case `invite_members`; deletion/updates have the same per-case permission. | `use_case_workspace` plus `invite_members` and case ownership/membership. |
| `/cases/:caseId/documents[/upload-intent]` | Authenticated; case access. Reads require per-case `view_documents`; upload-intent/write operations require `manage_documents`. | `use_case_workspace` plus the existing per-case `view_documents`/`manage_documents` checks. |
| `/cases/:caseId/evidence[/:evidenceId]` | Authenticated; case access. Writes require `manage_evidence`; reads use case access. | `use_case_workspace` plus `manage_evidence` for writes and case ownership/membership for reads. |
| `/cases/:caseId/timeline[/:eventId[/verify]]`, `/parties[/:partyId[/verify]]`, `/issues[/:issueId[/verify]]` | Authenticated; case access. Mutations/verification require per-case `edit_strategy`; reads require case access. | `use_case_workspace` plus existing per-case `edit_strategy` for writes and verification. |
| `/cases/:caseId/intelligence[/status|/history|/reports/:reportId|/versions/:version|/retry]` and `/cases/:caseId/intelligence/generate` | Authenticated; case access. Generate/retry require `edit_strategy`; reads require case access. | `use_case_workspace` plus `edit_strategy` for generation/retry and case ownership/membership for reads. |
| `/cases/:caseId/precedents[/:precedentId]` | Authenticated; case access. Attach/update/delete require `edit_strategy`; reads require case access. | `use_case_workspace` plus `edit_strategy` for writes and case ownership/membership for reads. |
| `POST /voice/sessions`, `GET /voice/sessions`, `GET /voice/sessions/:sessionId`, `POST /voice/sessions/:sessionId/turns`, `/transcribe`, `/interrupt`, `/end`, `GET /voice/sessions/:sessionId/transcript` | Router requires authentication. Session list is filtered to the caller; by-ID operations check session ownership, but controllers permit `Admin` to bypass ownership. Case attachment also has an Admin non-member exception. | New `use_voice_to_voice` (or approved canonical equivalent) plus session ownership. Remove broad Admin bypass; any support access needs a separate, audited permission. |
| `/citizen-help`, `/courtroom`, `/drafting`, `/academy` | Frontend routes only; no corresponding feature API was found. All are currently under authentication-only frontend routing. | No backend permission can protect a nonexistent API. Route/menu policy still applies; mock pages must be labelled or disabled. |

### Admin, profile, authentication, and health endpoints

| Endpoint(s) | Current gate | Recommended permission |
|---|---|---|
| `GET /admin/users`, `GET /admin/users/:userId`, `PATCH/PUT /admin/users/:userId/status`, `PATCH /admin/users/:userId/role` | `authMiddleware` + `roleMiddleware(['Admin'])`; no `requirePermission`. User controller removes password/reset hashes from responses. | Keep Admin role boundary and additionally require `manage_users`. Preserve protected role-change and account-status audit controls. |
| `GET /admin/audit-logs` | `authMiddleware` + Admin role. | `view_platform_audit_logs`. |
| `GET /admin/legal/sources[/:id]`, `GET /admin/legal/status`, `GET /admin/legal/statistics`, `POST /admin/legal/ingest`, `/retry`, `/sync-db` | `authMiddleware` + Admin role. | `manage_platform` for corpus administration; consider separate read/manage corpus permissions if least-privilege separation is desired. |
| `GET /users/me`, `GET /users/profile`, `PATCH /users/me`, `PUT /users/profile` | Authentication; controller operates on current `req.user`. | `view_own_profile` for reads; define `update_own_profile` or explicitly document why the same permission covers updates. |
| `POST /auth/register`, `/login`, `/refresh`, `/logout`, `/forgot-password`, `/reset-password`; `GET /auth/me`; `POST /auth/logout-all` | Public session-establishment/reset routes are rate-limited as configured; `/auth/me` and logout-all authenticate. Registration prevents public Admin creation. | Authentication/session controls, not feature permissions. Preserve the existing server-derived role and token behavior. |
| `GET /health` | Public liveness response. | Public basic liveness may remain. |
| `GET /health/database`, `GET /health/ai` | Public today; responses include database/AI service status and service details. | Restrict operational detail with new `view_platform_health` (Admin/operations only), or reduce public responses to non-sensitive availability indicators. |

## 6. Resource ownership and Admin boundary

- Case data is restricted to the owner or an accepted `CaseMember`. Case-specific operations enforce `view_documents`, `manage_documents`, `manage_evidence`, `invite_members`, and `edit_strategy` where configured. Case ownership is derived server-side.
- Document uploads derive owner identity from `req.user`. Document reads/operations check document owner or case ownership/accepted membership. **Needs review:** `verifyDocAccess` returns a case member’s permissions, but document-by-ID paths commonly accept any returned access without checking the relevant membership permission; this may bypass the stricter `/cases/:caseId/documents` `view_documents` gate.
- Chat lists are creator-filtered, but several by-ID conversation operations authorize `conversation.userId === req.user._id || req.user.role === 'Admin'`. This allows Admin access to another user’s conversation by identifier, beyond ordinary `manage_users` and without a separate audited support permission.
- Voice session lists are caller-filtered, but session-by-ID operations similarly authorize owner **or Admin**. Admin should not inherit unrestricted access to private voice transcripts or turns.
- Case access middleware does not grant Admin a general case-owner bypass; retain that boundary.
- Global legal research/judgment corpus records have no per-user owner. Authorization should be feature-permission based, not user-supplied tenant filtering.
- Case-member permissions and global user-role permissions are separate layers and must both be retained where applicable.

## 7. Recommended permission model and frontend behavior

Use the existing canonical `ROLE_PERMISSIONS` map as the single server-side role-to-permission policy, after policy approval:

1. Keep the four canonical stored roles unchanged.
2. Recompose role permissions so Student does not inherit Citizen Help by accident; add Student’s approved document-analysis, case-workspace, and drafting permissions; add Citizen’s case-research permission; add Lawyer’s virtual-courtroom permission.
3. Keep `use_legal_chat`, `use_academy`, and the approved existing permissions where they match the matrix.
4. Define a canonical voice permission (`use_voice_to_voice`) only after Citizen/Student voice access is decided. Add it explicitly to approved roles.
5. Separate `manage_own_documents` from `use_document_analysis` and `manage_own_cases` from `use_case_workspace`. Decide whether Citizens retain limited storage/case self-service, and scope those endpoints independently.
6. Apply permission middleware on every corresponding API route. Keep ownership, membership, case-level permissions, and server-derived tenant filters as additional checks.
7. Retain the Admin role boundary for admin route groups, and enforce `manage_users`, `view_platform_audit_logs`, and `manage_platform` per endpoint. Do not equate Admin with access to another person’s legal matter, chat, or voice history.
8. For any legitimate support exception, define an explicit narrowly scoped permission, purpose, audit trail, and review process. Do not reuse `manage_users` or `manage_platform` as a broad private-data bypass.
9. Return effective allowed feature permissions from a server-authenticated user response for Sidebar and route guards, or use another single-source mechanism approved by the project. Do not independently recreate role-to-feature policy in multiple frontend components.
10. Filter navigation groups before rendering; unknown/missing roles or permissions fail closed. Route guards provide UX only; Node APIs remain authoritative. Ensure active/mobile navigation uses the same filtered entries.
11. Do not market mock/partial pages as live. Use an existing approved disabled/preview state or obtain a product decision before exposing unfinished modules as functional.

## 8. Migration and compatibility risks

- Do not rename or migrate the persisted role values. Update policy for canonical values and retain deliberate alias compatibility only where required.
- Role-map changes apply immediately to all users of that role; no user records need to change, but access can change on the next authorized request.
- `manage_own_cases` and `manage_own_documents` currently apply to all roles. Removing or narrowing them may affect existing user workflows and owned records. Preserve data and define a compatibility boundary before enforcement.
- Adding route-level permissions will cause existing authenticated clients with now-denied roles to receive 403 responses. Inventory clients, update UI first/alongside, and preserve stable error envelopes.
- Admin’s current Chat/Voice ownership bypass may be relied upon operationally. Removing it changes access; replacing it requires an explicitly approved and audited support policy, not a silent fallback.
- Document case-member access needs reconciliation with existing `CaseMember.permissions`, especially direct document ID routes and document chat/comparison inputs.
- If permissions are included in the auth response, compute them server-side from the authoritative current database role. Account switching, refresh, role changes, and logout must not retain stale permissions.
- Mock/partial feature routes exist even where no backend API exists. A frontend route hidden from navigation remains directly reachable unless a route guard or explicit disabled state is used; neither substitutes for API authorization once APIs are added.

## 9. Recommended implementation order

1. **Approve policy decisions:** Voice for Citizen/Student; Citizen self-service case/document storage; status/presentation of mock features; whether any audited Admin support access is required.
2. **Finalize permission names and role sets:** resolve the conflicts above without changing stored role identifiers.
3. **Map endpoint permissions and resource rules:** add feature permissions alongside—not instead of—case/document/session ownership; close the document case-member permission gap and remove or narrowly authorize Admin ownership bypasses.
4. **Add backend authorization tests first:** one fixture per canonical role plus unknown/missing role; verify allowed/denied endpoints, owner/member boundaries, Admin boundaries, and direct API calls.
5. **Expose authoritative capabilities to the frontend:** use server-derived permissions; fail closed for absent/unknown roles; add route guards and the centralized Sidebar filter.
6. **Run role-specific UI tests:** login/refresh, account switch/logout, direct URL, mobile drawer, active routes, and preservation of Legal Chat and Case Research links.
7. **Verify unfinished-feature labels and regressions:** distinguish live from mock/partial; run existing Chat, Case Research, Voice, server, and frontend checks; update API/product documentation.
8. **Roll out compatibly:** communicate 403 behavior changes, monitor authorization denials, and preserve existing user data and resource ownership.

## 10. Scope and verification

This phase made no API requests, account changes, database writes, Qdrant calls, or application edits. Verification consisted of static source inspection of role/schema/auth files, the permission map and middleware, frontend context/sidebar/routes, feature status, and backend route/controller ownership patterns. No role-specific runtime tests were run in this policy-only phase.

The worktree already contained numerous unrelated dirty/untracked files, including `apps/server/src/app.js` and protected feature files. They were not changed. The only file created for P0.17.1 is this report.
