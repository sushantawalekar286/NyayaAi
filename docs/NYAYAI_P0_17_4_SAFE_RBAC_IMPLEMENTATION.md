# NYAYAI P0.17.4 — Safe RBAC Implementation

## Final status: PARTIAL

The approved, independently enforceable parts of the four-role policy are implemented. The frontend feature matrix and selected document, case-intelligence, and Admin APIs now enforce role permissions while keeping feature access separate from resource ownership. Case Research API authorization and complete Case Workshop API authorization remain unresolved; Chat and paused Voice backend behavior remains unchanged.

P0.17.3 is **PARTIALLY RESOLVED**, not approved as a complete policy. No unresolved ownership boundary or protected-module exception was assumed.

## 1. Canonical roles and policy

Stored role identifiers remain `Citizen`, `Law Student`, `Lawyer`, and `Admin`. Backend normalization recognizes existing role aliases, including `student`, `advocate`, and `administrator`; no new stored roles were added.

The frontend defaults to denial for unknown roles and unconfigured features. Backend role and feature-permission middleware also deny unknown roles/features.

| Feature | Citizen | Student (`Law Student`) | Lawyer | Admin | Implementation status |
|---|---|---|---|---|---|
| Ask Legal AI | ALLOWED | ALLOWED | ALLOWED | ALLOWED | Existing chat UI/API retained; backend feature permission not added |
| Situation-Based Case Research | ALLOWED | ALLOWED | ALLOWED | ALLOWED | Frontend route allowed; Research APIs unchanged and not feature-permission-gated |
| Document Analysis | DENIED | ALLOWED | ALLOWED | ALLOWED | Analysis endpoints require `use_document_analysis`; resource access remains separately checked |
| Case Workshop | DENIED | ALLOWED | ALLOWED | ALLOWED | Frontend route guarded; only intelligence generation/retry APIs gained feature permission |
| Voice-to-Voice | ALLOWED | ALLOWED | ALLOWED | ALLOWED | Existing UI/API retained; backend feature permission and Admin ownership behavior unchanged |
| Citizen Help | ALLOWED | DENIED | ALLOWED | ALLOWED | Preview-only UI; no matching feature API found |
| Virtual Courtroom | DENIED | ALLOWED | ALLOWED | ALLOWED | Preview-only UI; no matching feature API found |
| Legal Drafting | DENIED | ALLOWED | ALLOWED | ALLOWED | Preview-only UI; no matching feature API found |
| Law Academy | DENIED | ALLOWED | DENIED | ALLOWED | Preview-only UI; no matching feature API found |
| Admin Dashboard | DENIED | DENIED | DENIED | ALLOWED | Frontend is Admin-only; backend APIs require Admin role plus granular permissions |

This table describes feature use, not ownership of a user's records. `manage_own_documents` and `manage_own_cases` remain available to all canonical roles, subject to existing resource checks.

## 2. Implemented navigation and route protection

- Sidebar items are filtered from a single frontend role-to-feature map. The map is derived from the authenticated user's current role; no second auth or permission store was introduced.
- Feature routes use a reusable `FeatureProtectedRoute` and the existing authentication context/role guard. Direct navigation to a restricted role route displays an access-denied state.
- Dashboard, profile, Ask Legal AI, and Voice routes are also wrapped with the canonical-role guard. All four canonical roles retain their existing Chat and Voice access; unknown roles fail closed at the frontend route boundary.
- Chat and Voice page components and backend routes/controllers were not changed. Their existing backend API authorization limitations remain.
- Sidebar feature groups remain structurally present; their navigation entries are filtered by role. Current policies leave common entries for all canonical roles.
- Citizen Help, Virtual Courtroom, Legal Drafting, and Law Academy are marked `Preview` in navigation and show a notice that the screen is static/simulated without a live service API.
- Logout continues through the existing `AuthContext` behavior and clears the displayed role with the authenticated user state.

## 3. Backend permission and ownership behavior

### Document APIs

- Document processing, extraction, classification, summaries, FIR/legal-notice/contract analysis, indexing, document chat, comparisons, and related status/retry endpoints require `use_document_analysis`.
- Upload, list, metadata lookup, download/download URL, and deletion require `manage_own_documents`.
- These feature checks do not replace controller-level document access checks. Existing owner and accepted-case-member behavior is preserved.
- The existing direct document case-member permission gap is not fixed: `verifyDocAccess` may permit an accepted case member without consistently requiring the case's `view_documents` permission. This requires a separate policy/code review.

### Case APIs

- Case-intelligence generation and retry require `use_case_workspace`, existing case access, and the existing `edit_strategy` case permission. A Citizen who owns a case is denied those professional intelligence actions.
- Other case routes retain their existing authentication, ownership, membership, and per-case permission behavior. They are **not** comprehensively gated by `use_case_workspace`; direct API calls can therefore reach case operations that are not exposed through the Citizen's guarded `/cases` route.
- Existing `manage_own_cases` remains in place. No broad case-operation denial was made while the exact Citizen self-service boundary remains unresolved.

