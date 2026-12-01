# NyayaAI — P0.1 Backend Stabilization Report
## SSE Streaming, Production CORS & Internal AI Authentication

**Date:** 2026-11-26  
**Scope:** P0.1 Stabilization (Issues A, B, C only; `.env` files, MongoDB data, and Qdrant untouched)

---

## 1. Root Cause of Each Issue

### Issue A — Truncated SSE Stream Handling (`apps/server/src/controllers/chat.controller.js`)
1. **Mid-stream error/socket close classification:** `streamLegalChatAnswer` and the SSE stream listener did not distinguish between a failure *before* an HTTP 200 stream opened vs. a premature stream termination/socket error (`streamOpened === true`) after tokens started arriving. Any `streamErr` jumped to `catch (streamErr)` and emitted `LIVE_GENERATION_UNAVAILABLE` (`"Live legal AI generation is unavailable..."`) instead of `INCOMPLETE_AI_STREAM`.
2. **Incomplete stream lifecycle hardening:** Trailing buffered SSE frames without a final `\n\n` were not flushed on `'end'`, `'close'` without `'end'` was not handled, and `req.on('close')` client disconnect cancellation + single-finalization guard (`finalized`) were missing.
3. **Sandbox test environment factor:** In `apps/server/tests/chat.test.js`, the mock AI server binds to `127.0.0.1`; inside the sandboxed terminal proxy, direct `127.0.0.1` HTTP requests return `400 Direct IP access is not allowed`, whereas running the Node test suite outside the sandbox proxy executes the real socket stream path cleanly.
4. **Stale provider message:** `apps/ai-service/app/services/rag_service.py` line 602 still referenced `"Gemini returned no usable legal-analysis text."`.

### Issue B — Permissive Production CORS (`apps/server/src/app.js`)
The `cors` `origin` callback in `apps/server/src/app.js` (lines 45–51) unconditionally returned `callback(null, true)` for every origin—even when `NODE_ENV === 'production'` and `credentials: true`—allowing any external browser origin to make credentialed requests.

### Issue C — Weak & Inconsistent Internal AI Service Authentication (`apps/ai-service`)
1. `apps/ai-service/app/core/config.py` defaulted `AI_SERVICE_SECRET` to `"nyaya-ai-local-dev-secret"`.
2. `document_rag.py`, `case_intelligence.py`, `document_comparison.py`, and `contract_analysis.py` hardcoded fallback secrets (`"nyaya-ai-local-dev-secret"`, `"test-ai-internal-secret-contract"`) in their route-level checks.
3. Sibling routes (`chat.py`, `voice.py`, `ingestion.py`, `document_intelligence.py`, `document_processing.py`, `document_summary.py`, `fir_analysis.py`, `judgments.py`, `legal_notice_analysis.py`) used `if settings.AI_SERVICE_SECRET and x_ai_service_secret != settings.AI_SERVICE_SECRET:`, silently allowing unauthenticated access if `AI_SERVICE_SECRET` was empty, and used non-constant-time `!=` string comparison.
4. **Env Mismatch Discovered:** `AI_SERVICE_SECRET` in `apps/server/.env` (length 25) and `apps/ai-service/.env` (length 46) do not match (`Match=False`).

---

## 2. Files Modified

- `apps/server/src/controllers/chat.controller.js`
- `apps/server/src/app.js`
- `apps/ai-service/app/core/config.py`
- `apps/ai-service/app/services/rag_service.py`
- `apps/ai-service/app/api/routes/case_intelligence.py`
- `apps/ai-service/app/api/routes/chat.py`
- `apps/ai-service/app/api/routes/contract_analysis.py`
- `apps/ai-service/app/api/routes/document_comparison.py`
- `apps/ai-service/app/api/routes/document_intelligence.py`
- `apps/ai-service/app/api/routes/document_processing.py`
- `apps/ai-service/app/api/routes/document_rag.py`
- `apps/ai-service/app/api/routes/document_summary.py`
- `apps/ai-service/app/api/routes/fir_analysis.py`
- `apps/ai-service/app/api/routes/health.py`
- `apps/ai-service/app/api/routes/ingestion.py`
- `apps/ai-service/app/api/routes/judgments.py`
- `apps/ai-service/app/api/routes/legal_notice_analysis.py`
- `apps/ai-service/app/api/routes/voice.py`

---

## 3. Files Created

- `apps/server/tests/cors.test.js` — 6 tests covering production `ALLOWED_ORIGINS` / `FRONTEND_URL`, rejected origins (`403 CORS_ORIGIN_DENIED`), missing allowlist fail-closed behavior, wildcard `*` rejection, non-browser no-`Origin` requests, and dev localhost behavior.
- `apps/ai-service/app/core/internal_auth.py` — Shared `verify_internal_secret` validator.
- `apps/ai-service/tests/test_internal_auth.py` — 5 tests covering valid secret acceptance, missing header rejection (`403`), invalid secret rejection (`403`), hardcoded fallback secret rejection (`403`) across 4 internal POST routes, and fail-closed `503` when `AI_SERVICE_SECRET` is unconfigured.

---

## 4. Explanation of Each Fix

