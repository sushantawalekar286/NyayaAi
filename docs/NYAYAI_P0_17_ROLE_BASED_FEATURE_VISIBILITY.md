# NYAYAI P0.17 — Role-Based Feature Visibility

## Status: STOPPED — backend permission conflict

No navigation, route, authentication, RBAC, API, or feature code was changed. The audit found material differences between the proposed feature matrix and the existing permission map. In addition, most feature endpoints enforce authentication and resource ownership but do not enforce role-specific feature permissions. Per the task's stop condition, implementation and role-based account testing were not started.

## 1. Existing role identifiers and authentication flow

The canonical values in the Mongoose `User.role` enum are:

| Product label | Stored role |
|---|---|
| Citizen | `Citizen` |
| Student | `Law Student` |
| Advocate | `Lawyer` |
| Admin | `Admin` |

These are defined in [`User.js`](../apps/server/src/models/User.js). Public registration accepts aliases such as `student`, `lawstudent`, and `advocate`, then maps them to the canonical values in [`auth.controller.js`](../apps/server/src/controllers/auth.controller.js). Public registration rejects Admin accounts.

The access-token payload contains `userId`, `email`, and `role` in [`jwt.util.js`](../apps/server/src/utils/jwt.util.js). For protected requests, [`auth.middleware.js`](../apps/server/src/middleware/auth.middleware.js) verifies the token and loads the current user from MongoDB; the database user is attached to `req.user`. Login and refresh return `user.toSafeObject()`, including the canonical role. The frontend [`AuthContext.jsx`](../apps/web/src/features/auth/AuthContext.jsx) stores that user on login/refresh and clears it on logout or refresh failure.

## 2. Proposed matrix versus existing permission map

The role map in [`permission.config.js`](../apps/server/src/middleware/permission.config.js) defines:

- Citizen: profile, own cases, legal chat, citizen help, and own-document management.
- Law Student: Citizen permissions plus case research, academy, and virtual courtroom.
- Lawyer: Citizen permissions plus case research, document analysis, case workspace, and legal drafting.
- Admin: Citizen permissions plus case research, academy, virtual courtroom, document analysis, case workspace, legal drafting, and platform/user/audit permissions.
- No `use_voice` permission is defined.

| Feature | Proposed Citizen / Student / Advocate / Admin | Existing permission-map result | Finding |
|---|---|---|---|
| Ask Legal AI | Yes / Yes / Yes / Yes | Yes / Yes / Yes / Yes | Aligned |
| Case Research | Yes / Yes / Yes / Yes | No / Yes / Yes / Yes | **Conflict:** Citizen lacks `use_case_research` |
| Document Analysis | No / Yes / Yes / Yes | No / No / Yes / Yes | **Conflict:** Student lacks `use_document_analysis`; `manage_own_documents` is a different permission |
| Case Workshop | No / Yes / Yes / Yes | No / No / Yes / Yes | **Conflict:** Student lacks `use_case_workspace` |
| Voice-to-Voice | Yes / Yes / Yes / Yes | No voice feature permission | **Unspecified:** routes currently require authentication only |
| Citizen Help | Yes / No / Yes / Yes | Yes / Yes / Yes / Yes | **Conflict:** Student inherits `use_citizen_help` |
| Virtual Courtroom | No / Yes / Yes / Yes | No / Yes / No / Yes | **Conflict:** Lawyer (the Advocate role) lacks `use_virtual_courtroom` |
| Legal Drafting | No / Yes / Yes / Yes | No / No / Yes / Yes | **Conflict:** Student lacks `use_legal_drafting` |
| Law Academy | No / Yes / No / Yes | No / Yes / No / Yes | Aligned |

The map uses the shared Citizen-permission array for Student, Lawyer, and Admin, which is why Student currently inherits Citizen Help despite the proposed Student exclusion.

## 3. Existing navigation and route guards

- [`Sidebar.jsx`](../apps/web/src/components/layout/Sidebar.jsx) currently renders the same ten main navigation items for every authenticated user. It does not filter by role, so missing or unknown roles currently retain those links.
- The “Admin & Users” link is conditionally shown only for the exact `user.role === 'Admin'` value. The global Profile link remains available to all users.
- `NavLink` supplies active-route styling; the mobile drawer reuses the same navigation array.
- [`ProtectedRoute.jsx`](../apps/web/src/features/auth/ProtectedRoute.jsx) protects the application layout by authentication only.
- [`RoleProtectedRoute.jsx`](../apps/web/src/features/auth/RoleProtectedRoute.jsx) compares exact role strings. An empty `allowedRoles` list is unrestricted. In [`AppRoutes.jsx`](../apps/web/src/routes/AppRoutes.jsx), only `/admin` uses it, with `allowedRoles={['Admin']}`. Other feature pages have no role-specific frontend guard.
- The existing AuthContext refreshes the current user from the refresh response and clears it on logout. No separate frontend role store exists.
- Sidebar admin visibility is role-based, not permission-based. The current safe user response does not include a permission list; the actual server Admin gate is role-based as well.

