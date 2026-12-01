# NYAYAI P0.12 Voice Frontend and Browser E2E Report

**Run date:** 2026-11-26  
**Overall status:** **PARTIAL**

## Test Environment

- Used the actual NyayaAI React/Vite application in the integrated browser at `http://localhost:5173/voice`.
- Node ran in test mode against `nyaya_ai_p0_11_validation`; FastAPI used the existing local configuration. Local MongoDB and Qdrant remained running.
- No Playwright package or browser was installed. Existing integrated browser automation was used.
- The browser successfully acquired microphone access and created a voice session through Node with HTTP 201. Browser Web Speech recognition reported a visible `network` error.
- The active generation model remained `nvidia/nemotron-3.5-bolt-e4b`. Server TTS was disabled; no Google Cloud TTS credential was configured.

## Follow-up Browser Retry

After the original run, the local app services were restarted for a user-assisted retry. The Node process used `NODE_ENV=test` and a unique local validation database; the existing `.env` files were not changed. The browser registered a synthetic test account in that isolated database, opened the actual Voice Assistant, created a session, and ended it. FastAPI recorded HTTP 200 for the internal voice-token and session-end requests. The browser again displayed `Speech recognition failed (network)` before returning a transcript, so there was no Nemotron turn or audio playback in this retry. The isolated test database was dropped afterward; the production database was not used.

## Requested Browser Scenarios

| # | Scenario | Result | Evidence |
|---|---|---|---|
| 1 | Open voice assistant | **PASS** | Actual `/voice` route rendered the voice panel, settings, transcript area, and diagnostics controls. |
| 2 | Grant microphone permission | **PASS** | `getUserMedia` succeeded sufficiently for the app to create an authenticated voice session (Node HTTP 201). The stream remained local. |
| 3 | Speak a simple question | **NOT VERIFIED** | The browser's speech recognizer failed with `network`; no physical spoken words were recognized. |
| 4 | Verify recognized speech | **NOT VERIFIED** | No final Web Speech transcript was produced. No fabricated microphone input was used. |
| 5 | Verify Nemotron response | **PASS** | From the actual application browser context, a transcript was submitted through Node and returned HTTP 200 with a generated legal answer and source metadata. |
| 6 | Verify generated audio received | **NOT VERIFIED** | Server TTS is disabled and no server audio payload was returned. Browser SpeechSynthesis is the intended playback path but was not invoked by a recognized UI turn. |
| 7 | Verify audio playback | **NOT VERIFIED** | Audible playback could not be established without a completed browser recognition/UI turn. |
| 8 | Ask a second question | **PASS** | A second transcript was submitted through the same voice session and returned HTTP 200. |
| 9 | Verify conversation continuity | **PASS** | The second request used the previous user/assistant turns as context. The transcript read-back returned four persisted turns. |
| 10 | Interrupt AI speech | **NOT VERIFIED** | No audio playback occurred to interrupt. The Node interruption endpoint is covered by the isolated server test, but in-playback interruption is not verified. |
| 11 | Deny microphone permission | **NOT VERIFIED** | The browser automation runtime did not provide a verified permission-denial flow. |
| 12 | Simulate/observe speech-recognition failure | **PASS** | The real browser produced the `network` failure and the voice UI displayed a clear error alert. |
| 13 | Simulate AI service failure and recovery | **PASS** | With FastAPI stopped, starting a voice session showed `Voice AI service is unavailable` (HTTP 502). After restarting FastAPI, a new session and transcript turn completed successfully (HTTP 201 / HTTP 200). |
| 14 | Simulate text-to-speech failure | **NOT VERIFIED** | Server TTS is not configured; a browser synthesis failure was not exercised. |
| 15 | Test mobile viewport | **PASS** | The voice page rendered in the mobile viewport without document-level horizontal overflow. Mobile screenshot captured below. |

The follow-up retry reconfirmed scenarios 1 and 2 as **PASS** (the actual route rendered and a voice session was created), scenario 12 as **PASS** (the browser displayed its real recognition network error), and scenarios 3–9 as **NOT VERIFIED** for this retry because no transcript was produced. It did not change the overall **PARTIAL** verdict.

