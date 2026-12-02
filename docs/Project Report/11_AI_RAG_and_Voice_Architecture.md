# Chapter 11 — AI, RAG, and Real-Time Voice Architecture

## 11.1 Retrieval-Augmented Generation (RAG) & `CitationVerifier`

As visualized in [diagrams/ai_rag_flow_diagram.md](diagrams/ai_rag_flow_diagram.md), Nyaya AI's `RAGService` (`apps/ai-service/app/services/rag_service.py`) operates as a strict multi-step pipeline rather than unconstrained prompting:

1. **Server Corpus Context Binding**: FastAPI middleware extracts `X-Legal-Corpus` (`ACADEMIC_NON_COMMERCIAL` or `COMMERCIAL_ELIGIBLE`) into `active_legal_corpus_var`.
2. **Dense Query Embedding**: User queries are embedded into `2048`-dimensional vectors via `nvidia/nemotron-3.5-embed-1b`.
3. **Corpus-Isolated Vector Retrieval**:
   - In `ACADEMIC_NON_COMMERCIAL` mode: searches `academic_legal_statute_chunks`, `academic_legal_judgment_chunks`, and `academic_legal_qa_chunks` (preserving `SECONDARY_QA_REFERENCE_NOT_PRIMARY_AUTHORITY` attribution).
   - In `COMMERCIAL_ELIGIBLE` mode: queries `commercial_legal_*` strictly with payload filters `corpus_id == COMMERCIAL_ELIGIBLE AND commercial_use_allowed == True` plus Python post-filtering; zero fallback to academic data occurs (`INSUFFICIENT_COMMERCIAL_EVIDENCE` when empty).
   - When a `caseId` is attached: adds tenant-isolated lookup in `case_document_chunks` filtered by `owner_user_id` + `case_id`.
4. **Reranking & Synthesis**: Context chunks are scored via `nvidia/nemotron-3.5-rerank-8b` and synthesized with `nvidia/nemotron-3.5-bolt-e4b` using structured prompt templates separating colonial (`IPC/CrPC/IEA`) and post-July-2024 (`BNS/BNSS/BSA`) frameworks.
5. **Substantive Citation Audit (`CitationVerifier`)**: Inspects the generated response against retrieved source chunks, flags any ungrounded citations, marks unverified BSA-to-IEA mappings `pending_verification`, and appends the mandatory legal disclaimer.

## 11.2 Multi-Stage Situation Research & Schema Repair

Implemented in `apps/ai-service/app/services/situation_research_service.py`:
- **Stage 1 (`FactExtractionOutput`)**: Assigns stable IDs (`F1`, `F2`...) and labels items `USER_REPORTED`, `AI_INFERRED`, or `UNKNOWN` so user allegations are never presented as proven judicial facts.
- **Stage 2 (`ProsecutionAnalysisOutput`)**: Identifies candidate statutory provisions grounded strictly in retrieved context (`actCode`, `section`, `sourceId`, `chunkId`).
- **Stage 3 (`DefenceAnalysisOutput`)**: Evaluates independent exceptions, evidentiary gaps, limitation issues, and uncertainties.
- **Resilience (`Phase 17` Repair Hardening)**: Model responses undergo strict JSON parsing, camelCase normalization, one targeted LLM schema-repair pass if Pydantic v2 validation fails, and deterministic structured fallback synthesis so UI research screens remain reliable without accepting invalid schemas.

## 11.3 Real-Time Full-Duplex PCM Voice Architecture

Illustrated in [diagrams/voice_ai_sequence_diagram.md](diagrams/voice_ai_sequence_diagram.md):
1. **Authenticated Upgrade (`voice.ws.gateway.js`)**: Validates JWT, active user role, active `VoiceSession` ownership in MongoDB, short-lived HMAC `sessionToken`, and `AI_SERVICE_SECRET`, then opens a server-to-server WebSocket to FastAPI `/ws/internal/voice/{sessionId}`.
2. **Browser Web Audio Worklets (`audioUtils.js` + `VoiceAssistantPage.jsx`)**: Captures microphone audio, downsamples float PCM to `16 kHz` Int16 frames, computes RMS energy, and queues incoming `24 kHz` response chunks seamlessly into Web Audio `AudioBufferSourceNode` chains.
3. **Dual-Engine FastAPI Execution (`voice.py`)**:
   - **`local_pcm_rag` (Active Default when `GEMINI_API_KEY` is blank)**: Runs real-time noise suppression (`noise_suppression.py`), VAD (`vad_service.py`), local `faster-whisper` transcription (`local_stt.py`), RAG legal answer generation, and native Windows `System.Speech` `24 kHz` 16-bit mono PCM synthesis (`local_pcm_tts.py`).
   - **`gemini_live` (Optional Cloud Native Audio)**: Activates via `gemini_live_bridge.py` (`gemini-2.5-flash-native-audio-preview-12-2025`) when configured.
4. **Barge-In & Persistence**: Client `interrupt` frames immediately halt outgoing TTS chunks and flush browser playback buffers; Node.js persists finalized user/assistant transcripts and latency telemetry directly to MongoDB `voice_sessions`.
