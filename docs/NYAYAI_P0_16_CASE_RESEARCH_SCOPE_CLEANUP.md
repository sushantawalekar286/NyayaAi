# NYAYAI P0.16 — Case Research Scope Cleanup

## Overall status

**PARTIAL overall.** The Case Research page now has one responsibility—Situation-Based Case Analysis—and the existing route, API, and situation-analysis component are preserved. The frontend build and layout checks passed. Current live analysis checks were mixed: the arrest scenario returned an honest provider/schema error, and the property and OTP-fraud scenarios returned situation-specific fact extraction but no source-backed legal context.

| Area | Status |
|---|---|
| Case Research page scope | **PASS** |
| Existing situation-analysis UI/API retained | **PASS** |
| Unrelated tabs removed from the active page | **PASS** |
| Existing routes and backend APIs preserved | **PASS** |
| Frontend build and layout smoke checks | **PASS** |
| Current live prosecution/defence and citations across all scenarios | **PARTIAL** |

## 1. Audit findings

Before cleanup, the Case Research page exposed six tabs:

1. Legal Research Assistant.
2. Situation Case Research.
3. Judgment Search.
4. Precedent Analysis & Treatment.
5. Judgment Comparison.
6. Statute-to-Case Linkage.

Only Situation Case Research matched the P0.16 responsibility. The other five tabs exposed independent research tools and are no longer rendered by the active Case Research page.

The existing application route remains `/research` in [`AppRoutes.jsx`](../apps/web/src/routes/AppRoutes.jsx). The Sidebar, Navbar, and Footer each retain their single generic “Case Research” link to that route. Dashboard shortcuts also remain unchanged and continue to point to `/research`; notably, the dashboard’s “Explore Precedents Library” label now opens the situation-only page. Those global entry points were left outside this module-only change.

### Reused implementation and dependencies

- The existing [`SituationResearchTab.jsx`](../apps/web/src/pages/Research/components/SituationResearchTab.jsx) remains responsible for situation input, optional details, analysis submission, result rendering, error handling, and clearing prior results.
- It calls [`situationResearch.service.js`](../apps/web/src/services/situationResearch.service.js), which uses the existing authenticated Axios instance and posts to the situation-research API.
- The retained report UI presents extracted facts/timeline, follow-up questions, prosecution/offence analysis, defence arguments, evidence, statutory applicability, judgments, uncertainties, and source/verification labels.
- The old tools’ UI source remains preserved in [`ResearchToolsArchive.jsx`](../apps/web/src/pages/Research/ResearchToolsArchive.jsx), which is not imported by the active route. Existing judgment components, the judgment service, and server-side research/judgment endpoints were not deleted.
- Shared page and form components remain in use; no new UI framework or API client was introduced.

## 2. Changes made

- [`ResearchPage.jsx`](../apps/web/src/pages/Research/ResearchPage.jsx) now renders a focused Situation-Based Case Research heading, the requested explanatory copy, a legal-research disclaimer, and the existing SituationResearchTab.
- [`ResearchToolsArchive.jsx`](../apps/web/src/pages/Research/ResearchToolsArchive.jsx) preserves the prior multi-tool page source without mounting it in the active Case Research experience.
- This report records the audit, scope, and verification results.

The active page no longer displays the five unrelated tabs or their associated page-level controls and benchmark content. No alternative situation-analysis implementation was created.

## 3. Routes and APIs

**No route or API changes.**

- Frontend route: `/research` — unchanged.
- Public authenticated API: `POST /api/v1/research/situation` — unchanged.
- Internal FastAPI endpoint: `POST /api/v1/internal/research/situation` — unchanged.
- The legacy Research Assistant and judgment-search/precedent endpoints remain in the backend; they were not removed or modified in this P0.16 scope cleanup.

The current form accepts a natural-language situation plus optional date, location, people, actions, and evidence descriptions. File uploads remain disabled in this form; the UI explicitly says so.

## 4. Verification

### Build and UI

