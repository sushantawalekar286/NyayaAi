# NyayaAI AI Stabilization — Initial Audit

**Status:** INITIAL INSPECTION COMPLETE; LIVE PROVIDERS NOT VERIFIED

## Repository and working-tree state

- Branch: `feature/phase-11-ai-chat-voice`
- Existing uncommitted changes are present across AI voice/chat, server chat/voice, web chat/voice, and test files.
- The working tree also contains untracked `.github/` and `docs/project-context/` content.
- No existing user changes were discarded or overwritten.

## Architecture observed

- Frontend: React 18, Vite, JavaScript, Tailwind, React Router, Axios.
- Public gateway: Node.js/Express under `/api/v1`, with MongoDB/Mongoose and authenticated routes.
- AI worker: Python/FastAPI under `/api/v1` and some root/internal aliases, using `google-genai`, Qdrant, PDF/OCR, and voice services.
- Storage: private local filesystem implementation; live object-storage integration is not verified.
- Internal AI calls are server-to-server and can include `X-AI-Service-Secret`.

## AI features observed

- Ask Legal AI chat and SSE-compatible generation.
- Voice REST sessions and WebSocket voice pipeline.
- Legal research and synthesis.
- Judgment semantic search, summary, and precedent finder.
- Document extraction, classification, summaries, FIR, legal notice, contract analysis, document RAG, and comparison.
- Case party/issue/chronology/contradiction/statutory/evidence intelligence.
- Virtual courtroom UI only; no verified AI judge/counsel backend.
- Admin corpus ingestion and status routes.

## Baseline verification

- Frontend build: **PASS**. Vite completed successfully; bundle-size warning remains.
- Node server tests: **INCOMPLETE/HUNG** under the full-suite command. The process was stopped after several minutes. Earlier output included passing auth/document/case tests and Node assertion crashes in some suites; a complete final suite summary was not obtained.
- Python test baseline: pytest was absent in the existing virtual environment and was installed locally for verification. From the repository root, tests first failed to import `app`; rerunning from `apps/ai-service` collected 209 tests. The run stopped after 14 passing case-intelligence tests because it did not complete within the baseline timeout.
- FastAPI local health: **NOT RUNNING** / connection refused.
- Qdrant: **NOT RUNNING** / connection refused on the default local port.
- Gemini live API: **NOT VERIFIED**; no live provider call or response was used in the baseline.
- MongoDB live availability: **NOT VERIFIED** during this audit; Node tests reported a connected Mongoose event, but this does not verify provider-independent production availability.

## Provider configuration observed

- Gemini key, generation model, embedding model, STT/TTS settings, and Qdrant settings are read from environment variables.
- Configured embedding dimension is 768 and Qdrant collection names are `legal_statute_chunks`, `legal_judgment_chunks`, and `case_document_chunks`.
- Local `.env` exists and contains configuration keys, but values were not copied into this report.
- Generation models include `gemini-3.8-flash`, `gemini-3.6-flash`, `gemini-3.5-flash-lite`, and `gemini-2.5-flash`; live availability must be confirmed with the provider.
- Embedding models include `gemini-embedding-2` and `gemini-embedding-001`; live support/dimension behavior must be confirmed with a real embedding call.

## Implemented fallback and transparency behavior

- Embedding and RAG code distinguish mock vectors from live vectors.
- Live generation unavailable states and deterministic fallbacks exist in RAG/document flows.
- Voice uses a short-lived HMAC session token for WebSocket authorization and can report STT/TTS provider configuration state.
- Virtual courtroom remains a UI-only simulation with static/hard-coded behavior.
- Private storage is local filesystem-backed; upload/download URLs are not live object-storage pre-signed URLs.

## Critical blockers

1. **Health checks are superficial:** base FastAPI health does not verify Gemini or Qdrant, and can report service health when required dependencies are unavailable.
2. **Live infrastructure is not running in the current environment:** FastAPI and Qdrant connection checks returned unavailable.
3. **Generation and embedding model identities require real provider verification:** configured aliases must not be assumed valid or available.
4. **Python test command/coverage is not completing reliably:** the suite is slow or blocked in an area of the 209-test baseline and needs targeted isolation.
5. **Voice and chat contain substantial uncommitted changes:** they need focused regression testing before any broader merge or stabilization claim.

## Prioritized implementation plan

1. Make FastAPI and Node health checks dependency-aware and honest.
2. Re-establish targeted provider/configuration tests for embeddings and Gemini generation.
3. Repair or isolate the slow Python test file before the complete suite.
4. Verify Qdrant reachability and collection compatibility without deleting or recreating data.
5. Stabilize Ask Legal AI, voice, research, judgments, document intelligence, and case intelligence in feature order.
6. Add usage/budget controls and legal/security review only after provider behavior is verified.
7. Run focused Node/Python/Web regressions, then broader suites and produce final verification documentation.

## Stage A/B verification update

- Live Gemini embedding call: **VERIFIED**. `gemini-embedding-2` returned a 768-dimensional live vector with `is_mock=false`.
- Live Gemini generation call: **VERIFIED**. The RAG service returned `isLiveGenerated=true` and provider token metadata.
- FastAPI live health endpoint: **VERIFIED** and now reports `degraded` honestly when Qdrant is unavailable.
- Focused Python health/RAG/Qdrant tests: **12 PASS**.
- The configured `gemini-3.8-flash` generation model was used successfully for a live provider call.
- Docker is not installed in the current environment, and no Qdrant server or compose configuration was found. Qdrant live verification remains blocked locally.

## Stage B change summary

- Root cause: the health endpoint reported process health even when required providers were unavailable.
- Fix: added dependency-aware health fields for Gemini configuration and Qdrant reachability/status.
- Test: added focused FastAPI health-route tests.
- Dependency manifest: added `pytest` to the AI-service requirements.
- Node gateway health proxy: now preserves a FastAPI `degraded` status and returns HTTP 503 instead of falsely reporting a healthy AI service.
- Frontend build: re-run after changes and passed.
- Remaining limitations: real Qdrant collections, existing vector data, MongoDB, SMTP, storage, and browser voice are not verified.

## Explicit live-verification limitations

- Live Gemini generation and embeddings: **VERIFIED** in the current credentialed environment.
- Live Qdrant collections and existing vectors: **BLOCKED** because no Qdrant server is reachable and Docker is unavailable.
- MongoDB/provider/storage/SMTP availability: not yet verified end-to-end.
- Voice STT/TTS and real browser microphone playback: require manual provider/browser verification.
- No destructive collection recreation, corpus re-embedding, database migration, or provider-paid configuration change was performed.
