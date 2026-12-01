# NYAYAI P0.17.3 — RBAC Security Boundary Resolution

## Final status: PARTIALLY RESOLVED

The policy boundaries and implementation options are defined below. No application code, route, permission, user record, MongoDB data, or Qdrant data was changed. The report is the only file created for this phase.

Implementation is not authorized by this report. Approval is still needed for the exact Citizen self-service case/document operations and for any future change to the already-dirty application route-registration file. Voice remains paused and untouched.

## 1. P0.17.2 blocker analysis

The P0.17.2 report identified three blockers:

1. Chat routes have authentication but no feature permission. Chat controller operations also allow `Admin` to bypass conversation ownership for several by-ID operations and to bypass case membership when linking a conversation to a case.
2. Voice routes have authentication but no feature permission. Voice controller operations similarly allow `Admin` to bypass session ownership and case membership. Voice is explicitly paused and protected.
3. The feature policy denies Citizens the professional Case Workshop and Document Analysis features, but existing `manage_own_cases` and `manage_own_documents` permissions apply to all roles. Blanket route-group denial could remove legitimate own-resource access; leaving every endpoint open would fail to deny the professional feature.

Canonical roles remain `Citizen`, `Law Student`, `Lawyer`, and `Admin`. `requirePermission` exists but is not applied to the feature routes. The main Express app applies security, CORS, rate limiting, and body parsing before mounting routers; it has no global authentication or feature-authorization middleware. Chat and Voice routers each apply `authMiddleware` internally.

