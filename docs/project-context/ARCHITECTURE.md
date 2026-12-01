# NyayaAI Architecture

## System topology
```text
React/Vite :5173
  -> Axios (Bearer access token + refresh cookie)
Node/Express :5000 (/api/v1)
  -> MongoDB/Mongoose nyaya_ai
  -> private local object-storage directory
  -> FastAPI :8000 with X-AI-Service-Secret
Python/FastAPI
  -> Gemini API
  -> Qdrant :6333
  -> PDF/OCR/document/RAG/voice services
```

## Frontend responsibilities
- Route composition and layout in `apps/web/src/routes/AppRoutes.jsx`.
- Auth state and route guards in `apps/web/src/features/auth/`.
- API access through `apps/web/src/services/api.js` and feature-specific services.
- Pages implement dashboard, chat, research, documents, cases, voice, courtroom, drafting, academy, profile, and admin UI.

## Node.js responsibilities
- The public REST gateway and single browser-facing backend.
- Authentication, JWT access validation, refresh rotation, RBAC, and case/document access checks.
- MongoDB persistence and normalized business models.
- Private file metadata and local-storage operations.
- Auditing, rate limiting, HTTP security, and forwarding authorized AI tasks to FastAPI.
- Situation research is exposed at authenticated `POST /api/v1/research/situation`; Node validates the request and calls the internal FastAPI route with `X-AI-Service-Secret`.

## FastAPI responsibilities
- Internal-only Gemini orchestration and embeddings.
- Legal corpus ingestion/search, judgment/research retrieval, and RAG synthesis.
- Qdrant collection management and tenant-aware private document indexing.
- PDF text extraction, classification, summaries, FIR/legal-notice/contract analysis, and document comparison.
- Voice session management, internal voice HTTP/WebSocket routes, and STT/TTS abstractions.

## Authentication flow
1. Login/register returns an access token and sets a refresh cookie.
2. The React Axios instance stores the access token in memory and sends `Authorization: Bearer ...`.
3. On 401, it calls `/api/v1/auth/refresh` with credentials and retries once.
4. Node validates access tokens and loads the current active MongoDB user.
5. Controllers add owner/member/admin checks for protected resources.

## Internal AI communication
- Node defaults `AI_SERVICE_URL` to `http://localhost:8000`.
- FastAPI checks `X-AI-Service-Secret` on most internal endpoints.
- Server-supplied user/case identifiers and filters are included in AI payloads; browsers do not create provider authorization filters.
- Voice transcripts are submitted through authenticated Node routes. Node calls internal FastAPI voice HTTP routes with `X-AI-Service-Secret`; FastAPI invokes the existing RAG service and returns text/source metadata for Node persistence.

## RAG architecture
- Gemini embeddings create vectors configured for the approved model/dimension.
- Qdrant collections are `legal_statute_chunks`, `legal_judgment_chunks`, and `case_document_chunks`, with Cosine distance.
- Retrieval supports statute, judgment, and document sources.
- Private document searches must filter `owner_user_id` and `case_id`.
- A citation verifier compares generated section references and key text against retrieved chunks and reports unsupported claims/context gaps.
- Situation research reuses statutory and judgment retrieval, Nemotron structured generation, and citation verification. It only returns statutory references that match retrieved source/chunk records; judgment citations remain pending primary-source verification.

## Storage architecture
- Documents store MongoDB metadata and SHA-256 digest but not raw binary blobs.
- The current storage service saves files under `storage/private` or `PRIVATE_STORAGE_DIR` and validates storage-key paths.
- Upload/download pre-signed URLs are simulated at `https://storage.nyaya-ai.internal/...`; live S3/MinIO/R2 SDK integration is `NOT VERIFIED`/absent.

## External dependencies
- MongoDB, Qdrant, Gemini, optional SMTP, and browser microphone/speech synthesis APIs.
- Voice speech recognition and speech playback depend on browser Web Speech APIs unless explicitly configured server providers are available.
