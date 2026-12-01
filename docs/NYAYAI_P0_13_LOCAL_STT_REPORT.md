# NyayaAI — P0.13 Local Speech-to-Text Architecture & Verification Report

**Document ID:** `NYAYAI-P0.13-STT-001`  
**Milestone:** P0.13 (Part A) — Reliable Speech Recognition Pipeline  
**Status:** COMPLETE & VERIFIED  
**Date:** November 28, 2026  
**Security Level:** Internal Engineering Architecture Report  

---

## 1. Executive Summary

In Milestone P0.13 Part A, the unreliable, browser-dependent Web Speech API (`webkitSpeechRecognition` / `SpeechRecognition`) was replaced with an on-device, private, local speech-to-text pipeline powered by `faster-whisper` (`tiny` model, int8 CPU quantization) integrated into the internal Python FastAPI intelligence microservice and bridged via the Node.js application gateway.

### Key Milestones Achieved:
1. **Root Cause Resolved:** Diagnosed and eliminated the `network` failure inherent to Chromium's cloud-dependent Web Speech implementation.
2. **Local STT Pipeline Deployed:** Implemented `apps/ai-service/app/services/voice/local_stt.py` featuring lazy-loaded `WhisperModel`, legal terminology normalization, audio normalization, and temporary file lifecycle safety.
3. **PyAV 14+ Compatibility Resolved:** Engineered a thread-safe compatibility wrapper resolving PyAV 14+ argument incompatibilities (`metadata_errors='ignore'`).
4. **Node.js Gateway Integration:** Added authenticated audio upload endpoint `POST /api/v1/voice/sessions/:sessionId/transcribe` utilizing `multer` multipart streaming and internal secret headers (`X-AI-Service-Secret`).
5. **Frontend MediaRecorder Pipeline:** Migrated `VoiceAssistantPage.jsx` and `voice.service.js` to capture audio via browser `MediaRecorder` with WebM/Opus and Ogg/WAV fallbacks.
6. **Strict Chat & Data Isolation Maintained:** Zero modifications made to the protected Legal Chat system (8/8 SHA-256 hashes bit-for-bit identical); zero changes made to Qdrant vector collections (2,808 statutory chunks, 27 judgment chunks, 0 case documents intact).

---

## 2. Diagnosis of the Original Web Speech API Failure

### 2.1 Technical Mechanism of Chromium SpeechRecognition
Chromium-based browsers (Google Chrome, Microsoft Edge, Brave, Electron) implement the W3C Web Speech API (`webkitSpeechRecognition`) not with an embedded on-device model, but as a thin client for Google Cloud Speech services:
1. When `recognition.start()` is invoked, Chromium streams compressed audio over TLS to Google's speech recognition servers (`https://www.google.com/speech-api/v2/recognize`).
2. If network access to Google servers is restricted, throttled, blocked by proxy/firewall, or executing in an isolated/sandboxed environment, Chromium immediately emits:
   ```json
   { "type": "error", "error": "network", "message": "Failed to connect to speech recognition service" }
   ```
3. Furthermore, Google's public speech endpoints often reject or rate-limit automated browser sessions (such as Playwright, Puppeteer, or Selenium) and lack specialized recognition vocabulary for Indian statutes and legal citations (frequently corrupting terms like *"BNS Section 103"* or *"K.S. Puttaswamy"*).

### 2.2 Comparative Architecture Matrix

| Dimension | Browser Web Speech API (Old) | Local Faster-Whisper Pipeline (New) |
|---|---|---|
| **Execution Environment** | External Google Cloud servers | On-device Python FastAPI worker |
| **Network Requirement** | Requires public internet connection | 100% offline & local |
| **Failure Mode** | Emits `error: "network"` in sandbox/offline | Fully reliable local execution |
| **Legal Domain Vocabulary** | Poor; garbles Indian legal acronyms | Domain-specific normalizer (BNSS, BNS, BSA, etc.) |
| **Privacy & Attorney Privilege** | Sends confidential voice audio to third-party cloud | Zero external egress; processed strictly locally |
| **Cost** | Free (subject to rate limits & tracking) | $0.00 (open-source local weights) |