In the current [`app.js`](../apps/server/src/app.js#L118), Chat is mounted at `/api/v1/chat` and Voice at `/api/v1/voice` after the global middleware. These are the only Chat/Voice route mounts found. An authorization layer registered before those mounts would run before their route handlers. A layer registered after them would not protect requests handled by those routers.

## 2. Chat and Voice authorization options

| Option | Security and compatibility | Risks and files affected | Assessment |
|---|---|---|---|
| **1. External Express boundary; leave Chat/Voice files untouched** | A new fail-closed middleware/router can be mounted in `app.js` before the existing Chat and Voice routers. It can call the existing authentication and permission middleware; check conversation/session ownership; validate case membership for case-linked requests; and deny Admin access unless Admin is the resource owner. Existing Chat/Voice request handlers and streaming behavior need not change. | Requires changing `app.js` and adding new boundary middleware/tests. `app.js` is already dirty, so the current change prohibition means this option cannot be implemented without explicit approval. The existing routers will authenticate again, causing duplicate auth work. Every method/path—including nested message, stop, regenerate, transcript, upload, and future routes—must be mapped or denied by default. Create requests require checking case IDs in the parsed body. | **Technically feasible, conditionally.** Best no-touch option for Chat/Voice only if `app.js` integration is explicitly approved and exhaustive route-coverage tests are required. |
| **2. Minimal changes inside protected modules** | Add feature permission gates to the Chat and Voice routers and remove Admin ownership/case-membership bypasses in their controllers. This puts checks beside the routes and resource lookups, reducing duplicated guards and route-inventory drift. | Modifies protected `chat.routes.js`/`chat.controller.js` and paused `voice.routes.js`/`voice.controller.js`; each change requires explicit approval. The Voice pause remains a blocker even for authorization-only changes. | **Not permitted under current instructions.** Do not proceed without explicit exceptions for each protected module. |
| **3. External gateway/proxy or defer enforcement** | A gateway could enforce a coarse feature boundary while leaving application handlers unchanged. Deferring Chat/Voice RBAC preserves current behavior with no changes to those modules. | No authorization gateway is currently documented. A gateway cannot safely enforce ownership/case membership from role alone; it would need trusted identity and resource checks. If Node remains reachable directly, clients can bypass the gateway. A new gateway/private network boundary changes deployment architecture. Deferral leaves the required backend feature and Admin-ownership protections incomplete. | **Not recommended as a workaround.** Use only after an architecture decision guarantees Node is not directly reachable and defines authoritative resource checks; otherwise defer Chat/Voice RBAC and report the gap. |

### Can an external layer enforce the required checks?

**Yes, conditionally.** The app’s route registration order permits a wrapper to authenticate and authorize before forwarding to the existing routers. The request body is parsed before the route mounts, so case IDs supplied during creation can be inspected. Existing `authMiddleware` reloads the active user from MongoDB, and existing case-access logic can establish owner/accepted-member status.

This is safe only if the wrapper:

- Fails closed for unknown paths/methods and covers every existing route, including operational routes such as `/chat/vector-status`.
- Uses the database-authenticated identity, never a client-supplied user/owner ID.
- Checks the persisted conversation/session owner for by-ID operations; Admin role alone must not satisfy ownership.
- Checks accepted case membership and relevant case permissions whenever a resource is case-linked.
- Checks ownership before allowing any request to reach the existing Admin-bypass branches.
- Has tests proving all route/method paths pass the boundary and that a newly added route cannot silently bypass it.
- Is mounted before the protected routers and does not interfere with Chat SSE or Voice multipart/audio handling.

The existence of middleware in `app.js` does not itself protect these features: current global middleware is security headers, CORS, logging, rate limiting, and body parsing—not authentication or authorization.

## 3. Citizen feature access versus private-resource access

Feature entitlement and resource access are separate decisions. Denying a Citizen the professional Case Workshop or Document Analysis UI must not automatically deny access to the Citizen’s own permitted case records or documents. Conversely, owning a record must not grant access to professional AI analysis or strategy-generation functions.

| Resource/operation | Feature permission | Ownership / membership boundary | Proposed policy and current concern |
|---|---|---|---|
| Case Workshop UI and professional case work | `use_case_workspace` | Existing case owner or accepted `CaseMember`; retain per-case permissions such as `edit_strategy` and `invite_members`. | Deny Citizen access to the professional feature; allow Student, Lawyer, and Admin. Admin role must not bypass case ownership/membership. |
| Basic own-case records (`POST/GET /cases`, `GET/PUT/DELETE /cases/:caseId`) | Keep separate from `use_case_workspace`; use `manage_own_cases` if Citizen self-service is approved. | Derive owner from `req.user`; retain owner/accepted-member checks; deletion remains owner-only. | Preserve existing own-resource behavior pending an explicit operation-level decision. These endpoints currently share the `/cases` router with Case Workshop operations, so a blanket `router.use(requirePermission('use_case_workspace'))` would conflate the two policies. |
| Case subresources: members, case documents, evidence, timeline, parties, issues, intelligence, precedents | Professional operations should require `use_case_workspace` in addition to the existing per-case permission. Read-only self-service exceptions, if any, need explicit policy. | Owner or accepted member, plus `view_documents`, `manage_documents`, `manage_evidence`, `invite_members`, or `edit_strategy` as applicable. | Some case resource access may be legitimate for Citizens, but the exact subresource/read/write operations to retain are **NEEDS APPROVAL**. Do not remove current access in this phase. |
| Basic document storage: upload/list/read/download/delete | Keep separate from `use_document_analysis`; use `manage_own_documents` if Citizen storage is approved. | Owner-only unless a case-linked document is accessed by a case owner or accepted member with the relevant `view_documents`/`manage_documents` permission. Apply the same rule to download URLs and downloads. | Citizen access to own permitted documents should remain possible through an approved self-service surface. Existing direct document handlers may accept case membership without verifying `view_documents`; this must be resolved before treating the boundary as secure. |
| Document processing and analysis: extraction, classification, summaries, FIR/notice/contract analysis, indexing, document chat and comparisons | `use_document_analysis` | Verify each source document’s owner or case membership and the applicable case-level document permission. | Deny Citizen feature use; allow Student, Lawyer, and Admin. Resource ownership alone does not grant analysis entitlement. |
| Case-linked Chat/Voice | `use_legal_chat` or the approved Voice permission | Require the caller to own the conversation/session and satisfy accepted case membership/permission checks if linked to a case. | Admin role is not ownership. Current controller Admin bypasses conflict with this policy. |

The existing route design makes feature/resource separation inseparable at the **router-group** level, not impossible at the endpoint level: basic case CRUD and professional subresources share `/cases`; document storage and AI analysis share `/documents`. Authorization must be mapped per endpoint/operation, not applied as a blanket denial to either router. The existing `manage_own_cases` and `manage_own_documents` permissions are the appropriate separate concepts, subject to approval of their exact scope.

## 4. Admin access to private resources

**Recommendation: no default Admin access to private user content.**

- Admin may use explicitly approved operational and administrative functions, each guarded by its own permission (`manage_users`, `manage_platform`, `view_platform_audit_logs`, or a separately approved operational permission).
- Admin may not read or modify another user’s case contents, documents, conversations, Voice sessions, transcripts, or legal work product merely because the role is `Admin`.
- Ordinary owner and accepted-case-member rules apply to Admin users exactly as they do to other users. Admin role membership is not a resource-owner or case-membership substitute.
- If exceptional access is later approved, require a dedicated permission, stated purpose, narrowly scoped resource, time limit, immutable audit event, and independent review. An emergency path should use the same controls with a documented emergency reason and follow-up review.
- Existing Chat/Voice controller exceptions currently violate the recommended boundary. Option 1 can block those requests before they reach controllers, but only with explicit `app.js` approval and fail-closed coverage. Otherwise, an explicit protected-file exception is required before fixing them directly.

## 5. Final proposed role and feature matrix

Role cells below define intended feature entitlement and, for implemented/live features, matching Sidebar visibility and frontend route access. They do **not** grant API or resource access by themselves. Voice remains paused: its all-role entitlement is prospective, and its route/navigation must remain unavailable or clearly disabled until the pause is lifted. Mock-only features must be labelled as previews or disabled; entitlement is not a claim that the service is functional.

| Feature | Citizen | Student (`Law Student`) | Lawyer | Admin |
|---|---|---|---|---|
| Ask Legal AI | ALLOWED | ALLOWED | ALLOWED | ALLOWED |
| Situation-Based Case Research | ALLOWED | ALLOWED | ALLOWED | ALLOWED |
| Document Analysis | DENIED | ALLOWED | ALLOWED | ALLOWED |
| Case Workshop | DENIED | ALLOWED | ALLOWED | ALLOWED |
| Voice-to-Voice | ALLOWED, after pause lifted | ALLOWED, after pause lifted | ALLOWED, after pause lifted | ALLOWED, after pause lifted |
| Citizen Help | ALLOWED | DENIED | ALLOWED | ALLOWED |
| Virtual Courtroom | DENIED | ALLOWED | ALLOWED | ALLOWED |
| Legal Drafting | DENIED | ALLOWED | ALLOWED | ALLOWED |
| Law Academy | DENIED | ALLOWED | DENIED | ALLOWED |
| Admin Dashboard and operations | DENIED | DENIED | DENIED | ALLOWED, permission-scoped |

### Backend permission, resource boundary, and implementation status

| Feature | Backend feature permission | Resource/administrative boundary | Current implementation status |
|---|---|---|---|
| Ask Legal AI | `use_legal_chat` for every role. | Conversation owner; case membership and permission for case-linked context. No Admin owner bypass. | Implemented; live provider behavior not fully verified. |
| Situation-Based Case Research | `use_case_research` for every role. | Existing corpus is global. Any private case/document context must use server-verified ownership and case membership. | Implemented; retrieval/source coverage is limited and not consistently live-verified. |
| Document Analysis | `use_document_analysis` for Student, Lawyer, Admin; deny Citizen. | Document owner or authorized case member; enforce the applicable case document permission for direct IDs, downloads, analysis, chat, and comparisons. | Implemented; provider behavior not fully verified; direct member-permission gap needs review. |
| Case Workshop | `use_case_workspace` for Student, Lawyer, Admin; deny Citizen from professional operations. | Owner/accepted case member plus existing per-case permissions. Separate basic own-case APIs under `manage_own_cases` if approved. | Implemented; AI/intelligence is partial or not verified. |
| Voice-to-Voice | Define `use_voice_to_voice` for all roles only when the pause is lifted. | Session owner; case membership for linked sessions; no Admin bypass. | Partially implemented and not fully verified; paused, do not modify. |
| Citizen Help | `use_citizen_help` for Citizen, Lawyer, Admin; deny Student. | No private-resource access should arise from the role alone. | UI mock/static content; live service/API not implemented. |
| Virtual Courtroom | `use_virtual_courtroom` for Student, Lawyer, Admin; deny Citizen. | No backend resource boundary currently exists. | UI simulation; backend/AI not implemented. |
| Legal Drafting | `use_legal_drafting` for Student, Lawyer, Admin; deny Citizen. | No backend resource boundary currently exists. | UI/template mock; backend generation not implemented. |
| Law Academy | `use_academy` for Student and Admin; deny Citizen and Lawyer. | No backend resource boundary currently exists. | UI mock; backend learning/progress service not implemented. |
| Admin Dashboard and operations | `manage_users`, `manage_platform`, `view_platform_audit_logs` individually, while retaining the Admin role boundary. | Operational metadata only by default; private legal content remains owner/member-only. Exceptional access requires separate approval and audit controls. | Admin user and legal-corpus areas exist; granular permission enforcement is not currently applied. |

## 6. File and architecture impact

### Potential files for a future approved implementation

**Option 1 (no Chat/Voice source edits):**

- `apps/server/src/app.js` — mount a new authorization boundary before the existing Chat and Voice router mounts.
- New middleware module(s) under `apps/server/src/middleware/` — fail-closed route mapping, permissions, conversation/session ownership, and case membership checks.
- New focused server tests — prove access/denial for every mapped route and prevent a new route from bypassing the boundary.
- `apps/server/src/middleware/permission.config.js` — reconcile role permissions, including adding Citizen Case Research, the Student permissions, Lawyer Virtual Courtroom, and a Voice permission only after approval.
- `apps/server/src/routes/case.routes.js`, `apps/server/src/routes/document.routes.js` and relevant controllers — split self-service resource operations from professional feature operations and close the direct-document case-member permission gap.
- Frontend role navigation/route-guard files and relevant product/API documentation — only after backend policy and feature availability are approved.

**Option 2 (direct protected-module changes):**

- `apps/server/src/routes/chat.routes.js`
- `apps/server/src/controllers/chat.controller.js`
- `apps/server/src/routes/voice.routes.js`
- `apps/server/src/controllers/voice.controller.js`

These are protected by the current task. Option 2 must not be used without explicit approval. Voice files must remain untouched while Voice is paused.

### `app.js` and dirty-worktree conflict

`app.js` must change to mount Option 1 because it is the route-registration point and no external middleware currently precedes Chat/Voice. The file is already modified in the worktree. Its current diff changes the CORS allowlist/validator; that pre-existing change must be preserved. In addition, `chat.controller.js`, `voice.controller.js`, and `voice.routes.js` are already modified. No file in this list was edited for P0.17.3.

Therefore:

- Option 1 does not require edits to Chat or Voice source files, but it **does require an approved edit to the dirty shared `app.js`**.
- If `app.js` must remain untouched, no in-process Express boundary can be mounted before the current routes without modifying a protected route module or introducing a separate deployment boundary.
- No middleware rewrite is required in principle: the existing `authMiddleware`, `requirePermission`, case-access logic, and resource models can be reused. However, the proposed wrapper is new code and must not be treated as secure without exhaustive tests.
- No database migration or role-record migration is needed for the proposed policy; permission-map changes affect requests for existing canonical roles. Existing user/resource data must remain unchanged.

## 7. Security risks and compatibility notes

- Frontend visibility is not API authorization. Direct API calls must fail at Node regardless of menu or route guards.
- Route-level feature permission must be added alongside—not instead of—authentication, ownership, accepted membership, and per-case permission checks.
- The Chat/Voice controllers have Admin bypasses. A wrapper is only effective if it runs for every request before those handlers and denies requests that fail the ordinary owner/member checks.
- A future route added to a protected router could escape an incomplete external route map. Unknown routes/methods under the protected prefixes should fail closed until explicitly mapped.
- `authMiddleware` inside the existing Chat/Voice routers will authenticate again after an external boundary. This is compatible in principle but adds a database lookup and must be measured/tested.
- CORS does not protect against non-browser clients; the app explicitly accepts requests with no Origin header. Authorization must be enforced independently.
- Do not apply a blanket Citizen denial to `/cases/*` or `/documents/*`; it could break legitimate own-record access. Do not leave every processing/analysis operation available just because the user owns the source record.
- Existing direct document-by-ID checks need to honor `view_documents` for accepted case members, not merely confirm that membership exists.
- Mock-only pages, a paused Voice implementation, and unverified live providers must not be presented as fully functional.

## 8. Non-destructive security test plan

Run only against isolated fixtures/test database, never production data. Include positive controls as well as denied requests.

| Test | Expected result |
|---|---|
| Citizen opens Case Workshop route and calls a professional case-intelligence/strategy API directly | Frontend route denied; API returns authorization denial even for a case the Citizen owns. |
| Citizen reads an explicitly approved own-case record through the self-service API | Allowed only for the owner and only for the approved operation; response contains no unrelated member/private data. |
| Citizen uploads, lists, reads, downloads, or deletes own documents | Each operation follows the approved `manage_own_documents` scope; never grants Document Analysis. |
| Citizen requests another user’s case/document by ID or download URL | Denied; no metadata/content leakage. |
| Student accesses approved Document Analysis, Case Workshop, Virtual Courtroom, Drafting, and Academy routes | Implemented APIs are permission-gated; mock-only pages are clearly labelled/disabled. Citizen Help is denied. |
| Lawyer accesses approved professional features, Citizen Help, and Virtual Courtroom | Allowed only for implemented/approved features and still subject to resource ownership/member rules. |
| Admin performs user/platform/audit operations | Each operation requires its corresponding Admin permission; role alone does not grant unrelated operation access. |
| Admin requests another user’s private document, conversation, Voice session, transcript, or case | Denied absent an explicitly approved exceptional-access process; Admin can access their own resources normally. |
| Case member lacks `view_documents` and requests a document by direct ID, download URL, nested route, document-chat session, or comparison | Denied consistently across every path. |
| Unauthenticated request or forged `ownerId`/`userId`/`caseId` | Unauthenticated request denied; server derives identity and verifies case membership instead of trusting supplied ownership fields. |
| Cross-case read/write or case-linked Chat/Voice request without accepted membership | Denied. |
| External boundary route coverage | Every Chat/Voice method/path is tested; unknown methods/paths fail closed; denied requests never reach protected controllers; SSE and multipart paths still work for authorized owners. |

## 9. Recommended implementation sequence

1. Approve the Citizen own-case and own-document operations, including which nested case resources are available and which mutations are permitted.
2. Decide whether to approve an `app.js` integration despite its pre-existing dirty CORS changes. If not, defer Chat/Voice RBAC or explicitly approve minimal protected-file changes; do not silently choose another route.
3. Keep Admin private-resource access owner/member-only. Approve any exceptional-access process separately before implementing it.
4. Reconcile canonical role permissions and separately define self-service (`manage_own_*`) versus professional feature permissions.
5. Add backend authorization tests first. If Option 1 is approved, test the boundary against every Chat/Voice method/path, including unknown paths and Admin by-ID attempts.
6. Split case/document resource operations from professional feature endpoints without changing collection names, stored roles, or existing records.
7. Add frontend visibility and route guards only after backend checks pass; fail closed for absent/unknown roles and permission data.
8. Re-test Legal Chat, Case Research, document ownership, case membership, and Voice only to the extent allowed by the approved scope. Keep Voice paused and unchanged until explicitly authorized.

## 10. Decisions requiring approval

1. **Citizen case self-service:** approve the exact permitted operations for `manage_own_cases` (base CRUD and any reads/writes to members, documents, evidence, timeline, parties, issues, intelligence, or precedents). Until then, preserve existing access; do not broaden or revoke it.
2. **Citizen document self-service:** approve which upload/list/read/download/delete operations remain available under `manage_own_documents`; separately confirm that all AI processing, analysis, document chat, and comparisons are denied without `use_document_analysis`.
3. **Dirty `app.js` integration:** authorize or reject adding a new external boundary mount while preserving its current CORS changes. If rejected, choose between leaving Chat/Voice authorization incomplete or granting explicit permission for minimal protected-file changes.
4. **Exceptional Admin access:** confirm the recommended default of no private-content access. If an exception is desired, approve a dedicated permission, reason, scope, expiry, immutable audit, and independent review process.
5. **Voice:** confirm that Voice remains paused and untouched. The proposed all-role Voice entitlement is prospective and does not authorize implementation or reactivation.

## 11. Verification and preservation

- **Audit:** static inspection of P0.17.1 and P0.17.2 reports, Express middleware and mount order, Chat/Voice route registration, role/permission middleware, case access routes, and document access paths.
- **Tests:** not run; this is a design-only phase and no application behavior was changed.
- **Protected systems:** Legal Chat, Voice, authentication/JWT, permission code, Case Research, MongoDB records, Qdrant collections/vectors, and NVIDIA configuration were not modified.
- **Git:** no commit or push was made. Pre-existing dirty files were preserved.

**Final result: PARTIALLY RESOLVED — boundary options and recommended policy are documented; approval is required before implementation.**
