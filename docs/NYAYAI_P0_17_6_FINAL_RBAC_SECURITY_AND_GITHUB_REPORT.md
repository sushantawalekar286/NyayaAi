# NYAYAI P0.17.6 — Final RBAC Security and GitHub Report

## Final status: PARTIAL

The final audit found and closed the Chat and Voice Admin ownership bypasses at the central Express application boundary without editing their protected routers or controllers. Research, Case Workshop, document ownership, and case-membership checks remain as implemented in P0.17.5. Targeted backend tests pass, but one unrelated Case Precedent test has an HTTP error-code assertion mismatch, live role-account verification is not available, and the requested push was not attempted because the existing worktree cannot be safely reduced to a focused P0.17.4/P0.17.5 commit.

## 1. Endpoint coverage matrix

| API surface | Endpoint coverage | Authentication and feature gate | Resource boundary | Audit result / remaining gap |
|---|---|---|---|---|
| Auth and user profile | `/auth/register`, `/login`, `/refresh`, `/logout`, `/forgot-password`, `/reset-password`, `/me`, `/logout-all`; `/users/me`, `/users/profile` | Public session-establishment endpoints; protected identity/session/profile routes authenticate | Profile and session operations use the authenticated user | Auth tests pass. No RBAC change made to identity behavior. |
| Health | `/health`, `/health/database`, `/health/ai` | No route-level auth middleware | Health metadata only; no user resource IDs | Public exposure remains a deployment-level decision and was not changed. |
| Admin users and audit | `/admin/users`, `/users/:userId`, status and role mutations, `/admin/audit-logs` | Authentication, Admin role, and `manage_users` or `view_platform_audit_logs` | Administrative APIs retain their explicit permissions and existing audit behavior | Auth and feature-permission tests cover Admin denial/allowance. |
| Admin legal corpus | `/admin/legal/sources[/:id]`, `/ingest`, `/status`, `/retry`, `/statistics`, `/sync-db` | Authentication, Admin role, and `manage_platform` | No private user-resource bypass | `legal.test.js` passes. No changes to corpus or Qdrant data. |
| Cases / Case Workshop | Core case CRUD; member, case-document, evidence, timeline, party, issue, intelligence, and precedent route families under `/cases/:caseId` | Authentication. Core self-service is separate; professional operations require `use_case_workspace` and operation-specific case permissions | Owner or accepted case member; applicable per-case permissions; child-resource references are parent-case-scoped | Citizen Case Workshop denial does not revoke permitted own-case/document access. Case security and intelligence tests pass. |
| Documents | `/documents/upload`, list/metadata, analysis, extraction/classification, summary/FIR/legal-notice/contract, indexing, document chat/comparisons, download/download-url/delete | Authentication; `manage_own_documents` for storage operations and `use_document_analysis` for analysis operations | Owner, case owner, or accepted member with the relevant document permission; case-bound uploads require `manage_documents` | Ownership, download, upload, and case-bound permission tests pass. |
| Situation-Based Research | `POST /research/assistant`, `/synthesize`, `/situation` | Authentication and `use_case_research` (all canonical roles) | Case-linked synthesis requires case ownership or accepted membership with `view_research`; situation analysis is not persisted | 20 legal-research tests and 14 feature-permission tests pass. No saved-history, export, or download endpoints exist. |
| Legal and judgment corpus | `/legal/sources[/:id]`, provisions and judgments; `/judgments/search`, semantic-search, precedent-finder, by-statute, compare, summary, and detail | Authentication; no separate feature permission because these query shared corpus data | No per-user private resource IDs | Existing authenticated corpus access retained; corpus completeness/live-provider behavior is outside RBAC verification. |
| Ask Legal AI / Chat | Vector status; conversation list/create/read/update/delete; message send, stop, and regenerate | Application-level authentication and `use_legal_chat` before the existing router; all canonical roles retain access | Lists are user-filtered. Existing controller checks remain for non-Admins. The outer boundary restricts Admin conversation-ID operations to the owner and checks case ownership/membership for Admin case-linked resources and creation. | Admin IDOR paths are blocked before protected controllers. Chat controller/router/SSE/RAG/prompt/citation/persistence files were not edited. |
| Voice-to-Voice | Session create/list/read; turns, transcription, interrupt, end, transcript | Application-level authentication and canonical-role check; all four canonical roles retain access | Lists are user-filtered. Existing controller checks remain for non-Admins. The outer boundary restricts Admin session-ID operations to the owner and checks case ownership/membership for Admin case-linked resources and creation. | Admin IDOR paths are blocked before the protected Voice router/controller. No Voice UI, route, controller, or processing implementation was edited. |
| Citizen Help, Virtual Courtroom, Legal Drafting, Law Academy | No corresponding feature APIs found | Frontend feature visibility and route guards only | No backend resources to authorize | These remain preview/UI-only or not implemented; frontend visibility is not a substitute for a future backend permission gate. |