- `npm run build:web` — **PASS**. The production build completed; Vite reported its existing large-chunk advisory.
- Browser route check — **PASS**. `/research` displayed the situation description and optional details, the Analyze Situation action, and no unrelated research tabs.
- New-analysis behavior — **PASS**. Starting a new analysis cleared the previous result/error; the displayed result or error corresponded to the current submission.
- Responsive smoke check — **PASS**. Desktop and narrow viewport checks showed no horizontal overflow in the page layout. The integrated browser uses a device scale factor of 0.8, so its CSS viewport width differs from the requested physical viewport width; this is a browser smoke check, not a native-device screenshot test.

### Current live scenario checks

The requests were submitted through the local Research UI and public Node gateway. Correlation IDs are included for troubleshooting; no secrets or full sensitive records are reproduced here.

| Scenario | Result | Retrieval and analysis | Status |
|---|---|---|---|
| **A — Alleged unlawful arrest** | HTTP **502**; request reference `ce0474af-ecb3-4f78-ae18-3eecbeb3881a`. The UI displayed “NVIDIA Nemotron returned an invalid structured analysis; no legal findings were accepted.” | Nemotron was reached far enough for the service to report invalid structured output. No report was rendered for this attempt; prosecution/defence findings and citation verification did not complete. | **PARTIAL** — provider/schema failure was surfaced honestly; no success-shaped fallback. |
| **B — Registered sale deed and competing older agreement** | HTTP **200**; request ID `2b67a05a-7860-4e1d-8526-021576dcc79f`. Property-specific fact extraction rendered. | Retrieval returned **0 statutory and 0 judgment sources**. The UI showed `PARTIAL_NO_LEGAL_CONTEXT`; prosecution/defence conclusions and citations were not generated. | **PARTIAL** — current-input processing and empty-context handling worked; corpus coverage was absent. |
| **C — OTP solicitation and unauthorized ₹45,000 transfer** | HTTP **200**; request ID `009bf3f4-1de5-42b9-b3aa-b4e942135e13`. Fraud-specific fact extraction rendered. | Retrieval returned **0 statutory and 0 judgment sources**. The UI showed `PARTIAL_NO_LEGAL_CONTEXT`; prosecution/defence conclusions and citations were not generated. | **PARTIAL** — current-input processing and empty-context handling worked; corpus coverage was absent. |

The B and C responses did not reuse the arrest facts or assert legal sections or judgments without source context. The empty-retrieval status correctly states that lack of corpus matches does not establish that no legal issue exists.

The earlier live verification recorded in [`NYAYAI_P0_15_2_RESEARCH_ERROR_ROOT_CAUSE_AND_FIX.md`](./NYAYAI_P0_15_2_RESEARCH_ERROR_ROOT_CAUSE_AND_FIX.md) reported a successful Test A run with live Nemotron processing, retrieved statutory and judgment chunks, and source-matched output. The current Test A failure means that end-to-end generation is **not consistently verified** by this P0.16 run. This UI-only task did not change the provider, model, retrieval pipeline, or structured-output handling.

## 5. Protected subsystem and data-preservation check

For P0.16, changes are limited to the active Research page, its unmounted preservation archive, and this report. No changes were made to:

- Ask Legal AI / Legal Chat, Chat controller, SSE, RAG, citations, or persistence.
- Voice implementation.
- Authentication, authorization, or RBAC.
- Node research controllers/services, FastAPI research implementation, or API routes.
- MongoDB records, Qdrant collections/vectors/payloads/dimensions, NVIDIA model configuration, or embedding configuration.

The repository already contained unrelated dirty and untracked files during this task, including files in protected areas. They were left untouched; no cleanup, commit, or push was performed. No database or Qdrant writes were part of the UI verification.

## 6. Remaining limitations

- Current live Nemotron structured output was not reliable for the arrest scenario. This report does not claim that all situation analyses succeed.
- The property and OTP-fraud scenarios had no retrieved statutory or judgment context in this run. Their outputs are limited to fact extraction and must not be read as prosecution or defence opinions.
- Current-run citation verification was not exercised for A because analysis failed, and B/C had no citations to verify. The prior P0.15.2 report contains the earlier successful source-matching evidence.
- The dashboard’s “Explore Precedents Library” shortcut remains outside this module-only change and now routes to the situation-only page.
- Optional document uploads are not enabled in the retained form.
- No full manual legal review or native mobile-device test was performed.