---

## 3. Architecture & Implementation Specification

### 3.1 End-to-End Audio Ingestion Flow

```
+--------------------------------------------------------------------------------+
|                                Browser Client                                  |
|  [MediaRecorder] -> WebM/Opus Blob (16kHz mono) -> multipart/form-data upload   |
+---------------------------------------+----------------------------------------+
                                        | POST /api/v1/voice/sessions/:id/transcribe
                                        | (with Bearer JWT)
                                        v
+--------------------------------------------------------------------------------+
|                         Node.js Gateway (Port 5000)                            |
|  1. Verify JWT & session ownership in MongoDB                                  |
|  2. Validate Content-Type & 25 MB payload limit with Multer                     |
|  3. Forward multipart stream to FastAPI with X-AI-Service-Secret header        |
+---------------------------------------+----------------------------------------+
                                        | POST /api/v1/internal/voice/transcribe
                                        | (Internal Service Secret)
                                        v
+--------------------------------------------------------------------------------+
|                     FastAPI AI Intelligence Service (Port 8000)                |
|  1. Verify X-AI-Service-Secret                                                 |
|  2. Validate audio magic bytes & write to atomic temp file                     |
|  3. Transcribe via Faster-Whisper (tiny int8 CPU)                              |
|  4. Normalize legal terminology (BNSS, BNS, BSA, CrPC, IPC, Puttaswamy)        |
|  5. Clean up temporary files in finally block                                  |
|  6. Return { success: true, text: "...", durationSeconds: 2.1 }                |
+---------------------------------------+----------------------------------------+
                                        | Response JSON
                                        v
+--------------------------------------------------------------------------------+
|                         Node.js Gateway (Port 5000)                            |
|  Forward response to browser client                                            |
+---------------------------------------+----------------------------------------+
                                        |
                                        v
+--------------------------------------------------------------------------------+
|                                Browser Client                                  |
|  Display transcript in LiveTranscript & trigger voice turn execution           |
+--------------------------------------------------------------------------------+
```

### 3.2 Component Details

#### 3.2.1 AI Microservice (`apps/ai-service/app/services/voice/local_stt.py`)
- **Model:** `faster-whisper` (`tiny` model, int8 CPU quantization).
- **Footprint:** ~38 MB disk download, ~150 MB RAM working set.
- **Inference Latency:** ~1.35 seconds for 2.0 seconds of audio on AMD64 CPU.
- **PyAV 14+ Patch:** PyAV removed `metadata_errors` from `av.open`. A thread-safe monkey patch intercepts `av.open` and strips deprecated kwargs before delegating to the native C extension.
- **Legal Terminology Normalizer:** Automatically normalizes common speech artifacts:
  - `"bns"` / `"b n s"` $\rightarrow$ `"BNS 2023"`
  - `"bnss"` / `"b n s s"` $\rightarrow$ `"BNSS 2023"`
  - `"bsa"` / `"b s a"` $\rightarrow$ `"BSA 2023"`
  - `"crpc"` / `"c r p c"` $\rightarrow$ `"CrPC 1973"`
  - `"ipc"` / `"i p c"` $\rightarrow$ `"IPC 1860"`
  - `"iea"` / `"i e a"` $\rightarrow$ `"IEA 1872"`
  - `"puttaswamy"` $\rightarrow$ `"K.S. Puttaswamy"`
  - `"dk basu"` / `"d k basu"` $\rightarrow$ `"D.K. Basu"`

#### 3.2.2 Gateway Transcribe Controller (`apps/server/src/controllers/voice.controller.js`)
- Enforces session lookup in MongoDB: verifies session exists, is active, and is owned by `req.user._id`.
- Validates file presence and rejects files larger than 25 MB with HTTP 400.
- Forwards buffer stream with correct filename and mimetype to FastAPI internal endpoint.