1. **SSE Stream Lifecycle (`chat.controller.js`, `rag_service.py`):**
   - Added `streamOpened`, `finalized`, `settled` promise guard, and `req.on('close', onClientClose)` cleanup.
   - Flushes any remaining SSE buffer on `'end'` and handles `'close'` cleanly.
   - When `streamOpened` is `true` and the stream terminates without `message_complete` (or errors mid-stream), persists `generationStatus: 'failed'`, avoids fabricating a completion or exposing partial unverified legal advice as `content`, emits SSE `error` with `code: 'INCOMPLETE_AI_STREAM'` and `partialContentLength`, emits `message_complete`, and ends the response exactly once.
   - Updated stale `"Gemini returned no usable legal-analysis text."` message in `rag_service.py` to `"NVIDIA Nemotron returned no usable legal-analysis text."`.

2. **Production CORS Allowlist (`app.js`):**
   - Added exported `getAllowedOrigins()` and `corsOriginValidator()`.
   - Parses `ALLOWED_ORIGINS` (comma-separated) and `FRONTEND_URL`, strips empty values and wildcard `'*'`.
   - Allows `http://localhost:5173` and `http://127.0.0.1:5173` only when `NODE_ENV !== 'production'`.
   - Allows requests without an `Origin` header (server-to-server / CLI).
   - Rejects unapproved browser origins with `403` (`CORS_ORIGIN_DENIED`) and omits `Access-Control-Allow-Origin`.

3. **Unified Fail-Closed Internal Auth (`internal_auth.py`, `config.py`, all 14 internal route files):**
   - Removed `"nyaya-ai-local-dev-secret"` default from `Settings.AI_SERVICE_SECRET` in `config.py`.
   - Created `verify_internal_secret` in `app/core/internal_auth.py`: fails closed with `503` if `settings.AI_SERVICE_SECRET` is blank, rejects missing/mismatched headers with `403`, uses `hmac.compare_digest`, and never logs secrets.
   - Replaced all route-local/inline secret checks across `case_intelligence.py`, `chat.py`, `contract_analysis.py`, `document_comparison.py`, `document_intelligence.py`, `document_processing.py`, `document_rag.py`, `document_summary.py`, `fir_analysis.py`, `ingestion.py`, `judgments.py`, `legal_notice_analysis.py`, and `voice.py`. Updated `health.py` to use `hmac.compare_digest`.

---

## 5. Security Improvements

- Eliminated credentialed cross-origin exposure in production (`credentials: true` now strictly paired with an explicit origin allowlist; wildcard `*` stripped).
- Eliminated all hardcoded internal AI service secrets (`nyaya-ai-local-dev-secret`, `test-ai-internal-secret-contract`).
- Enforced fail-closed behavior (`503`) when `AI_SERVICE_SECRET` is missing and constant-time comparison (`hmac.compare_digest`) across all internal FastAPI routes.

---

## 6. Test Results

| Suite | Command | Passed | Failed | Skipped | Notes |
|---|---|---:|---:|---:|---|
| **Node.js (`chat`, `cors`, `auth`)** | `node --test tests/chat.test.js tests/cors.test.js tests/auth.test.js` (unsandboxed so `127.0.0.1` mock server is reachable) | **53** | **0** | **0** | Includes `should mark a truncated AI stream as failed instead of inventing a completion` + 6 new `cors.test.js` tests |
| **Python AI Service** | `.\apps\ai-service\.venv\Scripts\python.exe -m unittest discover -s apps\ai-service\tests` (`PYTHONPATH=d:\NyayaAI\apps\ai-service`, cwd `d:\NyayaAI`) | **245** | **0** | **1** | Includes 5 new tests in `test_internal_auth.py`; live NVIDIA call in `test_live_rag.py` blocked by sandbox network policy and fell back as designed |

- **Frontend build:** Not re-run because no frontend files or public API contracts were changed.
- **Live NVIDIA / Qdrant:** Not tested in this task (per P0.1 scope and environment constraints).

---

## 7. Remaining Problems (Outside P0.1 Scope)

1. **Node/Python `AI_SERVICE_SECRET` mismatch in `.env` files** (see Section 8).
2. **MongoDB `judgments` collection unseeded** (16 pre-existing failures in `judgment.test.js` and `legal-research.test.js` noted in Master Audit).
3. **Qdrant service offline / unverified** (`127.0.0.1:6333` unreachable during audit).
4. **P1/P2 items** from `docs/NYAYAI_MASTER_PROJECT_AUDIT.md` (`BNSS` manual review chunks, mocked `DashboardPage`, unstarted `LegalDraftingPage`, `VirtualCourtroomPage`, `AcademyPage`, `CitizenHelpPage`, Dockerfiles).

---

## 8. Manual Environment Configuration Required

Do **not** leave mismatched secrets before starting Node.js and FastAPI together:
1. **`AI_SERVICE_SECRET` alignment:** Currently `apps/server/.env` (25 chars) and `apps/ai-service/.env` (46 chars) have different values. Set the exact same strong random secret in both files:
   ```env
   AI_SERVICE_SECRET=<same-strong-random-secret>
   ```
2. **Production CORS configuration (`apps/server/.env` in production):** Configure `ALLOWED_ORIGINS` (comma-separated) and/or `FRONTEND_URL` before deploying with `NODE_ENV=production`:
   ```env
   NODE_ENV=production
   FRONTEND_URL=https://app.nyaya-ai.in
   ALLOWED_ORIGINS=https://app.nyaya-ai.in,https://admin.nyaya-ai.in
   ```
