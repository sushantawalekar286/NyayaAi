# NyayaAI Known Issues

## Confirmed from repository inspection
- `apps/web/src/services/api.js` previously contained literal malformed Authorization assignments (`******`). They have now been replaced with valid Bearer header construction, and real-browser chat authentication was verified.
- `README.md` describes an early Phase 1 implementation and is materially outdated relative to the implemented source.
- Private storage is local filesystem-backed. Upload/download URLs are fake internal URLs and do not implement real pre-signed S3/MinIO/R2 operations.
- FastAPI mounts some routers both under `/api/v1` and at root/internal aliases, creating duplicate route exposure/alias risk.
- FastAPI CORS currently allows both Node and browser origins. Browser use should be prevented for the internal worker through deployment/network controls.
- Server STT uses Gemini and is configured when GEMINI_API_KEY is present. Server TTS uses Google Cloud Text-to-Speech and requires ENABLE_SERVER_TTS=true plus GOOGLE_CLOUD_TTS_API_KEY; they are separate providers.
- Test-tone/synthetic PCM generation has been removed. Server TTS now returns genuine provider audio or TTS_NOT_CONFIGURED/TTS_PROVIDER_ERROR.
- Virtual courtroom is UI-only: it uses static initial transcript/feedback and a hard-coded 1-second judge response. There is no verified AI judge, opposing counsel, session, or backend route.
- Generation models in `core/config.py` include versions that require live provider verification; use `NOT VERIFIED` until confirmed.
- Gemini embedding: one live `gemini-embedding-2` call returned 768 finite values. This does not establish ongoing availability, batch behavior, quota, or billing status.
- Gemini generation: historical evidence recorded HTTP 429 `RESOURCE_EXHAUSTED` (free-tier daily quota exhaustion); later attempts returned HTTP 504 `DEADLINE_EXCEEDED` and HTTP 503 `UNAVAILABLE`/high demand. The current cause cannot be reduced to a single quota category, and stable live generation is not verified.
- Local Qdrant is running in Docker Desktop Engine 29.9.3 (`desktop-linux`): container `nyayaai-qdrant`, Qdrant 1.20.2, restart policy `unless-stopped`, with named volume `nyayaai-qdrant-data` mounted at `/qdrant/storage`. After approval, HTTP and gRPC were rebound to `127.0.0.1` using the same image digest and volume. HTTP root and `/healthz` respond; `/collections` is empty. The three expected legal collections are missing, so legal vector dimensions, payloads, corpus provenance, and compatibility remain unverified. Runtime target is `gemini-embedding-2`, 768 dimensions, Cosine. Application vector search now requires explicit model-provenance verification; the production health service has no verifier and currently blocks semantic retrieval. Qdrant API-key authentication remains unconfigured; the endpoint is unauthenticated to local processes.
- Local BNS Section 103 exact/lexical retrieval is available, but this is not semantic retrieval. Live Qdrant semantic/hybrid retrieval and actual citation verification against official sources remain unverified.
- Installed `qdrant-client` 1.20.0 lacks `QdrantClient.search`; Qdrant service, document, and judgment retrieval paths now use `query_points`. Legal collections remain absent, so those paths have not been verified against production legal vectors.
- Exact monthly provider cost and remaining quota are not available without the authorized provider billing/quota console. No paid billing or quota increase was initiated.
- On Node v24.15.0, the default-parallel full server test run emitted native `node::InternalCallbackScope::Close` assertions (`env_->execution_async_id() == 0`) during worker teardown in `document-processing.test.js` and `document-security-audit.test.js`. Both files pass independently and serially; the full serial suite completed without a native assertion with **336 passed, 25 failed, and 4 cancelled**. The remaining failures are in unchanged case-precedent, judgment, and legal-research suites.
- Production MongoDB, Gemini generation, SMTP, and storage availability remain unverified. Local Qdrant connectivity is verified, but no legal collections or vectors are present.
- The legal corpus audit found seven statutory PDFs and six curated Supreme Court judgment JSONs on disk. Statute catalog hashes match the PDFs, but MongoDB synchronization was not verified. The judgment records lack per-record source URLs, IDs, hashes, and page references; no High Court judgment files are present.
- `run_ingestion_pipeline(dry_run=True)` is not read-only: it creates directories and writes/overwrites processed chunk JSON. Avoid using it as a safe preview until the implementation is corrected.
- Statute and judgment ingestion `test_mode=True` does not force a mock Qdrant target. It can upsert into a live collection if passed a live service. `ensure_qdrant_collections()` can create all missing expected collections when Qdrant and embedding credentials are configured; neither operation was run during the audit.
- Statute vector payloads omit available chapter metadata; judgment payloads lack page/source URL/hash and can use an empty source ID. The declared judgment `citation` payload index does not match the payload's `neutral_citation` / `official_citation` fields. Embedding payload provenance does not version preprocessing or corpus ingestion, and the app's `EMBEDDING_VERSION=2.0` is not a provider model revision.
- The document-RAG live Qdrant filter includes owner and selected document IDs but omits `case_id`; its Node chat session accepts a request `caseId` without validating it against every selected document. Server-side document-access checks exist, but strict owner-plus-case vector filtering is not implemented in this path.
- In development/test/local, `DocumentIndexer` can fall back to a deterministic synthetic vector after certain embedding errors and then upsert it without a mock marker. The Qdrant wrapper can consequently attach configured Gemini model metadata to that vector. This is not valid semantic data.
- The Qdrant health code checks vector dimension and distance but not payload-index presence; named vectors may be reported as generic service unavailability instead of incompatible configuration. There are currently no collections to inspect.
- The browser voice flow now sends recognized transcripts through authenticated Node routes and internal-secret-protected FastAPI HTTP endpoints; Node owns session/case authorization and turn persistence. FastAPI issues and validates its own short-lived HMAC voice token, so Node's absent dedicated `VOICE_SESSION_SECRET` no longer causes the former cross-service token mismatch. The Node/Python `AI_SERVICE_SECRET` values are configured and match.
- Actual browser voice session creation and Node-to-FastAPI Nemotron generation succeeded, and two turns were persisted and read back with conversation history. Browser Web Speech recognition failed with a `network` error; actual spoken transcript capture and audible SpeechSynthesis playback remain **NOT VERIFIED**. Server-side STT/TTS providers are not enabled, and no paid provider was activated.
- Axios source contains in-memory access token handling and refresh behavior; confirm the rendered source text in an editor because some `******` sequences in tool output may be redacted display rather than file content.

## Suspected but not independently verified
- Ask Legal AI live Gemini generation was blocked by an exhausted API quota during browser verification. The UI now presents a transparent unavailable-analysis state instead of dummy legal text.
- Some route aliases or old documentation endpoints may differ from implementation details.
- Live provider fallbacks may hide degraded service as partial/success in user-facing flows.
- Qdrant collection creation/migration may require manual setup or data ingestion.
- Existing server tests may depend on MongoDB or mocked modules and may not represent full integration health.

## Security notes
- Validate FastAPI secret and WebSocket session authorization at deployment boundaries.
- Continue server-side owner/case enforcement for chat, document, voice, evidence, timeline, and intelligence actions.
- Confirm CORS policy and rate limiting are production-appropriate; the current Node CORS callback is permissive for unapproved origins even though it is marked development-permissive.
- No secrets were copied from `.env` files into this documentation set.