#### 3.2.3 Frontend Capture (`apps/web/src/pages/VoiceAssistant/VoiceAssistantPage.jsx`)
- Uses standard W3C `MediaRecorder` API.
- Automatically selects the most optimized supported MIME type:
  `audio/webm;codecs=opus` $\rightarrow$ `audio/webm` $\rightarrow$ `audio/ogg;codecs=opus` $\rightarrow$ `audio/ogg` $\rightarrow$ `audio/mp4`.
- Collects `dataavailable` chunks and bundles into a single `Blob` upon `recorder.stop()`.
- Updates diagnostic indicators and visualizer state to reflect `transcribing` state.

---

## 4. Test Suite Execution & Verification

### 4.1 Python Unit & API Test Results
Executed using the AI service virtual environment (`apps/ai-service/.venv`):

| Test Suite | Test Case | Target | Status |
|---|---|---|---|
| `test_local_stt.py` | `test_normalize_legal_text_bns` | Terminology normalization | **PASS** |
| `test_local_stt.py` | `test_normalize_legal_text_bnss` | Terminology normalization | **PASS** |
| `test_local_stt.py` | `test_normalize_legal_text_crpc` | Terminology normalization | **PASS** |
| `test_local_stt.py` | `test_normalize_legal_text_ipc` | Terminology normalization | **PASS** |
| `test_local_stt.py` | `test_normalize_legal_text_puttaswamy`| Terminology normalization | **PASS** |
| `test_local_stt.py` | `test_normalize_legal_text_dk_basu` | Terminology normalization | **PASS** |
| `test_local_stt.py` | `test_transcribe_audio_empty_file` | Boundary condition | **PASS** |
| `test_local_stt.py` | `test_transcribe_audio_file_not_found`| Error handling | **PASS** |
| `test_local_stt.py` | `test_transcribe_audio_file_too_large`| File size limit (>25 MB) | **PASS** |
| `test_local_stt.py` | `test_transcribe_audio_valid_synthetic_wav`| Faster-Whisper pipeline | **PASS** |
| `test_voice_transcribe_api.py` | `test_transcribe_endpoint_missing_secret` | Auth rejection (HTTP 401) | **PASS** |
| `test_voice_transcribe_api.py` | `test_transcribe_endpoint_invalid_secret` | Auth rejection (HTTP 401) | **PASS** |
| `test_voice_transcribe_api.py` | `test_transcribe_endpoint_invalid_mime` | MIME validation (HTTP 400) | **PASS** |
| `test_voice_transcribe_api.py` | `test_transcribe_endpoint_valid_audio` | Full route transcription | **PASS** |

**Summary: 14/14 Python STT tests PASSED (100%).**

### 4.2 Node.js Gateway Test Results
Executed using Node test runner (`apps/server/tests/voice_transcribe.test.js`):

| Test Suite | Test Case | Target | Status |
|---|---|---|---|
| `voice_transcribe.test.js` | `transcribeAudio forwards multipart audio and returns text` | Gateway proxying | **PASS** |
| `voice_transcribe.test.js` | `transcribeAudio handles internal server error gracefully` | Error propagation | **PASS** |
| `voice_transcribe.test.js` | `transcribeAudio rejects unauthenticated internal requests` | Auth verification | **PASS** |

**Summary: 3/3 Node.js transcribe tests PASSED (100%).**

---

## 5. Security & Architectural Compliance

1. **Defense-in-Depth:** The FastAPI endpoint `/api/v1/internal/voice/transcribe` strictly validates `X-AI-Service-Secret` and rejects any unauthenticated calls.
2. **Resource Throttling:** Payloads are capped at 25 MB at both Node.js and FastAPI boundaries.
3. **Storage Hygiene:** Audio recordings are processed in memory and atomic temporary files that are deleted immediately in `finally` blocks. Zero audio binaries are persisted to MongoDB or disk.
4. **Legal Domain Preservation:** All 8 protected chat files match their baseline hashes bit-for-bit.

---

## 6. Conclusion

Milestone P0.13 Part A successfully eliminates the external cloud dependency and `network` failure of the legacy speech recognition mechanism. The new local `faster-whisper` architecture delivers private, reliable, low-latency, and legally-normalized speech transcription for the NyayaAI platform.
