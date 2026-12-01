# AI Provider Configuration and Verification

## Current configuration

- Text generation uses the `google-genai` SDK and `GEMINI_API_KEY`.
- Configured generation model: `gemini-3.8-flash`.
- Embeddings use the same Google API key, configured model `gemini-embedding-2`, and requested output dimensionality 768.
- Installed SDK versions observed during this investigation: `google-genai` 3.3.0 and `qdrant-client` 1.20.0.
- Provider keys are configured locally; secret values are intentionally not recorded here.

## Live evidence and limitations

- A live embedding request completed successfully during this investigation and returned 768 finite values (`is_mock=false`). This verifies that one request worked; it does not establish continuing availability, batch throughput, or billing status.
- Live generation has not been consistently available. Earlier recorded provider evidence reported HTTP 429 `RESOURCE_EXHAUSTED` for exhausted free-tier daily quota. A later bounded generation attempt returned HTTP 504 `DEADLINE_EXCEEDED`; a subsequent provider error reported HTTP 503 `UNAVAILABLE`/high demand. These are distinct outcomes and do not establish that the current failure is exclusively RPM, RPD, or an invalid model.
- No request was made to increase quota, enable paid billing, or change the configured model. No evidence confirms multiple local processes are consuming quota.
- The embedding implementation sets `output_dimensionality=768`. It does not send `task_type` to `gemini-embedding-2`; the SDK call is bounded to three attempts for transient errors and stops immediately for quota/client errors.
- Batch embedding currently loops over individual embedding calls with a configurable local batch size; it is not evidence of one provider-side batch request.
- RAG generation has a single bounded retry for transient HTTP 503 only. HTTP 429 and deadline failures are surfaced as unavailable; they must not be presented as generated legal advice.

## Safe operating guidance

Keep the existing model and billing configuration unchanged until the provider's project/model quota dashboard and supported-model list can be checked by an authorized operator. A lower-cost/free-tier-compatible model was not switched because quota availability and trade-offs were not confirmed. Do not infer a monthly bill from API key presence or a successful embedding response.

## Regression verification

- Focused Python embedding/Qdrant/retrieval/RAG/health/legal-pipeline tests: **45 passed**.
- Focused Node Ask Legal AI/chat tests: **15 passed**, including a truncated-stream failure case.
- Frontend production build: **passed**, with the existing Vite chunk-size warning.
- Full parallel Node server test command: **incomplete** after Node native assertions in the `document-processing.test.js` and `document-security-audit.test.js` workers.
- Full serial Node server suite: **336 passed, 25 failed, 4 cancelled**; no native assertion occurred. The failures are in unchanged case-precedent, judgment, and legal-research suites and are not represented as a pass.

**Status:** Embeddings: one live request verified. Generation: intermittent/unavailable in recent attempts; stable live generation is not verified. Provider quota and billing-console details: not available in this environment.
