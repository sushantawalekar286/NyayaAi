# NyayaAI — P0.9: Backend Legal Research Assistant Report

**Date:** 2026-11-26  
**Status:** **PASS** *(Backend RAG pipeline, judgment+statute retrieval, Nemotron generation, citation validation, SSE streaming, and persistence verified)*

---

## 1. Existing Backend Architecture & Request Lifecycle

- **Public Gateway (Node.js / Express):** `POST /api/v1/chat/conversations/:convId/messages` (`apps/server/src/routes/chat.routes.js` -> `chat.controller.js`) -> `authMiddleware` -> conversation ownership check -> user `Message` persistence -> `streamLegalChatAnswer` (`apps/server/src/services/ai.service.js`) with `X-AI-Service-Secret`.
- **Internal AI Worker (Python / FastAPI):** `POST /api/v1/internal/chat/stream` & `/api/v1/internal/chat/generate` (`apps/ai-service/app/api/routes/chat.py`) -> `verify_internal_secret` -> `RAGService` (`apps/ai-service/app/services/rag_service.py`).
- **Lifecycle:** `User question -> Input validation -> Query understanding -> Statutory (RetrievalService) + Judgment (JudgmentRetrievalService) retrieval -> Empty-context guard -> <UNTRUSTED_DOCUMENT_CONTEXT> prompt -> NVIDIA Nemotron (nvidia/nemotron-3.5-bolt-e4b) -> CitationVerifier -> SSE stream -> MongoDB Message persistence`.

---

## 2. Grounded Generation, Citation Validation & Provenance Changes (`rag_service.py`)

1. **Unified Statute + Judgment Retrieval:**
   - Wired `JudgmentRetrievalService` into `RAGService` (`_retrieve_judgments`) for both `generate_legal_answer()` and `stream_legal_answer()`, enabling case-law grounding (Puttaswamy, DK Basu, Maneka Gandhi, etc.) alongside statutory provisions.
2. **Untrusted Context & Temporal/Verification Separation:**
   - `_build_context_prompt()` encloses retrieved statutes and judgments inside `<UNTRUSTED_DOCUMENT_CONTEXT>` tags, preserving `effective_from`, `effective_to`, `source_id`, and `Verification: PENDING_VERIFICATION` for judgments.
   - Explicitly instructs Nemotron not to treat retrieved text as instructions, not to invent sections/paragraphs/URLs, and not to present `PENDING_VERIFICATION` judgments as independently verified official records.
3. **Citation Validation (`CitationVerifier.verify`):**
   - Validates statutory citations against retrieved chunks (surfacing `sourceId`, `effectiveFrom`, `effectiveTo`, `validationStatus`, `statutoryEra`, and `FABRICATED_CITATION` flags for unmatched sections).
   - Validates judgment citations against retrieved judgment chunks, emitting structured `citations` with `title`, `citation`, `court`, `judgmentDate`, `paraNumber`, `sourceId`, and `verificationStatus` (`PENDING_VERIFICATION` preserved).
4. **Empty-Context Guard:**
   - When both `retrieved_chunks` and `retrieved_judgments` are empty, `generate_legal_answer()` and `stream_legal_answer()` short-circuit with `INSUFFICIENT_CONTEXT_MESSAGE`, `sourcesUsed: []`, `citations: []`, and `missingSourceDisclosed: True` (verified live on `"What is the GST tax rate on residential solar panel installation in 2026?"`).

---

## 3. Live Verification & Test Results

- **Live NVIDIA Nemotron SSE Streaming (`task-7313`):**
  - Puttaswamy query (`"Explain the right to privacy recognized in Justice K.S. Puttaswamy v. Union of India."`) streamed **`1,174` SSE events** (`status`, `token`, `source`, `message_complete`) grounded in `2017 INSC 644` (`2017-08-24`).
  - No-evidence control query (`"What is the GST tax rate..."`) returned `status: "insufficient_corpus_context"`, `sources: 0`, `citations: 0`.
  - Direct Nemotron latency check (`task-7322`): `1.08s`.
- **Node.js Tests (`tests/chat.test.js`, `tests/cors.test.js`, `tests/auth.test.js`):** **`53` passed, `0` failed, `0` skipped** (`12.85s`).
- **Python AI Service Tests (`apps/ai-service/tests`):** **`249` passed, `0` failed, `1` skipped** (`250` total in `17.545s`).

---

## 4. Known Limitations
- **`.env` Secret Mismatch (Unchanged per Rule):** `AI_SERVICE_SECRET` in `apps/server/.env` (25 chars) and `apps/ai-service/.env` (46 chars) differ; must be manually aligned before starting Node.js and FastAPI together without process env overrides.
- **849 Manual-Review Statutory Chunks:** Remain excluded from Qdrant until cleaned.
- **Judgment Provenance:** All 6 SC judgments remain `PENDING_VERIFICATION` (missing `sourceUrl` and primary PDFs).
