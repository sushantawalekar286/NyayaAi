# Chapter 14 — Implementation Details

## 14.1 Monorepo Structure & Orchestration

Root [package.json](../../package.json) defines npm workspaces (`apps/web`, `apps/server`) plus Python orchestration scripts powered by `concurrently`:
- `npm run dev:all`: Launches Vite (`5173`), Express (`5000`), and Uvicorn FastAPI (`8000`).
- `apps/ai-service/.venv/Scripts/python.exe`: Executes FastAPI, ingestion CLI (`scripts/ingest_sc_kb.py`), and `pytest` cleanly without triggering Windows PowerShell script execution restrictions.

## 14.2 Document Extraction & OCR Fallback Pipeline

`apps/ai-service/app/services/document_extractor.py` and PDF ingestion helpers (`sc_kb_ingestion_service.py`) support both digital-native and scanned Indian legal PDFs:
1. **Fast Native Extraction**: Extracts embedded Unicode text layer via `pypdf` (`pypdf >= 5.0.0`).
2. **Scanned Page Detection & OCR Fallback**: Pages with minimal or empty extracted characters trigger page rendering via `pypdfium2` + `Pillow` and optical recognition via `rapidocr-onnxruntime` (with `pytesseract` fallback support), recording exact `extraction_method` (`pdf_text`, `ocr`, `hybrid`) and quality status (`ocrCompletedDocuments: 21`, `ocrLowQualityDocuments: 28` observed in live SC ingestion state).
3. **Structured Chunking**: Clean paragraphs are segmented cleanly with token/character bounds and stamped with document SHA-256 hashes, page spans, statutory metadata, and corpus provenance before batch embedding (`nvidia/nemotron-3.5-embed-1b`, batch size `16`).

## 14.3 Hardened Multipart File Parser & Private Storage

To minimize external parser surface area, `apps/server/src/middleware/upload.middleware.js` parses `multipart/form-data` streams directly in Node.js Buffers, strictly enforcing single `file` field presence, MIME allowlists, and `MAX_FILE_SIZE`. Files are persisted via `storage.service.js` outside Express static roots with path-traversal protection (`resolveStoragePath`) and zero raw binary storage in MongoDB.

## 14.4 Deterministic Situation Research Repair (`Phase 17`)

In `apps/ai-service/app/services/situation_research_service.py`:
- Strict camelCase system prompts instruct `nvidia/nemotron-3.5-bolt-e4b` to emit unwrapped JSON matching Pydantic v2 models (`FactExtractionOutput`, `ProsecutionAnalysisOutput`, `DefenceAnalysisOutput`).
- If initial JSON decoding or Pydantic validation fails (e.g., string instead of list on `applicabilityConditions` or `"N/A"` strings in `legalBasis`), a deterministic normalizer (`_normalize_*`) and one targeted LLM repair call run; if the repaired response still fails validation, a safe deterministic fallback preserves grounded facts rather than accepting corrupted legal structures or hallucinated citations.

## 14.5 Real-Time Voice Pipeline Engineering (`Phase 15`)

- `apps/web/src/pages/VoiceAssistant/audioUtils.js` creates an `AudioWorklet` capturing mono microphone PCM, resampled to `16,000 Hz` Int16 frames, paired with RMS level monitoring for UI visualizers (`AudioVisualizer.jsx`).
- `apps/server/src/services/voice.ws.gateway.js` forwards binary PCM upstream while listening for FastAPI JSON events (`connected`, `input_transcription`, `output_transcription`, `audio_chunk`, `turn_complete`, `interrupted`, `error`), queueing initial frames cleanly while upstream WS connects, and writing completed turns directly to MongoDB.
- On Windows hosts lacking `GEMINI_API_KEY`, `local_pcm_tts.py` runs a persistent PowerShell `System.Speech.SpeechSynthesizer` child process streaming signed `24 kHz` mono 16-bit PCM frames back identically to the WebSocket protocol used by cloud native audio.