### Chat and Voice middleware order

`apps/server/src/app.js` now mounts outer authentication, feature/role checks, and the private-resource boundary before the existing Chat and Voice routers. The routers retain their own authentication and controllers; their files are unchanged. This means authentication is performed twice on these requests, adding a database lookup but avoiding changes to the protected authentication or route implementations. The boundary applies to the production app mounted by `apps/server/src/server.js`; any future alternate router mount must preserve the same outer middleware.

## 2. Role and feature matrix

Sidebar visibility and direct frontend route access use the same `featureAccess.js` role map. Direct API access is checked independently by backend middleware.

| Feature | Citizen | Student (`Law Student`) | Lawyer | Admin | Backend / implementation status |
|---|---|---|---|---|---|
| Ask Legal AI | ALLOWED | ALLOWED | ALLOWED | ALLOWED | Authenticated; `use_legal_chat`; user ownership; Admin owner-only |
| Situation-Based Case Research | ALLOWED | ALLOWED | ALLOWED | ALLOWED | `use_case_research`; case ownership/member check where applicable |
| Document Analysis | DENIED | ALLOWED | ALLOWED | ALLOWED | `use_document_analysis`; resource permission remains separate |
| Case Workshop | DENIED | ALLOWED | ALLOWED | ALLOWED | `use_case_workspace` on professional APIs; own-case and document access remain independently authorized |
| Voice-to-Voice | ALLOWED | ALLOWED | ALLOWED | ALLOWED | Existing service; canonical-role gate; Admin owner-only; live voice UX is not fully verified |
| Citizen Help | ALLOWED | DENIED | ALLOWED | ALLOWED | Preview/UI only; backend API NOT IMPLEMENTED |
| Virtual Courtroom | DENIED | ALLOWED | ALLOWED | ALLOWED | Simulation/UI only; backend API NOT IMPLEMENTED |
| Legal Drafting | DENIED | ALLOWED | ALLOWED | ALLOWED | Preview/UI only; backend API NOT IMPLEMENTED |
| Law Academy | DENIED | ALLOWED | DENIED | ALLOWED | Preview/UI only; backend API NOT IMPLEMENTED |
| Admin Dashboard | DENIED | DENIED | DENIED | ALLOWED | Admin role plus granular permissions on Admin APIs |

## 3. Ownership, case membership, and Admin verification

- Feature permission and resource permission remain separate. Owning a case does not grant a Citizen Case Workshop access.
- Citizens retain the existing authorized own-case and own-document paths; professional Case Workshop endpoints remain denied.
- Case members continue to require accepted membership and the relevant per-case permission. Document downloads and case-bound uploads have dedicated ownership/permission checks.
- Research has no saved situation records. Case-linked research requests derive identity from the authenticated user and require the appropriate case access.
- Admin role alone does not grant access to another user's cases, documents, conversations, or Voice sessions. No exceptional-access permission or unrestricted bypass was added.
- The new external Admin boundary checks every Chat conversation-ID route (including update/delete, message send, stop, and regenerate) and every Voice session-ID route (including audio transcribe and transcript). It also prevents an Admin from attaching a new Chat/Voice resource to a case without case ownership or accepted membership.
- `GET /chat/conversations` and `GET /voice/sessions` remain filtered by authenticated `userId`; no cross-user list access was found.

### Security-review findings

The security review found these two HIGH-severity Admin ownership bypasses in protected controllers. Both are mitigated at the central application boundary and covered by direct-API tests; controller code remains unchanged by requirement.

| # | Severity | File | Lines | Vulnerability | Confidence |
|---|----------|------|-------|---------------|------------|
| 1 | 🟠 HIGH | `apps/server/src/controllers/chat.controller.js` | 188-189 | Admin ownership bypass for another user's Chat conversation; blocked by the outer app boundary | 9/10 |
| 2 | 🟠 HIGH | `apps/server/src/controllers/voice.controller.js` | 599-600 | Admin ownership bypass for another user's Voice session/transcript; blocked by the outer app boundary | 9/10 |

## 4. Protected boundaries and residual risks

- Unmodified protected files: Chat routes/controllers/components, SSE, RAG, prompts, citations, persistence, and Voice routes/controllers/components/processing.
- `apps/server/src/middleware/auth.middleware.js`, permission definitions, MongoDB data, Qdrant collections/vectors, NVIDIA configuration, and dependency manifests were not changed.
- The original Admin conditions remain inside the protected Chat/Voice controllers. The central application boundary blocks the affected calls on the normal `app.js` mount; directly mounting those routers elsewhere would omit this protection. Keep all public mounts behind the outer boundary.
- The additional outer auth pass causes a second user lookup because the protected routers retain their own `authMiddleware`.
- There are no browser role accounts or live browser test results for this phase. Live UI/API behavior is **NOT VERIFIED**.
- No production database, legal corpus, vector collection, or live provider was used or modified.

