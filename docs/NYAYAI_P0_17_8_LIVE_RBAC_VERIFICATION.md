# NYAYAI P0.17.8 — Live RBAC Verification

## Final status: PARTIAL

Live verification was possible only for one already-authenticated Lawyer session, whose account is not confirmed to be an isolated test account. The Citizen, Law Student, and Admin roles were not available as verified test accounts. No accounts were created because the running server's database could not be confirmed as isolated from production. Consequently, this report does not claim complete RBAC verification or production security sign-off.

## 1. Accounts and roles actually tested

| Role | Live account status | Scope actually tested |
|---|---|---|
| Citizen | NOT VERIFIED — no test account available | No login, UI, route, or authenticated API checks |
| Student (`Law Student`) | NOT VERIFIED — no test account available | No login, UI, route, or authenticated API checks |
| Lawyer | PARTIALLY VERIFIED — one existing authenticated session; isolation not confirmed | Sidebar visibility, direct navigation to `/citizen-help`, `/courtroom`, `/academy`, and `/admin` |
| Admin | NOT VERIFIED — no test account available | No login, UI, route, or authenticated API checks |

No new account was created, no existing account was changed, and the shared Lawyer session was not logged out. Login, logout, token expiry, and session revocation behavior were therefore not exercised in this phase.

## 2. Approved feature matrix

The policy below is transcribed from the P0.17.2 approved matrix and is **not** a claim that each role was live-tested. Voice access remains policy-allowed for all roles, but Voice is paused and no audio functionality was exercised.

| Feature | Citizen | Student (`Law Student`) | Lawyer | Admin |
|---|---|---|---|---|
| Ask Legal AI | Allowed | Allowed | Allowed | Allowed |
| Situation-Based Case Research | Allowed | Allowed | Allowed | Allowed |
| Document Analysis | Denied | Allowed | Allowed | Allowed |
| Case Workshop | Denied | Allowed | Allowed | Allowed |
| Voice-to-Voice | Allowed (paused) | Allowed (paused) | Allowed (paused) | Allowed (paused) |
| Citizen Help | Allowed | Denied | Allowed | Allowed |
| Virtual Courtroom | Denied | Allowed | Allowed | Allowed |
| Legal Drafting | Denied | Allowed | Allowed | Allowed |
| Law Academy | Denied | Allowed | Denied | Allowed |
| Admin functions | Denied | Denied | Denied | Allowed, subject to granular permissions |

## 3. Live sidebar and direct URL results

The authenticated browser identified the active session as Lawyer. The sidebar showed Ask Legal AI, Case Research, Document Analysis, Case Workspace, Voice Assistant, Citizen Help, Virtual Courtroom, and Legal Drafting. It did not show Law Academy or Admin functions.

| Check | Result |
|---|---|
| Lawyer direct URL `/citizen-help` | Allowed; static/preview content loaded. The page explicitly states it has no live service API. |
| Lawyer direct URL `/courtroom` | Allowed; simulation/preview content loaded. The page explicitly states it has no live service API. No simulation actions were submitted. |
| Lawyer direct URL `/academy` | Denied; app displayed “Access Restricted” and listed Law Student and Admin as permitted roles. |
| Lawyer direct URL `/admin` | Denied; app displayed “Access Restricted” and listed Admin as the permitted role. |
| Direct URL checks for other roles | NOT VERIFIED — no verified role sessions available. |
| Other Lawyer direct URLs | NOT VERIFIED — private-resource routes were not opened to avoid exposing account data; no claim is made from sidebar visibility alone. |

Browser snapshots served as session evidence; no screenshot file was captured. The browser emitted HTTP 400 resource errors during some page loads; their source was not identified in this authorization-only phase.

## 4. Direct API authorization

Unauthenticated direct requests were made against the local API, independently of frontend navigation:

| Request | Result |
|---|---|
| `GET /api/v1/admin/users` without credentials | HTTP 401, error code `UNAUTHORIZED` |
| `POST /api/v1/research/situation` with `{}` and no credentials | HTTP 401, error code `UNAUTHORIZED` |
| Authenticated requests for each role | NOT VERIFIED — no isolated test accounts or role credentials available |
| Cross-user/cross-case ownership and membership requests against live records | NOT VERIFIED — no test fixtures were used against the live database |

These two 401 responses verify unauthenticated rejection on those requests only; they do not prove role-specific API authorization or resource isolation.

## 5. Ownership, membership, Chat/Voice, and security checks

- Live document ownership, case membership, case-member permissions, and Admin access to another user's documents were **NOT VERIFIED**. No private records were opened or changed.
- Live Chat conversation and Voice session ownership boundaries were **NOT VERIFIED**. The existing session was not used to enumerate or access private resources.
- The prior P0.17.6/P0.17.7 reports record automated coverage for these boundaries. P0.17.7 reported `node --test tests/private-resource-boundary.test.js`: 7 passed, 0 failed, 0 skipped. This is prior automated evidence, not a live-account result.
- Voice audio/session behavior was not tested; Voice remains paused per scope.
- Missing, malformed, and expired authentication were not all exercised live. The unauthenticated API requests above tested missing credentials only.
- No confirmed live vulnerability was reproduced in this phase. The missing role-account and private-resource tests remain verification gaps, not evidence that the controls fail.

## 6. Automated evidence from the prior phase

The P0.17.7 report records the following results; these suites were not rerun for P0.17.8:

| Prior automated check | Reported result |
|---|---|
| Backend regression across 22 suites, including authentication, RBAC, cases, documents, research, Admin, Chat, Voice, and private-resource boundary | 353 passed, 0 failed, 0 skipped |
| `node --test tests/private-resource-boundary.test.js` | 7 passed, 0 failed, 0 skipped |
| `node --test apps/web/src/features/auth/featureAccess.test.js` | 3 passed, 0 failed, 0 skipped |
| `npm run build:web` | Passed; Vite reported a 696.04 kB JavaScript chunk advisory |

These results support automated policy and regression behavior only. They do not substitute for authenticating with isolated accounts for all four roles.

## 7. Changes, evidence, and remaining work

- Files changed in this phase: this report only.
- Application source, authentication, RBAC policy, Chat, Voice, MongoDB data, Qdrant collections/vectors, and NVIDIA configuration were not changed.
- No production data was queried or modified for cross-user tests.
- No Git staging, commit, push, reset, clean, or discard operation was performed.
- Required to close the verification gap: provide isolated Citizen, Law Student, Lawyer, and Admin test accounts (or an explicitly confirmed isolated test database), then exercise login/logout, sidebar and direct routes, authenticated APIs, ownership/membership, Admin private-resource denial, and expired/malformed authentication. Preserve the paused Voice boundary without invoking audio features.

**Final status: PARTIAL — Lawyer UI access and two unauthenticated API denials were observed live; three role accounts, authenticated role-specific APIs, private-resource boundaries, and session lifecycle remain NOT VERIFIED.**
