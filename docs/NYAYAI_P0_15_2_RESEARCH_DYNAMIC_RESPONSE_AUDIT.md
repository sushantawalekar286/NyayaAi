# NyayaAI P0.15.2 — Research Dynamic Response Audit

**Audit date:** 2026-11-28

## Executive status

| Requirement | Status | Finding |
|---|---|---|
| Current situation reaches the Node gateway | PASS | Frontend sends the controlled form payload; gateway regression tests verify exact payload forwarding for all three scenarios. |
| Current situation reaches Python prompts and retrieval query | PASS (service-level test) | An input-aware fake generation service and recording retrieval doubles verified each exact scenario reached fact extraction, prosecution, defence, statute retrieval, and judgment retrieval. |
| Live Nemotron invoked for the three scenarios | NOT VERIFIED | The local FastAPI service on port 8000 was not listening. No external NVIDIA request was made. |
| Live Qdrant retrieval for the three scenarios | NOT VERIFIED | Local Qdrant health and collections are available, but no situation request reached FastAPI, and no per-scenario semantic query was run. |
| Static/canned response cause identified and fixed | PASS | Removed the Node Research Assistant's success-shaped database fallback; exposed the Situation route's no-source state; cleared stale UI reports when inputs change. |
| Protected subsystems/data preserved | PASS | No P0.15.2 changes to Legal Chat, Voice, auth/RBAC, production MongoDB records, Qdrant data, or model configuration. |

This audit does not claim that the three situations received live legal analysis. Local AI unavailability prevented that verification. The results below distinguish live route failures, mocked gateway tests, and local lexical-only diagnostics.

## 1. Root cause

Two independent causes could make the Research UI appear static:

1. **Stale displayed result:** both Research input components retained the prior report while the user edited the query. The Situation tab cleared the report only when a new submit began; the general Legal Research Assistant did not clear it when a new request began and could display the old result alongside a new error. This made a previous report appear associated with changed text.
2. **Success-shaped fallback in the general Research Assistant:** `POST /api/v1/research/assistant` and `/synthesize` caught internal AI-service failures in [research.controller.js](../apps/server/src/controllers/research.controller.js), queried MongoDB, and returned HTTP 200 with a templated “Legal Research Memorandum.” The fallback included generic language, fixed confidence/relevance scores, a fixed Article 141 takeaway, and `isLiveGenerated: false`. This path did not call Nemotron and could look like a repeated AI answer. The exception log showed the service was offline, but the client still received a success-shaped response.

The Situation endpoint itself has **no result cache and no canned success response on provider failure**. When no legal context is retrieved, it intentionally used identical, deterministic prosecution/defence status summaries and skipped those two generations. That behavior prevented unsupported findings but was not clearly identified in the response/UI. It is now explicitly labeled `PARTIAL_NO_LEGAL_CONTEXT`, records completed generation stages, and displays a visible partial-result notice.

## 2. Static, mock, cache, and fallback audit

| Location | Finding |
|---|---|
| `SituationResearchTab.jsx` | No hardcoded legal report or sample citations. It submits current form state, clears the previous report on edits/submission, disables fields while loading, and shows request/error identifiers. |
| `situationResearch.service.js` | Posts the supplied payload to `/research/situation`; no cache or static return. |
| `situationResearch.controller.js` / `situationResearch.ai.service.js` | Validate and forward the current text. Missing secret or upstream failure returns an error, not sample analysis. |
| `situation_research.py` / `situation_research_service.py` | Calls Nemotron for fact extraction; calls separate prosecution and defence stages only when legal source context exists. Provider/validation failures raise HTTP errors. The local statutory-corpus cache stores corpus chunks, not query results. |
| No-source Situation branch | Contains fixed, honest “no source-backed analysis” summaries. These are not legal findings or sample citations; the new status and UI explicitly distinguish this branch from analysis. |
| `research.controller.js` (general Research Assistant) | **Confirmed static-looking runtime fallback:** database lexical search plus a fixed template and canned claims after AI-service failure. Removed; upstream failure now returns an explicit error. |
| `legal_research_assistant_service.py` | Has a deterministic source-grounded generation fallback when Nemotron is unavailable, marked `isLiveGenerated: false` and with a deterministic retrieval mode. It is distinct from the Node outage fallback and remains labeled as a deterministic fallback. The Research UI now keys its badge from `isLiveGenerated`, not the nonexistent `isAiGenerated` field. |
| Test fixtures | Fake retrieval and generation fixtures exist only in tests; no production route imports them. New tests use explicit stubs solely to verify forwarding and behavior. |

No response cache keyed incorrectly by situation was found. Retrieval caches validated local corpus files, not user answers.

## 3. Request-flow trace

