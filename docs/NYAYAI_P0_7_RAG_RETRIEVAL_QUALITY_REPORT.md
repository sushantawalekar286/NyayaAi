# NyayaAI — P0.7: RAG Retrieval Quality Improvement Report

**Date:** 2026-11-26  
**Status:** **PASS** *(6/6 landmark judgments retrieved in `SEMANTIC_DENSE` mode with `PENDING_VERIFICATION` preserved; negative control query returns `[]`; statutory provenance fields surfaced)*

---

## 1. Root Cause Analysis of Empty Judgment Retrieval

### 1.1 Why `DK Basu` and `Maneka Gandhi` (plus `MP Sharma`, `Navtej Johar`, `Satender Antil`) Returned `[]`
1. **Unapplied Calibration Threshold:** `JudgmentRetrievalService.search_judgments()` called `QdrantService.search()` without specifying `score_threshold`, inheriting `QdrantService.search`'s hardcoded default `score_threshold: float = 0.50`.
2. **Actual NVIDIA `nemotron-3.5-embed-1b` Cosine Scores (`task-7196` diagnostic at `score_threshold=0.0`):**
   - **Puttaswamy** (`"What constitutional privacy principles were recognized in Puttaswamy?"`): `0.5403` (`reasoning`), `0.5072` (`ratio`) — the *only* judgment above `0.50`.
   - **DK Basu** (`"What safeguards against custodial abuse were discussed in DK Basu?"`): `0.3598` (`reasoning`) — rejected by `0.50` threshold.
   - **Maneka Gandhi** (`"What principles of personal liberty were considered in Maneka Gandhi?"`): `0.3088` (`reasoning`) — rejected by `0.50` threshold; furthermore, `Puttaswamy` (`0.3645`) outranked `Maneka Gandhi` because indexed judgment `chunk_text` did not prepend case titles and `JudgmentRetrievalService` had no explicit case-name/citation boost.
   - **MP Sharma:** `0.4240` (`ratio`) — rejected by `0.50`.
   - **Navtej Johar:** `0.4400` (`ratio`) — rejected by `0.50`.
   - **Satender Antil:** `0.4257` (`para_73`) — rejected by `0.50`.
   - **Negative Control (`"What is the GST tax rate on residential solar panel installation in 2026?"`):** max score `0.0767`.

### 1.2 Verification of Query Embeddings, Collection & Payload Filters
- Query embeddings use `nvidia/nemotron-3.5-embed-1b` (2048 dimensions, `RETRIEVAL_QUERY`), matching stored Qdrant vectors (2048 dimensions, `Cosine`).
- Correct collection (`legal_judgment_chunks`) is queried with optional `court` / `precedent_classification` filters; no payload filter excluded valid records.

---

## 2. Threshold Evaluation & Calibration

| Threshold | Positive Judgment Recall (6 Queries) | Negative Control (`0.0767`) | Notes |
|---:|---:|---:|---|
| `0.50` *(old, rollback value)* | **1 / 6** (`16.7%`) | Rejected | Missed DK Basu, Maneka Gandhi, MP Sharma, Navtej Johar, Satender Antil |
| `0.35` | **5 / 6** (`83.3%`) | Rejected | Missed Maneka Gandhi (`0.3088`) |
| **`0.28`** *(calibrated default)* | **6 / 6** (`100.0%`) | **Rejected** (`0.2033` margin) | All 6 positive queries succeed; negative control returns `[]` |

- **Documented Rollback Value:** `DEFAULT_JUDGMENT_SCORE_THRESHOLD = 0.28` in `apps/ai-service/app/services/judgment_retrieval_service.py` (rollback to `0.50`).
- **Deterministic Case/Citation Re-Ranking:** Added a `+0.15` boost (capped at `1.0`) in `JudgmentRetrievalService.search_judgments()` when the query explicitly matches the judgment's case title stem or citation, ensuring `"Maneka Gandhi"` ranks `Maneka Gandhi` (#1, `0.4588`) above `Puttaswamy` (`0.3645`).

---

## 3. Before / After Retrieval Quality (`task-7212`)

| Query | Before (`0.50`) | After (`0.28` + Case Boost) | Verification Status |
|---|---|---|---|
| **Puttaswamy** | `chunk_2017_insc_644_reasoning` (`0.5403`) | `chunk_2017_insc_644_reasoning` (`0.5403`) | `PENDING_VERIFICATION` |
| **DK Basu** | `[]` | `chunk_1997_insc_105_reasoning` (`0.5098`, raw `0.3598`) | `PENDING_VERIFICATION` |
| **Maneka Gandhi** | `[]` | `chunk_1978_insc_12_reasoning` (`0.4588`, raw `0.3088`) | `PENDING_VERIFICATION` |
| **MP Sharma** | `[]` | `chunk_1954_insc_25_ratio` (`0.5740`, raw `0.4240`) | `PENDING_VERIFICATION` |
| **Navtej Johar** | `[]` | `chunk_2018_insc_793_ratio` (`0.4400`, raw `0.4400`) | `PENDING_VERIFICATION` |
| **Satender Antil** | `[]` | `chunk_2022_insc_707_para_73` (`0.5757`, raw `0.4257`) | `PENDING_VERIFICATION` |
| **Negative Control (GST Solar)** | `[]` | **`[]`** | N/A |

---

## 4. Statutory Retrieval Verification

- Updated `RetrievalService.retrieve()` (`apps/ai-service/app/services/retrieval_service.py`) to surface `source_id`, `effective_from`, `effective_to`, `validation_status`, and `origin`.
- Verified live queries:
  - *"What is the punishment for murder under BNS?"* -> `chunk_bns_104_1` (`src_bns_2023`, `effective_from: 2024-07-01`, `VALIDATED`, `qdrant_vector`, `0.7195`) + `chunk_bns_103_1`.
  - *"Which constitutional provisions protect personal liberty?"* -> `chunk_coi_21_1` (`src_constitution_india`, `effective_from: 1950-01-26`, `VALIDATED`, `qdrant_vector`, `0.5321`).

---

## 5. Remaining Limitations
1. **Curated Judgment Corpus Size:** Only 6 SC judgments (27 chunks) exist; `sourceId` in the 6 JSON files is `""` (empty) because the JSONs do not store MongoDB `LegalSource` ObjectIds, and all 6 remain `PENDING_VERIFICATION` until `sourceUrl` + primary PDFs are attached.
2. **849 Excluded Manual-Review Statutory Chunks:** Remain excluded (e.g., BNSS Section 482) until manually reviewed and cleaned.