## 5. Tests and verification

| Test command | Result |
|---|---|
| `node --test tests/private-resource-boundary.test.js` | PASS — 4 tests; all canonical role gates, unauthenticated access, Admin denial for Chat/Voice resource IDs, and Admin case membership |
| `node --test tests/auth.test.js` | PASS — 32 tests |
| `node --test tests/feature-permissions.test.js` | PASS — 14 tests |
| `node --test tests/case-security-audit.test.js` | PASS — 13 tests |
| `node --test tests/case-intelligence.test.js` | PASS — 12 tests |
| `node --test tests/document-security-audit.test.js` | PASS — 16 tests |
| `node --test tests/document-upload.test.js` | PASS — 22 tests |
| `node --test tests/legal-research.test.js` | PASS — 20 tests |
| `node --test tests/legal.test.js` | PASS — 13 tests; Admin legal API denial/allowance |
| `node --test tests/chat.test.js` | PASS — 15 tests; protected Chat API regression suite |
| `node --test tests/voice.test.js` | PASS — 12 tests; protected Voice API regression suite |
| `node --test tests/voice_transcribe.test.js` | PASS — 3 tests |
| `node --test tests/case-precedent.test.js` | PARTIAL — 18 passed, 1 failed: the test expects error code `FORBIDDEN`, while the endpoint returns HTTP 403 with `INSUFFICIENT_PERMISSIONS` (`tests/case-precedent.test.js:252`). This feature-gate/error-code assertion mismatch is outside the Chat/Voice boundary change and was not altered. |
| `node --check` on `app.js` and the new middleware | PASS |
| `git diff --check` on changed tracked files | PASS |
| Frontend production build | Not run; no frontend source or shared frontend authorization code changed |

An initial broad parallel test invocation did not exit within the wait window and was stopped. Relevant suites were then run individually; the results above refer to those individual runs. The isolated test suites use local test databases, not production data.

## 6. Files changed in P0.17.6

- `apps/server/src/app.js` — outer middleware registration. This file already had an unrelated dirty CORS change; it was preserved.
- `apps/server/src/middleware/private-resource-boundary.middleware.js` — new external Admin ownership and case-membership boundary.
- `apps/server/tests/private-resource-boundary.test.js` — direct API tests for the boundary.
- `docs/project-context/API_REFERENCE.md` — current Chat/Voice authorization behavior.
- `docs/project-context/FEATURE_STATUS.md` — current P0.17.6 authorization status.
- `docs/NYAYAI_P0_17_6_FINAL_RBAC_SECURITY_AND_GITHUB_REPORT.md` — this report.

## 7. Existing worktree and GitHub workflow

- Branch: `feature/phase-11-ai-chat-voice`
- Configured remote: `origin` — `https://github.com/sushantawalekar286/NyayaAi.git`
- Local HEAD before the requested commit: `05d67273e060121017eee156d34eeaf3dc321a2a`
- Staged files: none
- Commit created: none
- Fetch/push attempted: no
- Remote fast-forward and remote commit hash: not verified

The worktree already contains extensive unrelated and overlapping modifications: 117 modified tracked files and 105 untracked files, with no staged files. In particular, P0.17.4/P0.17.5 changes share files with other feature work, `apps/server/src/app.js` contains both the pre-existing CORS edit and this phase's middleware registration, and the untracked set includes reports, Chat/Voice/Research assets, corpus metadata, screenshots, scratch files, and `test.webm`. Changed `.env.example` files and test fixtures were flagged by a value-redacting scan. Ignored local `apps/server/.env` and `apps/ai-service/.env` files are present; their values were not displayed, and a scan found no recognized private-key or common API-token format. No environment file or credential-bearing file was staged.

Because the user required a focused commit including the uncommitted P0.17.4/P0.17.5 implementation and reports, and those changes cannot be safely separated from the mixed worktree without manual review, I stopped before committing, fetching, or pushing. No user changes were reset, cleaned, stashed, staged, or discarded.

## 8. Remaining items

1. Manually separate and review the mixed P0.17.4/P0.17.5 changes and untracked files before authorizing a focused commit/push.
2. Resolve or update the Case Precedent test's expected error code without weakening its authorization assertion.
3. Perform live role-account/browser verification when test accounts are available.
4. Preserve the outer Chat/Voice middleware on every future public router mount; direct controller-level remediation would require explicit approval to edit protected files.

**Final status: PARTIAL** — current application routes have tested Admin ownership boundaries, but complete GitHub synchronization and full sign-off are blocked by mixed dirty work, the unrelated test assertion mismatch, and unavailable live role verification.
