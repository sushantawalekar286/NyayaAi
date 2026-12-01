# NyayaAI — NVIDIA Nemotron AI Provider Migration Guide

## 1. Overview

NyayaAI's AI microservice (`apps/ai-service`) has been migrated from Google Gemini (`google-genai`) to **NVIDIA Nemotron** via the NVIDIA NIM OpenAI-compatible API (`https://integrate.api.nvidia.com/v1`).

## 2. Selected NVIDIA Models & Endpoints

| Capability | Model Identifier | Endpoint | Notes |
|---|---|---|---|
| **Chat & Legal Reasoning** | `nvidia/nemotron-3.5-bolt-e4b` | `POST /v1/chat/completions` | Used for Chatbot, Legal Research, Case Intelligence, Document Analysis, Summarization, FIR/Notice/Contract Analysis, and Voice RAG answers. |
| **Embeddings** | `nvidia/nemotron-3.5-embed-1b` | `POST /v1/embeddings` | Native **2048 dimensions**, L2-normalized. Uses asymmetric `input_type`: `"query"` for search queries and `"passage"` for document/statute chunks. |
| **Optional Reranking** | `nvidia/nemotron-3.5-rerank-8b` | `POST /v1/chat/completions` | Configured as optional (`NVIDIA_RERANK_MODEL`); not mandatory for basic RAG. |
| **Document Parsing (Investigated)** | `nvidia/nemotron-3.5-parse` | `POST /v1/chat/completions` (vision) | Multimodal page-image parser; existing `pypdf` extraction (`pdf_extractor.py`) is preserved for deterministic text/page extraction. |

## 3. Central Provider Layer (`apps/ai-service/app/services/nvidia/`)

- `nvidia_model_config.py`: Centralized model IDs, base URL, timeouts, retry limits, and 2048-dim config.
- `nvidia_error_handler.py`: Structured handling for HTTP `400`, `401`, `403`, `404`, `408`, `429` (`Retry-After`), `500`, `502`, `503`, `504`.
- `nvidia_response_parser.py`: Text/usage extraction, strict JSON parsing with fence recovery, finite/dimension/L2-norm vector validation.
- `nvidia_client.py`: `httpx`-based sync + async SSE client with bounded retries, no secret logging, and token metrics.
- `nvidia_generation_service.py`: `generate_text`, `generate_json`, and `stream_text`.
- `nvidia_embedding_service.py`: `embed_batch` with `input_type` (`query` / `passage`) and provenance tracking.

## 4. Qdrant & Embedding Dimension Migration Plan

- **Previous Gemini Dimension**: `768` (`gemini-embedding-2`, version `2.0`).
- **New NVIDIA Dimension**: `2048` (`nvidia/nemotron-3.5-embed-1b`, version `3.0-nvidia`).
- **Isolation Rule**: Gemini vectors (`768d`) and Nemotron vectors (`2048d`) MUST NEVER be mixed in the same collection.
- **Current Qdrant Status**: No collections were created or modified, and no legal vectors were ingested during this migration. When ready to ingest, initialize Qdrant collections with `2048` dimensions and `Cosine` distance, then run the approved ingestion pipeline.

## 5. Voice Pipeline Boundary

- NVIDIA Nemotron is a text generation model and does not perform audio STT or TTS.
- **Speech-to-Text**: Handled client-side via Browser Web Speech API (`SpeechRecognition` / `webkitSpeechRecognition`); server-side `streaming_stt.py` normalizes legal terms and returns `STT_NOT_CONFIGURED` if no transcript is supplied.
- **Text-to-Speech**: Handled client-side via `window.speechSynthesis` (and `TTS_NOT_CONFIGURED` is reported honestly when server TTS is disabled).
- **Legal RAG Response**: Powered by Nemotron (`rag_service.py`).

## 6. Required Local Environment Configuration

Add the following to `apps/ai-service/.env` (see `apps/ai-service/.env.example`):

```env
NVIDIA_API_KEY=your-nvidia-api-key
NVIDIA_BASE_URL=https://integrate.api.nvidia.com/v1
NVIDIA_CHAT_MODEL=nvidia/nemotron-3.5-bolt-e4b
NVIDIA_EMBEDDING_MODEL=nvidia/nemotron-3.5-embed-1b
NVIDIA_RERANK_MODEL=nvidia/nemotron-3.5-rerank-8b
NVIDIA_PARSE_MODEL=nvidia/nemotron-3.5-parse
NVIDIA_EMBEDDING_DIMENSION=2048
```
