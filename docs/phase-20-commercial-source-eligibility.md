# Phase 20 – Commercial Source Eligibility & Dataset Classification Report

> **Date:** 2026-12-01  
> **Commercial Deployment Readiness:** **`NOT_APPROVED`** (Commercial Qdrant corpus holds **`0`** vectors)  
> **Governance Standard:** Review and classify every dataset & historical seed honestly. Do **not** infer public-domain or commercial permission without documented legal evidence.

---

## 1. Complete Source-by-Source Classification Matrix

| Dataset / Source Group | Local Artifacts / DB Records | Vector Count (Pre-Pilot Baseline) | Declared Source / URL | Declared Licence | Phase 20 Classification | Assigned Corpus | Commercial Eligibility & Rationale |
|---|---|---|---|---|---|---|---|
| **Dataset A: Indian Supreme Court Judgments** | `archive.zip` (`48,294` PDFs, `judgments.csv` `47,400` rows; `171` tracked in `sc_knowledge_documents`) | `4,679` (`legal_judgment_chunks` -> `academic_legal_judgment_chunks`) | `https://www.kaggle.com/datasets/vangap/indian-supreme-court-judgments` | `CC BY-NC-SA 4.0` | **`NON_COMMERCIAL_ONLY`** | `ACADEMIC_NON_COMMERCIAL` | **Blocked (`NOT_APPROVED` for Commercial).** Explicit NonCommercial + ShareAlike clauses prohibit monetized/commercial use and override/block internal admin flags. |
| **Dataset B: IndicLegalQA (`10K` + `10K_Revised`)** | `IndicLegalQA Dataset_10K.json`, `_10K_Revised.json` (`10,841` unique pairs in `indic_legal_qa_records`) | `10,841` (`indic_legal_qa_chunks` -> `academic_legal_qa_chunks`) | `https://huggingface.co/datasets/L-NLProc/IndicLegalQA` | `CC BY 4.0` | **`REVIEW_REQUIRED`** | `ACADEMIC_NON_COMMERCIAL` (Secondary QA Only) | **Blocked pending review.** While CC BY 4.0 permits commercial use with attribution, underlying referenced case facts/judgments and legal-accuracy risk require counsel review; retained `SECONDARY_QA_REFERENCE_NOT_PRIMARY_AUTHORITY`. |
| **Dataset C1: Existing Statutes (7 Central/Constitutional Acts)** | PDFs in `data/legal-corpus/raw/*`; `13` records in `legal_sources`, `2,517` in `legal_provisions` | `2,808` (`legal_statute_chunks` -> `academic_legal_statute_chunks`) | `legislative.gov.in`, `mha.gov.in`, `indiacode.nic.in`, `consumeraffairs.nic.in` | `MISSING` (no licence field on vectors or `legal_sources`) | **`REVIEW_REQUIRED`** | `ACADEMIC_NON_COMMERCIAL` | **Not auto-promoted.** Official Indian statutory websites indicate government origin (Section 52(1)(q) Copyright Act), but portal/Gazette commercial redistribution & attribution terms are not yet formally documented with `permission_evidence_ref`. |
| **Dataset C2: Historical Judgment Seeds (6 Landmark SC Cases)** | JSON files in `data/legal-corpus/raw/supreme-court-judgments`; `6` records in `judgments` (`M.P. Sharma`, `Maneka Gandhi`, `D.K. Basu`, `Puttaswamy`, `Navtej Johar`, `Satender Antil`) | `27` (`legal_judgment_chunks` -> `academic_legal_judgment_chunks`) | Handwritten/seed JSONs (`officialUrl: null`, `licenseId: null` in `judgments`) | `MISSING` | **`REVIEW_REQUIRED`** | `ACADEMIC_NON_COMMERCIAL` | **Not auto-promoted.** Curated headnote summaries/seeds lack verified source PDF provenance & licence documentation. |
| **Commercial Verified Sources** | None ingested yet | **`0`** (`commercial_legal_*`) | N/A | N/A | N/A | `COMMERCIAL_ELIGIBLE` | Remains intentionally empty (`0` points) until verified official sources (e.g., e-SCR official Supreme Court feed / cleared IndiaCode Gazette XML/PDF with documented legal sign-off) are onboarded. |

