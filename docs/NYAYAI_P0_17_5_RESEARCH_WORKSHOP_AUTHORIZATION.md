# NYAYAI P0.17.5 — Research and Case Workshop API Authorization

## Final status: PASS

The in-scope Situation-Based Case Research and Case Workshop APIs now enforce feature permissions in addition to authentication, case ownership/membership, and operation-specific permissions. Document access remains separate from Case Workshop access, and Admin has no private-resource ownership bypass in these APIs.

This is a backend authorization completion for the P0.17.5 scope, not a global Chat/Voice RBAC sign-off. The protected Chat and paused Voice implementations remain unchanged.

## 1. Audit summary

### Situation-Based Case Research

The Research router exposes exactly:

| Endpoint | Authorization | Resource boundary |
|---|---|---|
| `POST /api/v1/research/assistant` | Authentication + `use_case_research` | Optional `caseId` must be a strict 24-hex ObjectId. Caller must own the case or be an accepted member with `view_research`. |
| `POST /api/v1/research/synthesize` | Same as `/assistant` | Alias to the same controller and checks. |
| `POST /api/v1/research/situation` | Authentication + `use_case_research` | Current request format has no case association or persisted research record. |

No saved situation-research history, CRUD, download, or export endpoints/models exist. The situation endpoint is request/response only, so there is no saved private research resource to owner-check. No document upload flow is part of this endpoint.

### Case Workshop

All routes in `case.routes.js` were audited. Professional operations now require `use_case_workspace`, then verified case access, then the applicable case permission:

| Endpoint family | HTTP operations and paths | Feature and resource permissions |
|---|---|---|
| Core case self-service | `POST/GET /cases`; `GET/PUT/DELETE /cases/:caseId` | `manage_own_cases`; scoped read requires case access and either `view_documents` or `view_research`; update requires `edit_strategy`; archive is owner-only. |
| Members | `GET/POST /cases/:caseId/members`; `PUT/DELETE /cases/:caseId/members/:memberId` | `use_case_workspace`, case access, `invite_members`. |
| Case documents | `GET /cases/:caseId/documents`; `POST /cases/:caseId/documents` and `/upload-intent` | Separate self-service/storage permissions; case access; reads require `view_documents`, uploads require `manage_documents`. |
| Evidence | `GET/POST /cases/:caseId/evidence`; `GET/PUT/DELETE /cases/:caseId/evidence/:evidenceId` | `use_case_workspace`, case access, `view_documents`; mutations additionally require `manage_evidence`. |
| Timeline | `GET/POST /cases/:caseId/timeline`; `PUT/DELETE /cases/:caseId/timeline/:eventId`; `POST .../:eventId/verify` | `use_case_workspace`, case access; reads require both `view_research` and `view_documents`; writes require both `view_documents` and `edit_strategy`. |
| Parties | `GET/POST /cases/:caseId/parties`; `GET/PUT/DELETE /cases/:caseId/parties/:partyId`; `POST .../:partyId/verify` | `use_case_workspace`, case access; reads require both `view_research` and `view_documents`; writes require both `view_documents` and `edit_strategy`. |
| Issues | `GET/POST /cases/:caseId/issues`; `GET/PUT/DELETE /cases/:caseId/issues/:issueId`; `POST .../:issueId/verify` | Same read/write permissions as parties. |
| Case intelligence | `POST .../intelligence/generate`, `POST .../intelligence/retry`; `GET .../intelligence/status`, active report, history, reports by ID, and versions | `use_case_workspace`, case access; generation/retry require `view_documents` and `edit_strategy`; status requires `view_research`; report reads require both `view_research` and `view_documents`. |
| Case precedents | `POST/GET /cases/:caseId/precedents`; `GET/PATCH/DELETE /cases/:caseId/precedents/:precedentId` | `use_case_workspace`, case access; reads require `view_research`; mutations additionally require `edit_strategy`. |

No case export route or standalone case-document download route exists. Private document downloads use the separate authenticated `/documents/:docId/download` and `/download-url` endpoints.

## 2. Role-feature matrix

The existing canonical roles and permission definitions are unchanged. `use_case_research` is already granted to all four roles; `use_case_workspace` is denied to Citizen and granted to Student, Lawyer, and Admin.

| Feature/API | Citizen | Student (`Law Student`) | Lawyer | Admin |
|---|---|---|---|---|
| Situation-Based Case Research | ALLOWED | ALLOWED | ALLOWED | ALLOWED |
| Case Workshop professional APIs | DENIED | ALLOWED | ALLOWED | ALLOWED |
| Basic own-case APIs | `manage_own_cases`; case owners manage their cases, accepted members may read with case permissions | Same | Same | Same; Admin role alone grants no access |
| Own document storage and access | OWNER-ONLY / existing `manage_own_documents` | OWNER-ONLY / existing `manage_own_documents` | OWNER-ONLY / existing `manage_own_documents` | OWNER-ONLY / existing `manage_own_documents` |
| Case-bound document read | CASE-MEMBER-ONLY with `view_documents`, or case owner | Same | Same | Same; Admin role alone grants no access |
| Case-bound document upload | Case owner or accepted member with `manage_documents` | Same | Same | Same; Admin role alone grants no access |

