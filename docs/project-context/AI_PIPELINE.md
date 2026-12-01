# NyayaAI AI Pipeline

## Gemini integration
- Python uses `google-genai` and `GEMINI_API_KEY`.
- Generation model defaults to `gemini-3.8-flash`; embedding model defaults to `gemini-embedding-2`.
- Embedding vectors are configured for 768 dimensions and Cosine distance.
- Missing credentials and provider exceptions trigger explicit fallbacks or errors; these are not evidence of live Gemini success.
- One live `gemini-embedding-2` request returned 768 finite values; this is a point-in-time embedding verification only.
- Recent generation outcomes are inconsistent: an earlier 429 `RESOURCE_EXHAUSTED` (recorded as free-tier daily quota exhaustion), then 504 `DEADLINE_EXCEEDED` and 503 `UNAVAILABLE`/high demand. Stable generation availability and quota breakdown are `NOT VERIFIED`.
- Embedding provider health is reported as configured-but-not-probed unless an actual request has succeeded; configuration alone does not mean operational.
- Health reports generation as `configured_not_probed` rather than inferring generation readiness from an embedding key or embedding status.

## Qdrant integration
- Collections: `legal_statute_chunks`, `legal_judgment_chunks`, `case_document_chunks`.
- Collection payload indexes include source/act/section fields, judgment metadata, and private owner/case/document fields.
- Mock mode is available for tests or `NYAYA_MOCK_QDRANT=1`; mock vectors must not be used as live Qdrant vectors.
- Health inspection reports mock versus live mode and collection compatibility. Unreachable collections are marked uninspected (`exists: null`, `points_count: null`), not missing or empty. Authentication failures are distinct from network unavailability, and unknown collections are not counted as compatible. HTTPS Qdrant endpoints default to port 443. Inspection does not initialize or change collections.
- Collection dimension/distance checks are structural only; Qdrant collection configuration does not prove embedding-model provenance.
- Qdrant queries use the unnamed dense vector configuration; named-vector collections are not currently supported/verified by the application code.
- A prior local-Qdrant check recorded `http://localhost:6333` (server 1.20.2) with an empty collection list. A later read-only P0.15 inspection observed 2,808 statute points, 27 judgment points, and 0 private-document points, each collection reporting 2,048 dimensions. This also differs from the application's documented 768-dimensional embedding configuration. Endpoint identity and dimension/provenance discrepancies are unresolved; collection compatibility, corpus provenance/completeness, and semantic retrieval readiness remain `NOT VERIFIED`. No collection was changed by P0.15.

## RAG orchestration
1. Node validates the user and, for case-linked requests, case/document membership.
2. Node sends the query and server-derived `userId`/`caseId` to FastAPI.
3. FastAPI retrieves relevant statute, judgment, or private-document chunks. Local exact-section/keyword results are explicitly lexical; semantic retrieval additionally requires a compatible collection and explicitly verified embedding-model provenance.
4. Gemini generates an answer only from retrieved context; it receives a no-fabrication system prompt.
5. A local citation verifier checks section/article mentions, statutory eras, BSA/IEA mapping status, source pages, and heuristic substantive support against retrieved context. It is not external official-source verification.
6. Source records preserve `retrievalType`, `isSemanticVector`, and `semanticSearchStatus`; the chat source panel explicitly identifies lexical results and unavailable semantic retrieval.
7. Node persists chat/source metadata and returns the result/SSE events. A truncated stream is persisted as failed rather than a successful synthetic answer.

## Document processing
- Extraction supports PDF/DOCX/TXT-style paths and OCR capability checks.
- Classification, metadata extraction, summaries, FIR analysis, legal-notice analysis, contract analysis, and comparisons are separate FastAPI services and persisted in Node models.
- Many analyzers contain deterministic fallbacks and record generation mode, Gemini success, fallback reason, coverage, and live-generation status.

## Legal research
- Judgment semantic search, precedent finder, judgment summarization, corpus ingestion, and unified research synthesis exist in FastAPI and are bridged by Node.
- Legal answers must disclose missing corpus context and distinguish colonial-era versus replacement statutes.
- Situation research is available through the authenticated Node `/api/v1/research/situation` endpoint and internal-secret-protected FastAPI route. It reuses statutory/judgment retrieval, the configured NVIDIA Nemotron service, and `CitationVerifier`; prosecution and defence are separate structured generations. Model references must match retrieved chunks or are excluded. Live Nemotron operation, primary-source verification, and corpus completeness are **NOT VERIFIED**.