## 4. Backend route and authorization findings

[`role.middleware.js`](../apps/server/src/middleware/role.middleware.js) provides `roleMiddleware` and `requirePermission`, but source search found `requirePermission(...)` is not applied to feature routes. `roleMiddleware(...)` is applied to the Admin and Admin Legal route groups.

Feature route behavior found in the route files:

- Chat and Research routes use `authMiddleware`; there is no feature-role permission gate.
- Document routes use `authMiddleware`; resource-level ownership checks occur in their controllers, but there is no global role gate for Document Analysis.
- Case routes use `authMiddleware`, then case ownership/member access and per-case permissions for scoped operations. Case access is not a global role permission. Case creation/list routes are not role-gated.
- Voice routes use `authMiddleware`; no voice feature permission is enforced. The voice and chat controllers include an Admin exception for linking conversations or voice sessions to cases the Admin does not own or belong to; this is a resource-access exception, not feature visibility control.
- `/admin` routes use `authMiddleware` followed by `roleMiddleware(['Admin'])`, so the Admin API has a backend role gate.

Consequently, a hidden sidebar item would not restrict a direct API request. For example, an authenticated Citizen is not rejected by a role middleware on document endpoints merely for being a Citizen. Ownership and case-membership checks remain relevant, but they do not enforce the proposed feature visibility matrix.

**Conflict requiring approval:** The existing permission map assigns feature access differently from the requested matrix, and the current API routes do not consistently enforce those feature permissions. Changing the sidebar alone would produce visibility rules that disagree with the backend policy and would not protect restricted APIs. No such changes were made.

## 5. Feature implementation status relevant to visibility

The repository’s [`FEATURE_STATUS.md`](./project-context/FEATURE_STATUS.md) and page implementations indicate that not every visible item is a live backend feature:

- Virtual Courtroom is a UI simulation with mock responses and no backend/AI implementation.
- Law Academy uses mock curriculum and quiz data.
- Legal Drafting uses mock templates and local form state.
- Citizen Help uses local mock category content and static helpline data.
- Voice is partially implemented; live speech recognition/playback remain unverified.

The proposed visibility matrix does not specify whether those UI-only or partially verified modules should be hidden, disabled, or labelled as coming soon. This was not resolved because the permission conflict already requires stopping.

## 6. Per-role test status

No role-specific test accounts or isolated role fixtures were used. The conflict was identified by static inspection before implementation, so the task’s stop condition applies.

| Role | Sidebar contents tested with an account | Direct page/API access tested | Status |
|---|---|---|---|
| Citizen | No | No | **NOT VERIFIED** |
| Student (`Law Student`) | No | No | **NOT VERIFIED** |
| Advocate (`Lawyer`) | No | No | **NOT VERIFIED** |
| Admin | No | No | **NOT VERIFIED** |
| Unknown/missing role | No | No | **NOT VERIFIED**; static inspection shows the current sidebar does not fail closed |

Static inspection confirms the current Admin API route has an Admin role gate. It does not establish per-account runtime behavior. Legal Chat and Case Research links remain in the current shared navigation, but account-by-account refresh, logout/account-switching, and mobile role-navigation behavior were not tested.

## 7. Files changed and protected-system verification

**Files changed:** this audit report only:

- [`NYAYAI_P0_17_ROLE_BASED_FEATURE_VISIBILITY.md`](./NYAYAI_P0_17_ROLE_BASED_FEATURE_VISIBILITY.md)

No application source was modified. In particular, authentication/JWT behavior, the existing RBAC map/middleware, Admin route protection, Legal Chat, Case Research analysis, Voice, MongoDB, Qdrant, and NVIDIA configuration were untouched. The worktree contained numerous pre-existing dirty and untracked files during the audit, including `apps/server/src/app.js`; those files were preserved.

## 8. Remaining limitations and next decision

- Feature permissions must be reconciled with the proposed matrix before implementing sidebar filtering or role-specific route/API protection.
- Backend feature-level authorization is not consistently enforced; current authentication and resource ownership are not substitutes for role-based feature gates.
- Decide whether UI-only/mock modules should appear, be disabled, or be labelled as coming soon for each role.
- After policy approval, use actual role accounts or isolated fixtures to verify navigation, direct routes/API access, refresh, account switching, Admin access, and mobile navigation.

**P0.17 outcome: STOPPED before implementation, as required by the backend-permission conflict condition.**