### Admin APIs

- `/api/v1/admin/users*` requires authentication, the Admin role, and `manage_users`.
- `/api/v1/admin/audit-logs` requires authentication, the Admin role, and `view_platform_audit_logs`.
- `/api/v1/admin/legal/*` requires authentication, the Admin role, and `manage_platform`.
- Successful legal corpus ingestion, retry, and database-sync operations use the existing audit logger. Existing user-management audit behavior was retained.
- Admin role membership does not bypass standalone document ownership. This does not change existing Chat/Voice Admin-by-ID behavior or grant Admin access to private case resources.

### APIs unchanged

- `/api/v1/research/*` and related legal-research endpoints remain unchanged. The frontend route is role-guarded for canonical roles, but direct API requests do not yet enforce `use_case_research`.
- Chat and Voice APIs remain authentication/ownership behavior as before. They do not have the new feature permission gates; existing Admin ownership exceptions remain.
- Citizen Help, Virtual Courtroom, Legal Drafting, and Law Academy have no corresponding feature APIs identified in the prior audit.

## 4. Files changed

Backend:

- `apps/server/src/middleware/permission.config.js`
- `apps/server/src/middleware/role.middleware.js`
- `apps/server/src/routes/document.routes.js`
- `apps/server/src/routes/case.routes.js`
- `apps/server/src/routes/admin.routes.js`
- `apps/server/src/routes/adminLegal.routes.js`
- `apps/server/src/controllers/adminLegal.controller.js`
- `apps/server/tests/feature-permissions.test.js`

Frontend:

- `apps/web/src/components/layout/Sidebar.jsx`
- `apps/web/src/features/auth/RoleProtectedRoute.jsx`
- `apps/web/src/features/auth/FeatureProtectedRoute.jsx`
- `apps/web/src/features/auth/featureAccess.js`
- `apps/web/src/features/auth/featureAccess.test.js`
- `apps/web/src/routes/AppRoutes.jsx`

This task did not modify authentication/JWT behavior, MongoDB data, Qdrant collections/vectors, NVIDIA configuration, or dependencies.

## 5. Protected modules and pre-existing work

No Chat or Voice page component, backend Chat/Voice route/controller, SSE, RAG, prompt, citation, persistence, or voice-processing implementation was edited. `AppRoutes.jsx` only applies an outer canonical-role guard to the existing pages; it does not change their feature behavior for the four canonical roles.

The dirty `apps/server/src/app.js` was not changed. Other pre-existing dirty files—including Chat and Voice UI/services, `document.controller.js`, `caseIntelligence.controller.js`, Research controllers/routes, AI-service code, and unrelated documentation/configuration—were preserved. No unrelated changes were cleaned, reset, staged, committed, or pushed.

## 6. Verification

| Check | Result |
|---|---|
| `node --test apps/server/tests/feature-permissions.test.js` | PASS — 8 tests |
| `node --test apps/web/src/features/auth/featureAccess.test.js` | PASS — 3 tests |
| `npm run build:web` | PASS — Vite production build; existing bundle-size warning remains (>500 kB) |
| Backend `node --check` on changed middleware/routes/controller | PASS |
| Scoped `git diff --check` | PASS |

Automated tests cover all four roles against the permission matrices, unknown role/feature denial, direct Citizen document-analysis denial, direct Citizen case-intelligence denial even when owning the case, non-Admin access to Admin APIs, and standalone document ownership for Admin. They use isolated test stubs/fixtures and do not modify production data.

No authenticated browser sessions, actual role accounts, mobile navigation, database-backed cross-user/case-member scenarios, or Chat/Voice regression suites were run. Those results are **NOT VERIFIED**; no claim is made that every role passed live end-to-end testing.

## 7. Remaining blockers and limitations

1. **Research API authorization:** direct calls bypass the frontend route guard because the pre-existing Research routes/controllers were left untouched.
2. **Case Workshop API coverage:** only intelligence generation/retry are feature-gated. Other case operations remain governed by existing resource/case permissions pending a decision on which Citizen self-service operations must remain available.
3. **Document ownership policy:** the case-member `view_documents` enforcement gap remains. Citizen storage permissions are retained, but a separate Citizen resource UI is not provided by this change.
4. **Chat/Voice backend boundary:** feature permission gates and the existing Admin private-resource exceptions remain. The prior P0.17.3 report identifies that external enforcement would require an approved `app.js` integration or edits to protected modules; neither was authorized here.
5. **Preview modules:** the UI is explicitly labelled preview-only, but it is not a functional implementation of the advertised services.
6. **End-to-end verification:** role-account, direct browser URL, mobile, and full API ownership tests remain outstanding.

**Final status: PARTIAL** — selected backend APIs and frontend role visibility are implemented and verified with focused automated checks; unresolved direct-API and protected-module boundaries prevent a complete RBAC sign-off.
