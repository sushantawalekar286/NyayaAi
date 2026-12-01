# NYAYAI P0.15.2 — Research Error Root Cause and Fix

## Overall result

**PASS — the authenticated Situation Case Research tab rendered a live, situation-specific, source-grounded report for Test A through the Node gateway, FastAPI, Nemotron, and Qdrant.** Tests B and C also rendered their own extracted facts and an honest partial-result state; neither produced legal findings because the available corpus returned no relevant context. This is a material corpus-coverage limitation, not evidence that no legal issue exists.

The browser verification used a local test API and a dedicated test MongoDB database. It did not use production authentication or production records.

## 1. Root cause

The server log entry `[Research Assistant AI Service Unavailable]` was emitted in the catch handler for `POST /api/v1/research/assistant`. During the initial reproduction, Node was available but the configured FastAPI service was not listening at its configured URL. The Node-to-AI request therefore failed with connection refusal (`ECONNREFUSED`) and the controller returned HTTP 503. The original logger discarded the error code and retained only `errorType: 'Error'`, which obscured that cause.

The operational cause was the root `npm run dev` script: it started the web app and Node server but omitted FastAPI. The existing `npm run dev:all` command did start all three services. The default `dev` script now delegates to `dev:all`.

The exact UI sentence quoted in the report was **not present verbatim** in the current frontend, Node, or Python source searched during this investigation. The closest legacy generic fallback was `Legal research failed; no research analysis was generated.` in the Research Assistant controller. The live server log and 503, rather than that exact sentence, identified the failing request path. The current controller logs safe error metadata and returns a safe upstream/network message instead of swallowing it.

There was also a separate static-success risk: the legacy Research Assistant controller previously fell back to MongoDB keyword matches and manufactured a success-shaped memorandum when AI failed. That fallback could conceal service failures and imply unsupported verification. It has been removed; an AI failure now returns an error response, not synthesized sample content.

Finally, live Situation Research exposed strict Nemotron structured-output failures (including duplicate fact identifiers, inconsistent list shapes, and occasionally empty prosecution output). The Python service now normalizes those structural issues and permits one bounded JSON repair attempt using the same configured Nemotron model. Repaired output must still validate against the response schema; invalid output is not accepted as a legal finding.