---

## 2. Detailed Statute Breakdown (Existing `2,808` Vectors in `legal_statute_chunks`)

| Source ID | Act / Title | Vectors | Observed URL in `legal-sources.json` / `legal_sources` | Commercial Status |
|---|---|---|---|---|
| `src_crpc_1973` | Code of Criminal Procedure, 1973 | `826` | `https://www.indiacode.nic.in/handle/123456789/16225` | `REVIEW_REQUIRED` |
| `src_ipc_1860` | Indian Penal Code, 1860 | `552` | `https://www.indiacode.nic.in/handle/123456789/2263` | `REVIEW_REQUIRED` |
| `src_constitution_india` | Constitution of India | `526` | `https://legislative.gov.in/constitution-of-india/` | `REVIEW_REQUIRED` |
| `src_bns_2023` | Bharatiya Nyaya Sanhita, 2023 | `468` | `https://www.mha.gov.in/sites/default/files/250883_english_01042024.pdf` | `REVIEW_REQUIRED` |
| `src_bnss_2023` | Bharatiya Nagarik Suraksha Sanhita, 2023 | `198` | `https://www.mha.gov.in/sites/default/files/250882_english_01042024.pdf` | `REVIEW_REQUIRED` |
| `src_bsa_2023` | Bharatiya Sakshya Adhiniyam, 2023 | `172` | `https://www.mha.gov.in/sites/default/files/250884_english_01042024.pdf` | `REVIEW_REQUIRED` |
| `src_cp_act_2019` | Consumer Protection Act, 2019 | `66` | `https://consumeraffairs.nic.in/sites/default/files/CP%20Act%202019.pdf` | `REVIEW_REQUIRED` |
| **Total Statutes** | **7 Enactments** | **`2,808`** | Official `.gov.in` / `.nic.in` URLs | **`REVIEW_REQUIRED` (`0` in Commercial)** |

---

## 3. Recommended Legal & Sourcing Roadmap for Future Commercial Eligibility

To populate `COMMERCIAL_ELIGIBLE` legitimately in the future:

1. **Direct Government Acquisition for Statutes (`commercial_legal_statute_chunks`):**
   - Document formal Indian Copyright Act Section 52(1)(q)(i)/(ii) verification memo for Gazette/IndiaCode/Legislative Department PDFs, store `permission_evidence_ref`, obtain Admin + Counsel review, and re-ingest into `commercial_legal_statute_chunks` with `PUBLIC_DOMAIN_VERIFIED`.
2. **Official Primary Court Sourcing for Judgments (`commercial_legal_judgment_chunks`):**
   - Replace Kaggle `archive.zip` (`CC BY-NC-SA 4.0`) with direct acquisition from official **Supreme Court of India e-SCR / SCI official judgment portals** (checking robots/ToS and Section 52(1)(q)(iv) statutory terms), OR purchase commercial legal API/archive licensing with written rights attached via `permission_evidence_ref`.
3. **Counsel Review on IndicLegalQA Attribution (`indic_legal_qa`):**
   - If kept for commercial secondary search assistance, record explicit legal counsel sign-off verifying UI/API CC BY 4.0 attribution (`L-NLProc/IndicLegalQA`) and confirming answer paraphrases do not incorporate third-party proprietary headnotes.
4. **Commercial Operational Mode Cutover:**
   - Set `NYAYA_DEPLOYMENT_CORPUS=COMMERCIAL_ELIGIBLE` only after verifying `commercial_legal_*` collections contain cleared authorities. Until then, `COMMERCIAL_ELIGIBLE` safely returns `INSUFFICIENT_COMMERCIAL_EVIDENCE` with zero leakage from academic sources.