## Actual Request and UI Evidence

The browser-created voice session and subsequent transcript flow crossed the real public Node gateway and protected internal FastAPI route:

- `POST /api/v1/voice/sessions` — HTTP 201.
- Two `POST /api/v1/voice/sessions/:sessionId/turns` requests — HTTP 200 each.
- `GET /api/v1/voice/sessions/:sessionId/transcript` — HTTP 200, four user/assistant turns returned.
- `POST /api/v1/voice/sessions/:sessionId/end` — HTTP 200.
- The first response contained relevant BNS section sources (`100`, `101`, `102`, `103`, `105`, among others); its citation array was empty. Sources were returned in the API response, but the voice page did not display these turns because browser speech recognition had already failed.
- The browser visibly displayed `Speech recognition failed (network). Check browser speech recognition connectivity.` The page did not pretend it was successfully listening or speaking.
- During the unavailable-service test, the UI displayed `Voice AI service is unavailable.` After FastAPI restart, a new browser session and live Node-mediated turn succeeded.

## Files Inspected and Changed

Inspected the voice page, voice-specific UI components/services, browser auth/API client usage, Node voice routes/controller/session model, FastAPI voice route/session manager/STT/TTS path, and the shared RAG response/source contract.

Changed in the frontend:

- `apps/web/src/pages/VoiceAssistant/VoiceAssistantPage.jsx`
- `apps/web/src/pages/VoiceAssistant/components/LiveTranscript.jsx`
- `apps/web/src/pages/VoiceAssistant/components/MicrophoneControl.jsx`
- `apps/web/src/pages/VoiceAssistant/components/VoiceSessionHistory.jsx`
- `apps/web/src/pages/VoiceAssistant/components/VoiceSessionPanel.jsx`
- `apps/web/src/pages/VoiceAssistant/components/VoiceSettings.jsx`
- `apps/web/src/services/voice.service.js`

Related implementation and project-context documentation changes are listed in the backend report. The protected Legal Chat files remain at their recorded pre-task hashes.

### Screenshots

Desktop voice page:

![Desktop voice assistant](./NYAYAI_P0_12_VOICE_DESKTOP.png)

Mobile voice page:

![Mobile voice assistant](./NYAYAI_P0_12_VOICE_MOBILE.png)

## Build and Regression Results

- `npm run build:web`: **PASS**, Vite production build completed. Vite emitted the existing >500 kB chunk-size advisory.
- Python voice authorization/service/session tests: **PASS**, 21 passed.
- Node voice API/session tests: **PASS**, 12 passed, 0 failed.
- Python protected chat route tests: **PASS**, 4 passed.
- Python RAG regression tests: **PASS**, 5 passed.
- Node chat integration suite was not run because its existing test setup deletes collections in the shared `nyaya_ai_chat_test` database, which contains pre-existing session/audit records. No protected chat source was edited; existing worktree changes in chat files were preserved.
- Protected Legal Chat file hashes matched the pre-task SHA-256 baseline for all eight protected files (8/8), including the chat page, message/source components, frontend chat service, Node chat controller, and shared RAG service. Their pre-existing worktree edits were preserved.
- No `.env`, NVIDIA configuration, MongoDB production data, or Qdrant data was intentionally modified. No commit or push was made.

## Mobile and Accessibility Notes

The mobile page remains in a single-column layout and does not create document-level horizontal overflow. Status labels distinguish connection, recognition, processing, generation, speaking, completion, muted, interrupted, and error states. The microphone mute action now displays a muted state instead of claiming the recognizer is listening.

## Remaining Limitations and Final Status

**PARTIAL** — the authenticated backend-to-Nemotron turn, multi-turn history, persistence, mobile rendering, and AI outage/recovery paths were exercised. The actual browser could not recognize speech because its Web Speech service returned a network error, so physical speech-to-response-to-audible-playback, denied permission, TTS failure, and playback interruption remain **NOT VERIFIED**.
