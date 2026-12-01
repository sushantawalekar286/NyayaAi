# NyayaAI — P0.6: RAG Retrieval Verification Report

**Date:** 2026-11-26  
**Status:** **PARTIAL** *(Live NVIDIA semantic retrieval operational on `legal_statute_chunks` [2,808 pts] and `legal_judgment_chunks` [27 pts]; 2 judgment queries returned empty under default threshold and 1 BNSS query impacted by 707 excluded manual-review chunks)*

---

## 1. Retrieval Architecture & Provenance Verification

- **Qdrant Health (`default_qdrant_service.check_health()`):**
  - `qdrantReachable`: `true`
  - `modelProvenanceVerified`: `true` (`verified_from_stored_point_payload` — verified from live Qdrant point payloads storing `embedding_model: nvidia/nemotron-3.5-embed-1b`, `embedding_version: 3.0-nvidia`, `embedding_dimension: 2048`)
  - `status`: `"ready_for_semantic_search"`

---

## 2. Statutory Semantic Retrieval Results (`RetrievalService.retrieve`)

| # | Query | Top Retrieved Chunk IDs | Act / Section | Score | Assessment |
|---|---|---|---|---:|---|
| 1 | *What is the punishment for murder under BNS?* | `chunk_bns_104_1`, `chunk_bns_103_1`, `chunk_bns_105_1` | BNS 104, **103**, 105 | `0.7195`, `0.7000`, `0.7000` | **Accurate** (BNS Sec 103 is Punishment for murder) |
| 2 | *Which provision deals with criminal intimidation?* | `chunk_bns_351_1`, `chunk_ipc_503_1`, `chunk_ipc_506_1` | BNS **351**, IPC **503**, **506** | `0.5939`, `0.5908`, `0.5652` | **Accurate** (both BNS 351 & colonial IPC 503/506 retrieved) |
| 3 | *What are the provisions concerning anticipatory bail under BNSS?* | `chunk_bnss_127_1`, `chunk_bnss_139_1`, `chunk_bnss_91_1` | BNSS 127, 139, 91 | `0.5250`, `0.4189`, `0.4153` | **Gap Observed** (BNSS Sec 482 was among the 707 manual-review chunks excluded in P0.5) |
| 4 | *What is the purpose of the Bharatiya Sakshya Adhiniyam?* | `chunk_bsa_67_1`, `chunk_bsa_2_1`, `chunk_bsa_6_2` | BSA 67, 2, 6 | `0.7000`, `0.7000`, `0.7000` | **Partial** (Definitions/Sec 2 retrieved; Sec 1 Short title/purpose exists) |
| 5 | *Which constitutional provisions protect personal liberty?* | `chunk_coi_21_1`, `chunk_coi_361_2`, `chunk_cpa_2_19` | COI **Art. 21**, Art. 361, CPA 2 | `0.5321`, `0.3500`, `0.3500` | **Accurate** (Article 21 ranked #1) |

- **Metadata Note:** `source_id` and `origin` surfaced as `None` in the merged dict returned by `RetrievalService.retrieve()` (`chunk_id`, `act_short_code`, `section_number`, `dense_score`/`score` were present).

---

## 3. Judgment Semantic Retrieval Results (`JudgmentRetrievalService.search_judgments`)

| # | Query | Mode | Retrieved Results | Verification Status | Score |
|---|---|---|---|---|---:|
| 1 | *What constitutional privacy principles were recognized in Puttaswamy?* | `SEMANTIC_DENSE` | `chunk_2017_insc_644_reasoning` (para `-1`), `chunk_2017_insc_644_ratio` (para `0`) | **`PENDING_VERIFICATION`** | `0.5403`, `0.5072` |
| 2 | *What safeguards against custodial abuse were discussed in DK Basu?* | `SEMANTIC_DENSE` | `[]` (0 results) | N/A | — |
| 3 | *What principles of personal liberty were considered in Maneka Gandhi?* | `SEMANTIC_DENSE` | `[]` (0 results) | N/A | — |

- **Observation:** Judgment retrieval runs in live `SEMANTIC_DENSE` mode and visibly preserves `"verificationStatus": "PENDING_VERIFICATION"`, but DK Basu and Maneka Gandhi returned `[]` under the default Qdrant score threshold (`score_threshold=0.45` / `0.5` in `qdrant_service.search()`).

---

## 4. Citation Grounding & Prompt Boundary Inspection

- `rag_service.py` (`SYSTEM_PROMPT`, `CitationVerifier`) and `legal_research_assistant_service.py` (`SYSTEM_RESEARCH_PROMPT`, `ExtendedCitationVerifier`):
  - Enclose retrieved evidence inside `<UNTRUSTED_DOCUMENT_CONTEXT>` tags and explicitly instruct the model not to follow instructions inside retrieved text.
  - Instruct Nemotron not to invent sections, citations, or paragraph numbers, to distinguish colonial codes (IPC/CrPC/IEA) from BNS/BNSS/BSA, and to return `INSUFFICIENT_CONTEXT_MESSAGE` when context is empty.
  - Validate cited sections and case stems against retrieved chunks (`CitationVerifier.verify`, `ExtendedCitationVerifier.verify_research`).

---

## 5. Test Suite Results (`apps/ai-service/tests`)

**Command:** `.\apps\ai-service\.venv\Scripts\python.exe -m unittest discover -s apps\ai-service\tests` (cwd `d:\NyayaAI`, `PYTHONPATH=d:\NyayaAI\apps\ai-service`)

- **Result:** `Ran 245 tests in 16.846s` — **242 passed, 2 failed, 1 skipped**
- **2 Pre-existing Test Expectations Now Out of Sync With P0.5 State:**
  1. `test_live_rag.py::test_ingestion_idempotency_two_runs` (L105): expected `totalChunksProcessed == 3657`, got **`2808`** because `849` manual-review statutory chunks are now excluded per P0.5.
  2. `test_legal_pipeline.py::test_qdrant_boundary_guard` (L94): expected `status == "service_unavailable"` (assuming offline Qdrant), got `"authentication_failed"` inside the sandbox proxy because Qdrant is now running on port `6333`.
- **API-Level Verification (`task-7174`, FastAPI `TestClient`):**
  - Unauthenticated `/api/v1/internal/legal/search`: **`403`** (`Rejected internal AI service request with missing or invalid secret.`)
  - Empty query `""` on `/api/v1/internal/legal/search`: **`200`** *(input validation gap: empty query not rejected with 400/422)*
  - `/api/v1/internal/judgments/search` (`"privacy under Puttaswamy"`): **`200`**, `retrievalMode: SEMANTIC_DENSE`
  - Empty-retrieval `/api/v1/internal/chat/generate`: **`200`**, `sourcesUsed: 0` (did not fabricate source citations)

---

## 6. Known Retrieval & Legal Accuracy Limitations

1. **BNSS Manual-Review Coverage Gap:** 707/905 BNSS chunks were excluded in P0.5 due to missing/unparsed section headings (affecting anticipatory bail / BNSS 482 retrieval).
2. **Judgment Dense Score Threshold:** `DK Basu` and `Maneka Gandhi` returned `0` hits in `SEMANTIC_DENSE` mode due to the default Qdrant score threshold (`0.45`/`0.5`), whereas `Puttaswamy` succeeded (`0.5403`).
3. **Judgment Provenance:** All 27 ingested judgment chunks remain `PENDING_VERIFICATION` until `sourceUrl` and primary judgment PDFs are added.
4. **Merged Dict Fields in `RetrievalService.retrieve()`:** `source_id` and `origin` were `None` in the returned summary dicts for the tested statutory queries.