1. **React:** the Situation form state is serialized into the request; previous reports are cleared on edits/new requests.
2. **Frontend service:** authenticated Axios posts the payload to `/research/situation` and returns the report plus request ID.
3. **Node router/controller:** the existing research router applies `authMiddleware`; the controller validates the text, creates a UUID correlation ID, and forwards the same situation.
4. **Node-to-Python service:** forwards JSON to `/api/v1/internal/research/situation` with `X-AI-Service-Secret` and `X-Research-Request-Id`. The secret is not logged or returned.
5. **FastAPI:** verifies the internal secret and validates the strict Pydantic request schema.
6. **Nemotron:** fact extraction receives the serialized submitted situation. Prosecution and defence receive extracted facts plus retrieved source context in separate calls. An HTTP success from the live service requires valid generated JSON; there is no success-shaped provider-error fallback in this path.
7. **Retrieval:** the statutory query is assembled from the submitted situation and optional details; judgment retrieval receives that same query. Qdrant may provide semantic results when its health/provenance checks and embedding service allow it; local lexical retrieval is separately labeled.
8. **Citation verification:** structured provisions must match the retrieved Act, section, source ID, and chunk ID. Judgment details come from retrieved chunks; citations remain pending primary-source verification.
9. **Node/React:** the Node response includes the request ID. The UI displays it with retrieval counts, generation stages, verification status, and partial-result disclosures.

Development diagnostics log only request IDs, situation character counts, completion stages, retrieval counts/mode, and status. They do not log situation text, credentials, API keys, or authentication tokens.

## 4. Three scenario checks

The exact three prompts from the request were used. A Node integration regression sent each to the authenticated public route with a local mock AI server, which echoed the received situation; each exact payload reached the mock and returned HTTP 200. This is a **gateway forwarding test only**, not AI analysis.

The same Node test then pointed its internal service URL to the observed unavailable local FastAPI port (`127.0.0.1:8000`). All three requests returned HTTP 503 with no `data` result and unique request IDs:

| Test | Situation | Public route with stub | Local AI route | Request ID | Live model / Qdrant |
|---|---|---:|---:|---|---|
| A | A person is arrested without being informed of the grounds of arrest. His family is not informed, and he is allegedly kept in custody without being produced before a magistrate within 24 hours. | 200; exact text forwarded | 503 | `2456323d-8030-45d2-a8da-0972a17b0f78` | Not invoked |
| B | A person purchases a residential property through a registered sale deed. Several months later, another person claims ownership of the same property using an older agreement. The buyer discovers that the seller may have concealed an existing dispute. | 200; exact text forwarded | 503 | `808fc1d5-63ec-42c7-83e4-ea10c9c389d5` | Not invoked |
| C | A student receives a phone call from someone claiming to be a bank officer. The caller asks the student to share an OTP to verify the bank account. After sharing it, ₹45,000 is transferred from the student's account without authorization. The student has transaction records and call details. | 200; exact text forwarded | 503 | `a3ba1180-1ce8-4f36-ab5b-447cf69c8447` | Not invoked |

Because the real AI service was unreachable, **no live fact extraction, prosecution analysis, defence analysis, or citation-verification result exists for these requests**. The correct result is an explicit 503, not a synthesized substitute.

### Input-aware service test (mocked)

The Python service test ran the same three scenario descriptions through an injected input-aware generator and recording retrieval doubles. It asserted that:

- Each exact situation reached the fact-extraction prompt.
- The same situation reached both prosecution and defence prompts.
- The exact situation reached both statute and judgment retrieval queries.
- Each test report carried its own request ID and distinct situation summary/action text.
- Prosecution and defence stages were separate and reported separately.

Those generated summaries and source fixtures are **test doubles only**; they are not legal findings, corpus results, or evidence of live Nemotron invocation.

### Local lexical-only corpus diagnostic

A separate read-only diagnostic forced the retrieval services into local lexical mode to avoid embedding-provider calls. It used the local corpus, not Qdrant semantic search:

| Test | Local statute chunks | Local judgment chunks | Mode | Observation |
|---|---:|---:|---|---|
| A | 11 | 4 | Lexical keyword / lexical fallback | Broad statute matches included multiple procedure/constitutional sections; relevance must not be inferred from retrieval count alone. |
| B | 0 | 4 | Lexical keyword / lexical fallback | No statutory source was found by this lexical probe. |
| C | 0 | 2 | Lexical keyword / lexical fallback | No statutory source was found by this lexical probe. |

This diagnostic does not establish what Qdrant semantic search would return. It does show how lexical fallback can produce no statute context for B/C, which previously triggered the same fixed no-source prosecution/defence text.

## 5. Live service and Qdrant verification

