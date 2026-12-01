# NyayaAI — P0.5: Controlled Legal Corpus Vector Ingestion Report

**Date:** 2026-11-26  
**Status:** **PASS** *(Statutory & Judgment collections populated with live 2048-d NVIDIA embeddings; 849 manual-review statutory chunks excluded; 0 case documents touched)*

---

## 1. Ingestion Pipeline & NVIDIA Embedding Verification

- **Pipeline Traced:** `data/legal-corpus/` (`legal-sources.json`, `processed/chunks/*_chunks.json`, `raw/supreme-court-judgments/*.json`) -> `VectorIngestionService` / `JudgmentIngestionService` -> `EmbeddingService` (`NvidiaEmbeddingService` -> `https://integrate.api.nvidia.com/v1`, `nvidia/nemotron-3.5-embed-1b`) -> `QdrantService.upsert_points()` -> Qdrant `127.0.0.1:6333`.
- **Live NVIDIA Embedding Probe:**
  - `BASE_URL`: `https://integrate.api.nvidia.com/v1`
  - `MODEL`: `nvidia/nemotron-3.5-embed-1b`
  - `DIM`: **2048**
  - `ALL_FINITE`: `True`, L2 norm `0.999992`
  - No synthetic, random, or mock vectors were inserted into Qdrant (`MockVectorIsolationViolation` enforced).

---

## 2. Read-Only Preflight Counts (Statutory Corpus)

| Source ID | Act Name | Total Chunks | Eligible Chunks | Excluded (`requires_manual_review`) | Invalid |
|---|---|---:|---:|---:|---:|
| `src_bns_2023` | Bharatiya Nyaya Sanhita, 2023 | 468 | **468** | 0 | 0 |
| `src_bnss_2023` | Bharatiya Nagarik Suraksha Sanhita, 2023 | 905 | **198** | **707** | 0 |
| `src_bsa_2023` | Bharatiya Sakshya Adhiniyam, 2023 | 225 | **172** | **53** | 0 |
| `src_constitution_india` | Constitution of India | 526 | **526** | 0 | 0 |
| `src_cp_act_2019` | Consumer Protection Act, 2019 | 154 | **66** | **88** | 0 |
| `src_crpc_1973` | Code of Criminal Procedure, 1973 | 827 | **826** | **1** | 0 |
| `src_ipc_1860` | Indian Penal Code, 1860 | 552 | **552** | 0 | 0 |
| **Total** | **7 Statutory Acts** | **3,657** | **2,808** | **849** | **0** |

- **Duplicate Chunk IDs:** `0`.
- **Manual-Review Exclusion Rule:** Chunks lacking a verified section heading (`not section_heading or section_heading == f"Section {section_number}"` for `section_number not in ("1", "2")`) or flagged `requiresManualReview` were excluded from ingestion in `VectorIngestionService`.

---

## 3. Controlled Ingestion & Idempotency Results

### 3.1 `legal_statute_chunks`
- **Eligible Chunks:** `2,808` (excluded `849` manual-review chunks)
- **Run 1 + Resumed Run (`task-7153`):** `1,430` + `1,378` = **2,808** points inserted; **0** failed chunks; temporal & provenance metadata preserved (`effective_from`, `effective_to`, `is_current`, `source_authority`, `amendment_date`, `publication_date`, `source_hash`, `page_number`, `validation_status`).
- **Idempotency Re-run (`STATUTE_IDEMPOTENT`):** `pointsInserted: 0`, `pointsSkippedUnchanged: 2,808`, `collectionCounts.legal_statute_chunks: 2,808`.

### 3.2 `legal_judgment_chunks`
- **Source Corpus:** 6 Supreme Court JSON files (`27` chunks: `15` authoritative paragraphs + `6` `ratioDecidendi` + `6` `courtReasoning`).
- **Provenance Handling:** Because all 6 JSONs lack `sourceUrl` and `primaryPdfSource`, `JudgmentIngestionService` explicitly tags every point with `"verification_status": "PENDING_VERIFICATION"` and `"missing_provenance": ["sourceUrl", "primaryPdfSource"]` (never falsely marked `VERIFIED`).
- **Run 1 (`task-7138`):** `pointsInserted: 27`, `failedChunks: []`, `collectionPointCount: 27`.
- **Idempotency Re-run (`JUDGMENT_IDEMPOTENT`):** `pointsInserted: 0`, `pointsSkippedUnchanged: 27`, `collectionPointCount: 27`.

### 3.3 `case_document_chunks`
- **Points Count:** **0** (strictly untouched; no user case documents ingested).

---

## 4. Remaining Blockers / Limitations
1. **849 Manual-Review Statutory Chunks Excluded:** Notably **707 of 905 BNSS chunks** (including sections whose headings were not cleanly parsed from the Gazette PDF, such as BNSS Section 482) are excluded until manually reviewed and cleaned.
2. **Judgment Provenance Gap:** All 27 judgment chunks remain `PENDING_VERIFICATION` until `sourceUrl` and primary judgment PDFs are attached.