Frontend visibility remains governed by the existing P0.17.4 frontend policy. This phase changes backend authorization only.

## 3. Ownership, membership, and IDOR behavior

- Feature permission is checked independently of resource access. Owning a case does not grant a Citizen Case Workshop access.
- Core case self-service and case-document access remain separate from professional Case Workshop APIs.
- `verifyCaseAccess` requires a strict case ID and either direct ownership or an accepted `CaseMember`. It supplies the existing per-case permissions; case owners retain the existing owner permissions.
- Case member document access requires `view_documents`. Direct document owners and case owners retain access to their own permitted documents. Document reads, analysis, download URLs, and downloads continue to use controller-level access checks.
- Case-bound uploads through both the nested route and general `/documents/upload` require the case owner or an accepted member with `manage_documents`. Read-only `view_documents` membership no longer authorizes a write through the secondary upload route.
- Evidence, timeline, party, issue, intelligence-report, and precedent resources are scoped to their parent case. Document/party references supplied to case creation or update operations are validated and checked against that case; malformed IDs are rejected rather than silently filtered or cleared.
- Specific case-intelligence report lookup is constrained by both report ID and verified parent case ID.
- Admin does not bypass case membership or document ownership. No exceptional-access permission or path was added.
- Invalid resource IDs return 400; absent resources return 404 where applicable; unauthorized access returns 403. Authentication remains required (401).

## 4. Files changed

Backend routes/controllers/middleware:

- `apps/server/src/routes/research.routes.js`
- `apps/server/src/controllers/research.controller.js`
- `apps/server/src/routes/case.routes.js`
- `apps/server/src/middleware/caseAccess.middleware.js`
- `apps/server/src/routes/document.routes.js`
- `apps/server/src/controllers/document.controller.js`
- `apps/server/src/controllers/evidence.controller.js`
- `apps/server/src/controllers/timeline.controller.js`
- `apps/server/src/controllers/caseParty.controller.js`
- `apps/server/src/controllers/caseIssue.controller.js`
- `apps/server/src/controllers/caseIntelligence.controller.js`
- `apps/server/src/controllers/casePrecedent.controller.js`

Tests and documentation:

- `apps/server/tests/feature-permissions.test.js`
- `apps/server/tests/document-security-audit.test.js`
- `docs/project-context/API_REFERENCE.md`
- `docs/project-context/FEATURE_STATUS.md`
- `docs/NYAYAI_P0_17_5_RESEARCH_WORKSHOP_AUTHORIZATION.md`

Existing worktree changes in shared files were preserved; no reset, cleanup, staging, commit, or push was performed.

## 5. Protected files and excluded behavior

Unmodified:

- `apps/server/src/app.js`
- Legal Chat routes/controllers/components, SSE, RAG, prompts, citations, and persistence
- Voice routes/controllers/components and Voice implementation
- Authentication/JWT implementation, role definitions, and permission constants
- Frontend application code
- MongoDB production data, Qdrant collections/vectors, and NVIDIA configuration

Chat/Voice authorization behavior remains as previously documented in P0.17.4; this report does not claim those APIs were tested or secured by P0.17.5.

## 6. Tests and verification

Commands were run from `apps/server` against isolated test databases where applicable:

| Command | Result |
|---|---|
| `node --test tests/feature-permissions.test.js` | PASS — 14 tests, including all canonical roles, direct Research routes, Citizen Workshop denial, case-member permissions, Admin ownership boundaries, malformed IDs, and cross-resource references. |
| `node --test tests/case-security-audit.test.js` | PASS — 13 tests, including cross-case references, case membership, and report history/version access. |
| `node --test tests/legal-research.test.js` | PASS — 20 tests, including Research authentication, case ownership/membership, situation gateway validation, and error handling. |
| `node --test tests/document-security-audit.test.js` | PASS — 16 tests, including cross-user download denial and read-only case-member upload denial. |
| `node --test tests/case-intelligence.test.js` | PASS — 12 tests, including report generation, scoped retrieval, and case resource operations. |
| `node --check` for changed JavaScript files | PASS. |
| Scoped `git diff --check` | PASS. |

No frontend files changed, so no frontend build was run. Chat and Voice regression tests were not run because those protected modules were untouched and outside this phase.

## 7. Remaining gaps and boundaries

1. Situation research has no persistence, history, case-link, download, or export API. If such functionality is added later, it must store server-derived ownership and verify case membership before returning a record.
2. Global judgment/legal-corpus endpoints are separate from the three `/research/*` endpoints and were not changed in this focused phase.
3. Chat/Voice API authorization limitations already documented in P0.17.4 remain intentionally out of scope.

**Final status: PASS — P0.17.5 in-scope Research, Case Workshop, and associated document-access APIs are permission- and resource-guarded and pass the targeted tests above.**
