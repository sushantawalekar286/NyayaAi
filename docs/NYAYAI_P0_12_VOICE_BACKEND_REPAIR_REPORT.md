# NYAYAI P0.12 Voice Backend Repair Report

**Run date:** 2026-11-26  
**Overall status:** **PARTIAL**

## Initial Root Cause

The original browser voice path connected directly to FastAPI's WebSocket and was rejected with HTTP 403. The Python service preferred its configured `VOICE_SESSION_SECRET`, while Node did not have that dedicated setting and had signed with a different value. The browser's Web Speech recognition independently returned a `network` error. No transcript or Nemotron response had been verified in that original flow.

The repair removes the browser-to-FastAPI connection from the active voice flow. Node now obtains the short-lived voice token from FastAPI over the internal authenticated connection and forwards authenticated, ownership-checked transcript turns over internal FastAPI HTTP endpoints. FastAPI performs the RAG generation and returns transcript/source metadata to Node for MongoDB persistence. Browser STT/TTS remains local.

## Voice Flow and Providers

1. Browser requests microphone access with `getUserMedia`; microphone audio remains local to the browser.
2. Browser Web Speech recognition produces a transcript. The actual browser opened a voice session but recognition ended with `Speech recognition failed (network)`.
3. Authenticated Node routes validate session ownership and, for case-linked sessions, case ownership or accepted membership.
4. Node calls FastAPI's voice token and turn endpoints with `X-AI-Service-Secret`.
5. FastAPI serializes turns per session, retains user/assistant history, and streams the existing legal RAG answer using the configured NVIDIA Nemotron generation path.
6. Node persists user/assistant turns and source metadata in MongoDB and returns them to the browser.
7. Browser SpeechSynthesis is the intended playback path. Server TTS is disabled and Google Cloud TTS credentials are absent; no paid speech provider was activated.

The configured generation model remains `nvidia/nemotron-3.5-bolt-e4b`. The shared RAG/chat implementation and model configuration were not changed.

## Backend Changes

- Added internal FastAPI routes for voice token issuance, text turns, interruption, and cleanup.
- Required internal service authentication on internal voice HTTP and legacy WebSocket transport.
- Added a voice-only Node-to-FastAPI client with bounded request timeouts and abort-signal forwarding.
- Added an authenticated Node transcript-turn route, request-size/empty-input validation, ownership checks, AI error mapping, turn persistence, and source-panel propagation.
- Serialized turns per Python voice session and used the existing streaming RAG answer path so voice turns preserve history and source metadata.
- Made the Node voice test use a unique disposable MongoDB database rather than deleting records from the shared `nyaya_ai_voice_test` database.

## Files Inspected and Changed

Inspected the project architecture/API/AI pipeline context; voice page and components; browser voice service; Node voice routes, controller, auth middleware and session model; FastAPI voice routes, session manager, STT/TTS services; shared RAG call contract; and existing voice/chat regression tests.

Changed for the backend or its focused tests:

- `apps/ai-service/app/api/routes/voice.py`
- `apps/ai-service/app/services/voice/session_manager.py`
- `apps/server/src/services/voice.ai.service.js` (new)
- `apps/server/src/controllers/voice.controller.js`
- `apps/server/src/routes/voice.routes.js`
- `apps/server/tests/voice.test.js`
- `apps/ai-service/tests/test_voice_session_auth.py`
- `apps/ai-service/tests/test_voice_turns.py` (new)

No chat route, controller, prompt, SSE, persistence, citation-verification, or shared RAG source was changed.

## Validation Evidence

### Follow-up Browser Run

On 2026-11-26, the local app was restarted for a user-assisted browser retry. Node ran with `NODE_ENV=test` and a unique local MongoDB database (`nyaya_ai_p0_12_browser_20261126_2155`); the existing `.env` files were not changed. The actual browser created and ended a voice session. FastAPI logged successful internal token and session-end requests (HTTP 200), confirming the Node-to-FastAPI authenticated path remained operational. Browser Web Speech recognition again returned `network` before producing a transcript, so this retry did not generate a Nemotron answer. The isolated database was removed after testing; production `nyaya_ai` was not targeted.

