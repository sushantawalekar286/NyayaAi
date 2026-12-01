# NyayaAI — P0.8: Test Suite Stabilization Report

**Date:** 2026-11-26  
**Status:** **PASS** *(250 tests run: 249 passed, 0 failed, 1 skipped in 16.215s)*

---

## 1. Fixes to Failing Tests

### 1.1 `tests/test_live_rag.py::test_ingestion_idempotency_two_runs`
- **Why old expectation was incorrect:** Asserted `totalChunksProcessed == 3657` and `pointsInserted == 3657`, which predated P0.5's safety policy excluding `849` manual-review statutory chunks.
- **Fix applied:** Dynamically computes `total_raw` (`3657`), `expected_manual_review` (`849`), and `expected_eligible` (`2808`) from `data/legal-corpus/processed/chunks/*_chunks.json`, then asserts Run 1 inserts `2808` and skips `849` manual-review chunks, and Run 2 inserts `0` duplicates (`pointsSkippedUnchanged == 2808`, `idempotencyVerified is True`).

### 1.2 `tests/test_legal_pipeline.py::test_qdrant_boundary_guard`
- **Why old test was flaky/incorrect:** Called `check_qdrant_status()` and `ensure_qdrant_collections()` against the live environment URL (`localhost:6333`), assuming Qdrant was offline (`service_unavailable`) and assuming `ensure_qdrant_collections()` raised `RuntimeError("Vector ingestion blocked")` (it now calls `initialize_collections()`).
- **Fix applied:** Uses an isolated `QdrantService(url="http://127.0.0.1:59999", mock_mode=False)` instance to simulate an offline Qdrant endpoint deterministically without touching real Qdrant, verifying `qdrantReachable == False`, `status == "service_unavailable"`, failed `initialize_collections()`, and `ValueError` when `force=True`.

---

## 2. New Regression Tests (`apps/ai-service/tests/test_rag_regression.py`)

Added 5 focused regression tests covering all required behaviors:
1. `test_mock_embedding_returns_2048_dimensions` — verifies 2048-d query embedding output.
2. `test_judgment_retrieval_selects_legal_judgment_chunks_and_preserves_pending_verification` — verifies `legal_judgment_chunks` collection selection, `DEFAULT_JUDGMENT_SCORE_THRESHOLD` (`0.28`), `PENDING_VERIFICATION` preservation, `sourceId` preservation, and explicit case-name boost.
3. `test_empty_retrieval_produces_no_fabricated_citations` — verifies `CitationVerifier.verify` and `RAGService` return empty `sourcesUsed` / `relevantSections` and `INSUFFICIENT_CONTEXT_MESSAGE` on empty retrieval.
4. `test_qdrant_offline_check_returns_service_unavailable` — verifies deterministic offline `service_unavailable` handling.
5. `test_manual_review_chunks_excluded_from_ingestion` — verifies `src_bnss_2023` ingests `198` eligible chunks and excludes `707` manual-review chunks.

---

## 3. Complete Test Execution Results (`task-7230`)

| Command | Scope | Total | Passed | Failed | Skipped | Duration |
|---|---|---:|---:|---:|---:|---:|
| `python -m unittest apps/ai-service/tests/test_live_rag.py apps/ai-service/tests/test_legal_pipeline.py apps/ai-service/tests/test_rag_regression.py` | Affected + New Regression Suites | 33 | **32** | **0** | **1** | 7.663s |
| `python -m unittest discover -s apps\ai-service\tests` | **Full Python AI Service Suite** | **250** | **249** | **0** | **1** | **16.215s** |

- **Environment-related skip (1):** Pre-existing live-network-gated skip in `test_live_rag.py` when sandbox policy blocks outbound `integrate.api.nvidia.com` during unit test runs.
- **Remaining failures:** **0**.
