# NYAYAI P0.11 Real Browser E2E Report

**Run date:** 2026-11-26  
**Overall status:** **PARTIAL**

## Environment and Method

- Used the integrated Playwright browser against the running React/Vite app at `http://localhost:5173`.
- Existing Node dependencies were present. No Playwright package or browser was installed.
- Backend persistence used the isolated local MongoDB database `nyaya_ai_p0_11_validation`; the existing `nyaya_ai` database was not used for test writes.
- Real network requests, SSE response headers/events, rendered chat output, source cards, reload behavior, outage/recovery behavior, and mobile viewport were inspected.
- The configured NVIDIA model remained `nvidia/nemotron-3.5-bolt-e4b`. No Gemini or additional provider was used.

## Scenario Results

| # | Scenario | Result | Browser/network evidence |
|---|---|---|---|
| 1 | Murder vs. culpable homicide | **PARTIAL / CONTENT FAIL** | The request returned HTTP 200 `text/event-stream`; the answer disclosed that the corpus lacked the relevant IPC/BNS definitions. It also included unrelated M.P. Sharma, Navtej Johar, and Satender Kumar Antil citations. The answer marked citations verified while source cards showed `PENDING_VERIFICATION`. |
| 2 | Puttaswamy privacy judgment | **PARTIAL / PROVENANCE FAIL** | HTTP 200 SSE completed and the answer described Article 21 privacy and legality/legitimate-aim/proportionality. The source panel displayed the Puttaswamy record as `PENDING_VERIFICATION` and disclaimed independent official-source verification, while answer text called it `VERIFIED` and supplied `Para: 0`. |
| 3 | D.K. Basu custodial safeguards | **CONTENT FAIL** | HTTP 200 SSE completed, but the answer said the corpus lacked D.K. Basu and did not list its safeguards. It added unrelated judgments. A subsequent unrelated query surfaced a D.K. Basu citation, demonstrating inconsistent retrieval/context and verification claims. |
| 4 | Unrelated question / insufficient context | **PARTIAL / CITATION FAIL** | The France geography question received an explicit insufficient-context response. The answer nevertheless included unrelated Indian judgments and claimed all were verified; the source UI marks the available judgments `PENDING_VERIFICATION`. |
| 5 | Conversation persistence after reload | **PASS** | On the configured `localhost` origin, browser reload retained the authenticated session and restored the saved conversation and assistant answer. The conversation and messages were also read back from the isolated MongoDB database. |
| 6 | Interrupted SSE stream | **PASS** | The chat stream opened with HTTP 200 and `text/event-stream`; the browser request was canceled (`net::ERR_ABORTED`), the Stop endpoint returned HTTP 200, and the UI changed to `Chat generation: stopped`. The test stopped before a generated token arrived. |
| 7 | AI service unavailable and recovery | **PASS** | With the AI service stopped, the stream returned HTTP 200 SSE `error` and `message_complete` events; the UI displayed “Live Legal Analysis Unavailable” and a Retry action. After restarting FastAPI, a new Node-routed SSE request completed with token/source events and the UI reported `Chat generation: completed`. Overall AI health remained degraded due to Qdrant. |
| 8 | Mobile chat at 390×844 | **FAIL** | The composer was present and document-level horizontal overflow was not reported, but the chat conversation sidebar consumes fixed flex width. Closing it translates it off-screen without restoring the chat panel width; the message area is squeezed/clipped and not usable at this viewport. See screenshot below. |

## Network and Data Evidence

- Successful generation/recovery requests used `POST /api/v1/chat/conversations/:id/messages?stream=true` through Node and returned HTTP 200 with `Content-Type: text/event-stream`.
- A successful response contained `message_start`, `status`, `token`, `source`, and `message_complete` events. One recovery flow reported 751 UI tokens.
- The AI-down response emitted `error` and `message_complete`; the UI surfaced the failure instead of presenting it as a successful answer.
- The source panel identified local-corpus grounding and explicitly stated that it is not external verification against an official gazette or court record. On the available retrieval path it showed lexical/exact-section retrieval and “Semantic retrieval unavailable: Qdrant is unavailable.”
- The isolated MongoDB validation database contained 1 test user, 1 conversation, and 14 messages after the exercised flows. The existing `nyaya_ai` collection counts remained unchanged.
- No Qdrant point counts could be obtained because Qdrant was not listening; the vector preservation results are **NOT VERIFIED** in the integration report.

## Additional E2E Finding

Clicking **New Query** produced a browser console error, `TypeError: Converting circular structure to JSON`, and did not create a new conversation. The query flows therefore continued in the existing test conversation. This was observed during validation; application code was not changed.

## Screenshots

**Mobile chat (390×844):**

![Mobile chat layout at 390×844](./NYAYAI_P0_11_BROWSER_E2E_mobile.png)

**Retrieved source panel and provenance status:**

![Source panel showing local-corpus status](./NYAYAI_P0_11_BROWSER_E2E_sources.png)

## Final Status

**PARTIAL** — real-browser requests, SSE generation, persistence, stop handling, and AI outage/recovery were exercised. The legal-query flows exposed irrelevant citations and disagreement between generated verification claims and source-card `PENDING_VERIFICATION` status; D.K. Basu context was unavailable/inconsistent; mobile chat was clipped. Qdrant retrieval and current vector counts remain unverified.