## Chat streaming
- Express creates/persists conversations and messages and supports SSE generation/stop/regenerate routes.
- FastAPI exposes synchronous and streaming `/internal/chat/*` routes.
- Source-grounded fields include relevant sections, citations, source chunks, key points, unsupported claims, and disclaimer text.

## Voice processing
- The browser captures microphone permission locally, uses browser Web Speech recognition, and sends recognized transcript text to the authenticated Node API. Raw microphone audio is not forwarded by this flow.
- Node verifies the authenticated user and case membership, obtains a short-lived voice token from FastAPI over the internal-secret-protected connection, sends authorized voice turns to FastAPI, and persists the returned transcript turns in MongoDB.
- FastAPI serializes turns per voice session, maintains question/answer history, streams the existing legal RAG response, and returns source metadata. The configured generation model is `nvidia/nemotron-3.5-bolt-e4b`; the model configuration and shared chat/RAG implementation are unchanged.
- Browser `SpeechSynthesis` speaks the response and supports replay/stop controls. This run verified text generation and persistence, but did not verify audible playback.
- Server STT is not configured. Server TTS is disabled and Google Cloud TTS credentials are absent; no paid speech provider was enabled. Browser Web Speech recognition returned a `network` error in the actual browser, so recognition of spoken words is **NOT VERIFIED**.
- Voice HTTP endpoints on FastAPI are internal-only and require `X-AI-Service-Secret`; browser voice traffic goes through Node. The legacy voice WebSocket is also guarded as internal transport. The Node and Python `AI_SERVICE_SECRET` settings match. The dedicated Node `VOICE_SESSION_SECRET` is absent while Python has one, but token issuance and validation are both performed by FastAPI, so Node no longer needs to sign or verify that token.
- Live integration returned a generated answer and legal source metadata for a voice turn; two turns shared context and four turns were read back from MongoDB. Physical speech input and audible browser playback remain **NOT VERIFIED**.

## Fallback behavior
- Gemini failure can produce deterministic/partial outputs rather than a live result, depending on the module.
- Missing Qdrant preserves local lexical lookup when it returns source-backed matches, while keeping semantic retrieval unavailable and labeling the method accurately.
- With local Qdrant reachable but the legal statute collection missing, FastAPI reports `collection_missing`; live lexical fallback returned three source-backed results without requesting an embedding.
- Populated collections with unverified embedding provenance are blocked from vector retrieval. The current service has no production provenance verifier and reports this state as unverified.
- Voice STT/TTS uses browser APIs when server providers are not configured; the current browser STT network failure and lack of an audible playback test must be disclosed rather than represented as a successful voice conversation.

## Latest AI infrastructure verification
- Focused Python embedding, Qdrant, retrieval, RAG, health, and legal-pipeline tests: **45 passed** after readiness and retrieval-metadata corrections.
- Focused Qdrant/retrieval/health/document-RAG regressions after switching to the installed `qdrant-client` 1.20.0 `query_points` API and adding provenance gates: **34 passed**. Two targeted judgment search tests passed. An approved isolated 768-dimensional Cosine vector test succeeded and its collection was later deleted with approval.
- Focused Python voice service and token authorization tests: **16 passed**.
- Focused Node Ask Legal AI/chat tests: **15 passed**.
- Node voice session regression tests: **9 passed**, including a check of the signed session/user/case token claims.
- One live `gemini-embedding-2` request returned 768 finite values. Generation is not stably available; recent attempts returned 429, 504, and 503 outcomes.
- Local Qdrant connectivity is verified, but the three legal collections are absent. Legal collection/vector compatibility and corpus provenance are **NOT VERIFIED**; production semantic search is blocked and hybrid retrieval is unavailable. Gemini generation remains unstable/unverified.
- The frontend production build passed with a Vite chunk-size warning. Node v24.15.0's default-parallel server test run hit `InternalCallbackScope::Close` native assertions in `document-processing.test.js` and `document-security-audit.test.js`; those files pass individually and serially. The full serial suite completed with 336 passed, 25 failed, and 4 cancelled in unchanged case-precedent, judgment, and legal-research suites. Full Node regression status is **NOT PASSING**.