**Exact code anchors:** the Research Assistant catch is [`research.controller.js`](../apps/server/src/controllers/research.controller.js#L113) and its fallback message is at [line 128](../apps/server/src/controllers/research.controller.js#L128); the upstream request/error conversion is in [`synthesizeLegalResearch`](../apps/server/src/services/ai.service.js#L288), with upstream status preservation at [line 329](../apps/server/src/services/ai.service.js#L329). The omitted AI process in the default development command is corrected at [`package.json`](../package.json#L11).

## 2. Request flow and responsible files

The failing legacy Research Assistant path is distinct from the Situation Case Research path used for the three live tests:

1. **Situation Research UI:** [`SituationResearchTab.jsx`](../apps/web/src/pages/Research/components/SituationResearchTab.jsx) clears prior results on edits and at the start of a new request, then sends the current form fields through [`situationResearch.service.js`](../apps/web/src/services/situationResearch.service.js).
2. **Authenticated Node endpoint:** `POST /api/v1/research/situation` is registered in [`research.routes.js`](../apps/server/src/routes/research.routes.js). [`situationResearch.controller.js`](../apps/server/src/controllers/situationResearch.controller.js) validates input, creates a correlation ID, and forwards the current situation.
3. **Internal service call:** [`situationResearch.ai.service.js`](../apps/server/src/services/situationResearch.ai.service.js) posts to `/api/v1/internal/research/situation`, sends `X-AI-Service-Secret` and the correlation ID, and applies a bounded timeout.
4. **FastAPI:** [`situation_research.py`](../apps/ai-service/app/api/routes/situation_research.py) verifies the internal secret and calls [`situation_research_service.py`](../apps/ai-service/app/services/situation_research_service.py).
5. **Current-input processing:** the Python service extracts facts from the submitted situation, constructs retrieval queries from that situation and its optional details, searches the existing statute and judgment corpora, then generates prosecution/defence analysis only when source context is available. Model-suggested references are matched against retrieved records; unsupported references are rejected.
6. **Legacy error path:** [`research.controller.js`](../apps/server/src/controllers/research.controller.js) handles `/research/assistant`; [`ai.service.js`](../apps/server/src/services/ai.service.js) contains its `synthesizeLegalResearch` upstream call and error translation. That error-handling change is limited to the Research Assistant function; Chat and Qdrant health timeouts were restored to their original values.

The model configured in [`config.py`](../apps/ai-service/app/core/config.py) is `nvidia/nemotron-3.5-bolt-e4b`. No provider, embedding, or model configuration was changed.

### Files changed or added for this P0.15.2 Research work

- [`package.json`](../package.json) and [`README.md`](../README.md): start/document all three development services by default.
- [`research.controller.js`](../apps/server/src/controllers/research.controller.js), [`ai.service.js`](../apps/server/src/services/ai.service.js), and [`legal-research.test.js`](../apps/server/tests/legal-research.test.js): remove static-success fallback, report failures safely, and cover error propagation.
- [`situation_research_service.py`](../apps/ai-service/app/services/situation_research_service.py), [`situation_research.py`](../apps/ai-service/app/api/routes/situation_research.py), [`situation_research.py` schema](../apps/ai-service/app/schemas/situation_research.py), and the two [`Situation Research test files`](../apps/ai-service/tests/): implement/validate the grounded analysis pipeline and bounded structured-output repair.
- [`research.routes.js`](../apps/server/src/routes/research.routes.js), [`situationResearch.controller.js`](../apps/server/src/controllers/situationResearch.controller.js), [`situationResearch.ai.service.js`](../apps/server/src/services/situationResearch.ai.service.js), [`SituationResearchTab.jsx`](../apps/web/src/pages/Research/components/SituationResearchTab.jsx), and [`situationResearch.service.js`](../apps/web/src/services/situationResearch.service.js): authenticated request path, UI, and current-request rendering.
- This report: [`NYAYAI_P0_15_2_RESEARCH_ERROR_ROOT_CAUSE_AND_FIX.md`](./NYAYAI_P0_15_2_RESEARCH_ERROR_ROOT_CAUSE_AND_FIX.md).

## 3. Fixes made

- Changed root `npm run dev` to start the existing web, Node, and AI development services via `dev:all`; updated the README command description.
- Removed the legacy Research Assistant’s deterministic MongoDB fallback that returned success-shaped analysis after AI failure.
- Preserved safe upstream status/message details for Research Assistant failures; network errors receive a stable service-unavailable message. Logs contain error type/code/status only, not tokens, secrets, or situation text.
- Added/retained the authenticated Situation Research gateway with request correlation IDs and forwarding of the submitted situation.
- Tightened Nemotron structured-output instructions and validation recovery without changing the model or accepting unvalidated legal conclusions.

No Legal Chat, Voice, authentication/RBAC, production MongoDB, or Qdrant data/configuration was intentionally modified for these fixes.

## 4. Live authenticated UI tests

The three requests were entered separately in the Situation Case Research tab. Each displayed a report associated with the current input and a unique response/request ID. The test API used a dedicated `nyaya_ai_p0_15_2_e2e_test` database, ran on local port 5063, and forwarded to the already-running local FastAPI service on port 8008. The internal secret was loaded from local configuration and matched without printing its value.

| Test | Situation submitted | HTTP / correlation ID | Nemotron and stages | Retrieval | Rendered result |
|---|---|---|---|---|---|
| A | Arrest without being informed of the grounds; family not informed; alleged custody beyond 24 hours without production before a magistrate. | **200**, 85.9 s; `9309344b-0e64-4eeb-8858-67b85efdfa5f` | **Live invocation verified**; `fact_extraction`, `prosecution`, `defence`. | **14 statutory + 8 judgment chunks**; Qdrant-backed sources returned. | Full report rendered with arrest-specific facts, follow-up questions, source-matched constitutional/CrPC/BNSS material, prosecution and defence analysis, and source/verification labels. Structured citations matched retrieved records; 7 unsupported model-suggested references were excluded. |
| B | Registered sale deed followed by a competing older ownership agreement and possible concealment of a dispute by the seller. | **200**, 38.3 s; `9b4c747f-75f0-4d3c-9710-0236b036206f` | **Live invocation verified** for fact extraction; prosecution/defence generation was correctly skipped. | Retrieval performed using this situation; **0 statutory + 0 judgment chunks** returned. | Property-specific parties, facts, evidence descriptions, and missing questions rendered. UI disclosed `PARTIAL_NO_LEGAL_CONTEXT`; no offence, defence, or citation was invented. |
| C | Caller impersonating a bank officer solicits OTP; student reports unauthorized ₹45,000 transfer and has transaction records/call details. | **200**, 39.1 s; `0f4f38c5-fc92-4284-9a7d-97f958ff4ea1` | **Live invocation verified** for fact extraction; prosecution/defence generation was correctly skipped. | Retrieval performed using this situation; **0 statutory + 0 judgment chunks** returned. | Fraud-specific parties, OTP/transfer timeline, evidence descriptions, and missing questions rendered. UI disclosed `PARTIAL_NO_LEGAL_CONTEXT`; no offence, defence, or citation was invented. |

For A, the UI reported `Structured citations matched: Yes`; it also clearly stated that corpus matching is not independent verification against official Gazette or court sources. For B and C, the empty corpus result was disclosed and no legal conclusions or precedents were asserted. The UI showed a distinct request ID for each result and replaced the previous report when a new analysis began.

## 5. Service and corpus verification

- Node was healthy during the authenticated browser run. The dedicated test API reached FastAPI and returned HTTP 200 for all three requests.
- The internal secret header was accepted by FastAPI; values were not logged or included in this report.
- `nvidia/nemotron-3.5-bolt-e4b` was the configured model and live model execution was confirmed. Test A completed all three generation stages; Tests B/C completed extraction only because retrieval produced no citable context.
- Read-only baseline checks found `legal_statute_chunks`: **2,808** points; `legal_judgment_chunks`: **27** points; `case_document_chunks`: **0** points; configured vector dimension: **2,048**. No collection, point, vector, or embedding configuration was modified.
- A returned 14 statutory and 8 judgment chunks; B/C returned none. Empty retrieval is treated as a partial result rather than a reason to fabricate findings.

## 6. Regression and build results

- Node Research API tests: `node --test tests/legal-research.test.js` — **20 passed, 0 failed**. Includes authentication enforcement, exact input forwarding, request-ID propagation, upstream errors without fake success, and no-context behavior.
- Python Situation Research tests: `pytest tests/test_situation_research_service.py -q` — **8 passed, 8 subtests passed**.
- Frontend production build: `npm run build:web` — **passed**. Vite emitted the existing advisory that the main minified chunk exceeds 500 kB.
- Browser verification: **passed** using a dedicated test account and isolated test database. All three live results were visible in the Research tab. Production sign-in was not attempted.

## 7. Data preservation and protected subsystem check

- E2E authentication records were created/used only in the dedicated test database; the existing production database was not selected. The Node regression tests used their own research test database.
- No Qdrant write or collection mutation was performed.
- No auth/RBAC implementation was changed. No Chat or Voice file was edited as part of this error fix; the two accidental timeout changes previously present in the shared AI service were restored to their baseline values.
- The repository worktree contains other pre-existing modified/untracked Chat and Voice files. They were left untouched; this report does not claim that the overall worktree is clean or attribute those existing changes to this fix.

## 8. Remaining limitations

- The legal corpus is sparse. The 27-point judgment corpus did not return context for the property or OTP-fraud scenarios, and the 2,808-point statute corpus returned no matching chunks for those queries. Their results therefore remain fact extraction and source-limited research maps, not offence/defence opinions.
- Corpus source matching is not independent primary-source verification. A qualified Indian advocate should verify statutes, temporal applicability, and all authorities against official sources.
- Live responses took approximately 38–86 seconds. The browser request timeout is bounded; slow provider/service responses may still fail visibly.
- A non-blocking React DOM nesting warning was observed while rendering the source excerpt in Test A; it did not prevent the report from rendering and was not changed because it is unrelated to the service-unavailable cause.