| Check | Result | Evidence |
|---|---|---|
| Node/Python `AI_SERVICE_SECRET` configured and matching | **PASS** | Compared in memory; both configured and equal. Values were not printed or logged. |
| Dedicated `VOICE_SESSION_SECRET` | **FAIL** | Node setting absent; Python setting present. `.env` was not changed. The new flow removes Node-side token signing; FastAPI issues and validates the token itself. |
| Internal token endpoint authentication and token validation | **PASS** | Python tests cover missing internal auth, valid service auth, and verifiable signed token claims. |
| Transcript turn ownership/input validation | **PASS** | Python and Node tests cover internal auth, missing user auth, empty transcript, and cross-user denial. |
| Node-to-FastAPI Nemotron voice turn | **PASS** | Actual browser-originated request through Node completed with HTTP 200 and returned a 6,268-character answer plus source metadata. |
| Multi-turn context | **PASS** | A second turn on the same session received the prior question/answer in history and returned a follow-up. |
| MongoDB voice persistence/read-back | **PASS** | Actual session transcript endpoint returned HTTP 200 and four user/assistant turns; session ended successfully. The backend was configured to use `nyaya_ai_p0_11_validation`, not production `nyaya_ai`. |
| Qdrant live retrieval and data preservation | **PASS** | Read-only health showed 2,808 statutory points, 27 judgment points, and 0 case-document points. No upsert/delete/collection operation was performed. |
| Excluded statutory chunks | **PASS** | Live ingestion metadata records 849 skipped chunks; the isolated mock ingestion regression confirmed 3,657 total, 2,808 eligible, and 849 manually excluded chunks. |
| Production MongoDB preservation | **PASS** | All 22 `nyaya_ai` collection document counts matched the previously recorded baseline. Test writes used the isolated validation database. |
| Python voice tests | **PASS** | `pytest tests\test_voice_session_auth.py tests\test_voice_service.py tests\test_voice_turns.py`: 21 passed. |
| Node voice API tests | **PASS** | `node --test tests\voice.test.js`: 12 passed, 0 failed. |
| Protected chat regressions | **PASS** | Python `test_chat_routes.py`: 4 passed; `test_rag_regression.py`: 5 passed. |
| Follow-up browser session setup/cleanup | **PASS** | Actual UI session reached FastAPI token issuance and ended successfully; both internal requests returned HTTP 200. |
| Follow-up browser speech recognition | **FAIL** | User-assisted retry again produced `Speech recognition failed (network)`; no transcript reached Node or Nemotron. |

## Security and Preservation

- Node/Python internal shared-secret values were compared without printing them. The dedicated voice-signing setting mismatch remains unchanged; no `.env` was edited.
- Public voice operations require Node authentication; Node derives user identity from the authenticated request and enforces case access before forwarding.
- Internal FastAPI voice requests require `X-AI-Service-Secret`. Secret values, API keys, and access tokens were not included in reports or output.
- Only the configured NVIDIA Nemotron generation path was used. No Gemini or paid speech provider was enabled by this change.
- Production `nyaya_ai` counts were unchanged. Qdrant counts were read-only and remained 2,808 / 27 / 0. No statutory chunk, judgment status, vector, or excluded chunk was modified.
- Protected Legal Chat file hashes matched the pre-task SHA-256 baseline for all eight protected files (8/8). Pre-existing worktree changes in those files were preserved. Chat/RAG regression tests passed as noted above.
- No commit or push was made.

## Limitations

- Browser Speech recognition failed with a visible `network` error. Real spoken words were not recognized; microphone permission acquisition and session creation succeeded, but physical speech recognition is **NOT VERIFIED**.
- The browser-initiated test submitted transcripts to the real Node endpoint from the actual application browser context. Because browser recognition failed, the voice page did not render the generated turns in its own transcript panel during that test.
- Server TTS is disabled. Browser SpeechSynthesis playback, audible output, TTS failure handling, and interruption during actual playback are **NOT VERIFIED**.
- Microphone-denial behavior, cancellation of an in-flight Nemotron request, and the complete physical user-speaks/user-hears journey are **NOT VERIFIED**.
- Qdrant was available for this validation, but legal judgment retrieval results were empty for the tested murder query. Statutory source metadata was returned; citation metadata was empty for that voice response.

## Final Status

**PARTIAL** — voice authorization, Node-to-FastAPI generation, two-turn context, MongoDB persistence, and corpus preservation checks passed. Actual browser speech recognition failed with a network error, and audible playback could not be verified.