- Node health at `127.0.0.1:5000/api/v1/health`: **PASS**, HTTP 200.
- Local FastAPI port 8000: **NOT AVAILABLE** during this audit.
- NVIDIA Nemotron key/model configuration presence was checked without reading or printing the key. **No NVIDIA API request was made.** Live provider invocation: **NOT VERIFIED**.
- Read-only local Qdrant health: **PASS** (`qdrantReachable=true`, `modelProvenanceVerified=true`). The three collections reported compatible at 2,048 dimensions: `legal_statute_chunks` 2,808 points, `legal_judgment_chunks` 27 points, and `case_document_chunks` 0 points.
- Qdrant semantic retrieval for any of the three exact situations: **NOT VERIFIED / NOT PERFORMED**. An actual query would require the configured embedding-provider call; none was made. Collection health and point counts do not prove per-query relevance.

## 6. Fixes made

- Removed the general Research Assistant controller's success-shaped MongoDB fallback. Internal AI failures now return an explicit 5xx error with no memorandum or fabricated authority list.
- Situation responses now carry a generated request ID, `analysisStatus`, completed generation stages, retrieval origins/types, and counts of Qdrant-backed chunks actually returned.
- Added development-only, PII-safe request diagnostics in the Situation controller and FastAPI service.
- Situation and general Research Assistant result panels clear when inputs/context change and before a new request; editable fields are disabled during a request to avoid mismatching a response to changed form text.
- The general Research Assistant now displays the nested API error message and labels live versus deterministic output using `isLiveGenerated`.
- No provider, embedding model, shared Chat/Voice service, authentication implementation, or legal-data content was changed.

## 7. Regression tests and build

- Python:
  - `pytest apps\ai-service\tests\test_situation_research_service.py apps\ai-service\tests\test_situation_research_routes.py -q`
  - **8 passed; 8 scenario subtests passed.**
  - Covers input-specific prompts/queries, independent generated stages, empty retrieval, citation matching, request-ID propagation, internal-secret auth, and provider failure returning 503.
- Node:
  - `node --test apps\server\tests\legal-research.test.js`
  - **19 passed, 0 failed.**
  - Covers authentication/authorization, Situation payload forwarding, per-request IDs, 503 from unavailable AI, and that Research Assistant outage no longer returns a static success response.
- Frontend:
  - `npm run build:web`
  - **Passed**; Vite reports the existing large-chunk warning.

## 8. Files changed

- Situation gateway: `apps/server/src/controllers/situationResearch.controller.js`, `apps/server/src/services/situationResearch.ai.service.js`.
- Situation AI route/service: `apps/ai-service/app/api/routes/situation_research.py`, `apps/ai-service/app/services/situation_research_service.py`.
- General Research Assistant outage behavior: `apps/server/src/controllers/research.controller.js`.
- Research UI/API: `apps/web/src/pages/Research/components/SituationResearchTab.jsx`, `apps/web/src/pages/Research/components/LegalResearchAssistantTab.jsx`, `apps/web/src/services/situationResearch.service.js`.
- Regression tests: `apps/server/tests/legal-research.test.js`, `apps/ai-service/tests/test_situation_research_service.py`, `apps/ai-service/tests/test_situation_research_routes.py`.
- Documentation: `docs/api-contracts.md`, this report.

## 9. Protected subsystem and data preservation

- **Legal Chat:** no Chat page, Chat API, SSE, RAG, citation, or persistence file was changed.
- **Voice:** no Voice file was changed.
- **Auth/RBAC:** no auth implementation was changed; the existing unauthenticated Situation request test still receives 401 and the authorization tests still pass.
- **MongoDB:** no production records were changed. Node tests use the separate `nyaya_ai_research_test` database.
- **Qdrant:** all inspection was read-only; no collection, vector, payload, dimension, or embedding was written.
- **Secrets/model configuration:** no secret value was read into output, changed, or logged; NVIDIA model/provider and embedding configuration were not modified.
- No commit or push was made. The working tree contained unrelated pre-existing modifications, including Chat and Voice paths; these were left untouched.

## 10. Remaining limitations

- **NOT VERIFIED:** live Nemotron invocation and full frontend → Node → FastAPI → Nemotron execution for A/B/C.
- **NOT VERIFIED:** per-situation Qdrant search results and relevance; only collection health and local lexical fallback were inspected.
- **PARTIAL:** lexical fallback may return broad or no statutory chunks. The no-source path is now explicitly partial and does not make prosecution/defence legal findings.
- **PARTIAL:** the general Legal Research Assistant's Python deterministic RAG mode remains available when source context supports it; it is marked `isLiveGenerated: false` and visibly labeled as deterministic, not as live Nemotron.
- **PARTIAL:** matching corpus metadata does not independently verify official statutes, judgment citations, or current precedential status.
