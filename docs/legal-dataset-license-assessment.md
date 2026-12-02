# Legal Dataset Commercial Deployment & Licence Assessment

> **Governance Status:** **ASSESSMENT & REVIEW REPORT ONLY**  
> **Commercial Clearance Granted:** **NO (`NOT_APPROVED` for Commercial Production Deployment)**  
> **Last Reviewed:** 2026-12-01  
> **Scope:** Supreme Court of India legal datasets present in `D:\NyayaAI` for RAG knowledge base integration.

---

## 1. Executive Decision Summary

| Dataset ID | Dataset Name | Local Artifacts | Observed Declared License | Technical KB Role | Current Commercial Deployment Status | Operational Safeguard in Code |
|---|---|---|---|---|---|---|
| `kaggle_sc_judgments` | Indian Supreme Court Judgments | `archive.zip` (`5,117,803,038` bytes; `48,294` PDFs + `judgments.csv` with `47,400` rows) | **CC BY-NC-SA 4.0** (Kaggle dataset metadata) | Primary Binding Judgment Source (`legal_judgment_chunks`) | **`NON_COMMERCIAL_ONLY`** / **`NOT_APPROVED`** | Full-scale ingestion & commercial deployment blocked by `LicenseSafeguardError` (`deploymentApproved: false`, `commercialUseAllowed: false`) unless non-commercial use is explicitly acknowledged or formal legal permission is recorded |
| `indic_legal_qa` | IndicLegalQA (`10K` + `10K_Revised`) | `IndicLegalQA Dataset_10K.json` (`4,969,678` bytes, `10,002` rows), `IndicLegalQA Dataset_10K_Revised.json` (`4,997,539` bytes, `10,000` rows), `IndicLegalQA Dataset.zip` (`1,733,830` bytes) | **CC BY 4.0** (HuggingFace `L-NLProc/IndicLegalQA`) | Secondary QA Retrieval Reference (`indic_legal_qa_chunks`) | **`REVIEW_REQUIRED`** | Permitted with attribution (`APPROVED_WITH_ATTRIBUTION` for development/research) & strictly isolated under `SECONDARY_QA_REFERENCE_NOT_PRIMARY_AUTHORITY`; commercial launch requires counsel verification of attribution & downstream source provenance |

**Bottom Line:**  
Do **not** deploy Nyaya AI commercially using vectors, excerpts, or derived indices built from `archive.zip` (`kaggle_sc_judgments`) under its current **CC BY-NC-SA 4.0** dataset terms without obtaining explicit commercial permission/re-sourcing directly from official public-domain Supreme Court sources (e.g., e-SCR / SCI official portal) and formal legal counsel sign-off.

---

## 2. Dataset-by-Dataset Licence & Legal Risk Analysis

### 2.1 Dataset A: Indian Supreme Court Judgments (`kaggle_sc_judgments`)

- **Declared Source & Licence:**  
  - Source URL recorded in `sc_kb_discovery_service.py`: `https://www.kaggle.com/datasets/vangap/indian-supreme-court-judgments`  
  - Declared Licence ID: **Creative Commons Attribution-NonCommercial-ShareAlike 4.0 International (`CC BY-NC-SA 4.0`)**
  - Local Archive Size: `5.12 GB` (`5,117,803,038` bytes compressed, `5,677,787,344` bytes uncompressed across `48,294` PDFs; `46,213` EN/unspecified and `1,187` regional-language rows in `judgments.csv`).

- **Why `CC BY-NC-SA 4.0` Blocks Commercial Deployment:**
  1. **NonCommercial (`NC`) Restriction:**  
     Under CC BY-NC-SA 4.0, the licensed dataset compilation (bundled PDFs, cleaned metadata CSV schema `judgments.csv`, curated links, and compiled structure) may **not** be used in any manner "primarily intended for or directed toward commercial advantage or monetary compensation." Paid SaaS subscriptions, law-firm enterprise tiers, paid API endpoints, ad-supported commercial apps, or freemium commercial platforms powered by this dataset trigger NC restriction exposure.
  2. **ShareAlike (`SA`) Copyleft Propagation:**  
     If adapted materials are distributed under SA terms, adapted compilations must carry a compatible BY-NC-SA licence. While internal retrieval indices (RAG vector embeddings stored server-side) may argue non-distribution, redistributing processed corpus extracts or cleaned datasets triggers SA obligations.
  3. **Sui Generis Compilation vs. Underlying Judicial Public Records:**  
     Under Section 52(1)(q)(iv) of the **Indian Copyright Act, 1957**, the reproduction or publication of any judgment or order of a Court, Tribunal, or other judicial authority is generally fair dealing unless prohibited by the court. **However**, taking a third-party curated Kaggle bundle (`judgments.csv` + scraped `temp_link` file compilation) rather than fetching directly from official Supreme Court / e-SCR repositories exposes the product to contractual Terms of Service (Kaggle platform terms) and database compilation claims under CC BY-NC-SA 4.0.

- **Current Status:** **`NON_COMMERCIAL_ONLY`** / **`NOT_APPROVED`** (commercial permission NOT granted).

---

### 2.2 Dataset B: IndicLegalQA (`indic_legal_qa`)

- **Declared Source & Licence:**  
  - Source URL recorded in `sc_kb_discovery_service.py`: `https://huggingface.co/datasets/L-NLProc/IndicLegalQA`  
  - Declared Licence ID: **Creative Commons Attribution 4.0 International (`CC BY 4.0`)**
  - Observed Composition (`dataset-discovery-report.json`):  
    - `10K`: `10,002` raw records (`9,959` unique `(case_name, question)` pairs; `608` include `reference_pdf`).  
    - `10K_Revised`: `10,000` raw records (`9,982` unique `(case_name, question)` pairs; `153` pairs have revised answers differing from `10K`).  
    - Merged reconciled corpus: `10,841` unique QA pairs across `1,321` unique normalized case groups (`1,211` in 10K, `1,253` in Revised, `1,143` overlapping).

- **Commercial Rights & Legal Considerations:**
  1. **CC BY 4.0 Permits Commercial Use (with Mandatory Attribution):**  
     CC BY 4.0 explicitly grants worldwide, royalty-free permission for commercial use, reproduction, and adaptation **provided strict attribution (`BY`) is maintained** (dataset creators/paper citation, licence link, and indication of modifications if cleaned/reconciled).
  2. **Hallucination / Accuracy Liability in Synthetic QA Pairs:**  
     `IndicLegalQA` consists of generated question–answer pairs grounded in judgments rather than verbatim court text. Using secondary QA text as authoritative legal advice without pointing back to verified court judgments creates **professional liability and statutory misquotation risk**.
     - **Mitigation already implemented:** Every point in Qdrant `indic_legal_qa_chunks` carries `authority_level: "SECONDARY_QA_REFERENCE_NOT_PRIMARY_AUTHORITY"` and `CitationVerifier` does **not** promote QA hits as verified primary citations without matching primary judgment/statute text.
  3. **Underlying Reference Linkage:**  
     Only `608` records carry explicit `reference_pdf` identifiers, and case-name matching to `kaggle_sc_judgments` cannot confer commercial rights from `indic_legal_qa` onto `kaggle_sc_judgments` PDFs.

- **Current Status:** **`REVIEW_REQUIRED`** (technically compatible with CC BY 4.0 attribution for secondary search, pending legal counsel verification of attribution text in UI/API disclosures before commercial production).

---

## 3. Standard Status Taxonomy Enforced for Nyaya AI

To prevent silent misuse across engineering, operations, and deployment pipelines, all KB datasets must be tracked under one of these exact statuses:

1. **`NON_COMMERCIAL_ONLY`**: Dataset may be processed for internal engineering evaluation, academic research, or non-commercial builds only. Blocked from paid/commercial production traffic.
2. **`REVIEW_REQUIRED`**: Permissive or uncertain licence terms requiring legal counsel review of attribution notices, privacy/PII redaction, or third-party upstream restrictions prior to commercial launch.
3. **`NOT_APPROVED`**: Explicitly blocked from commercial production deployment.
4. **`COMMERCIAL_PERMISSION_CONFIRMED`**: Reserved strictly for datasets where formal written legal clearance, direct public-domain government sourcing, or paid commercial licensing has been documented and verified by legal counsel. *(Currently NOT held by `kaggle_sc_judgments`.)*

---

## 4. Technical Safeguards Implemented in Nyaya AI

Inspection of `apps/ai-service/app/services/sc_kb_ingestion_service.py`, `apps/server/src/models/LegalDataset.js`, and `apps/web/src/pages/Admin/KnowledgeBasePanel.jsx` confirms these safeguards remain active and unmodified:

1. **No Auto-Approval / No Bypass:**  
   - `kaggle_sc_judgments` defaults to `deploymentApproved: false`, `commercialUseAllowed: false`, and `defaultApprovalStatus: "RESTRICTED_NON_COMMERCIAL"`.
   - `ingest_supreme_court_batch()` raises `LicenseSafeguardError` for `mode in {"new", "resume", "full"}` or batch sizes exceeding `SAMPLE_MAX_DOCS = 200` unless formal non-commercial approval (`approve-license`) or `NYAYA_ALLOW_NON_COMMERCIAL_KB=1` is recorded — neither of which flips `commercialUseAllowed` to `true`.
2. **Audit Metadata on Every Qdrant Vector & MongoDB Document:**  
   - Every chunk payload records `source_dataset`, `license_id`, and `authority_level`.
   - MongoDB `LegalDataset` tracks `commercialUseAllowed`, `redistributionAllowed`, `deploymentApproved`, `approvalRequired`, `approvedBy`, `approvedAt`, and `approvalNotes`.
3. **Zero Raw Binary Redistribution:**  
   - Original archive PDFs inside `archive.zip` are never served publicly or exposed via unauthenticated download routes.
4. **Visible Admin Warning:**  
   - The Admin KB Management console (`KnowledgeBasePanel.jsx`) highlights dataset licence status (`RESTRICTED_NON_COMMERCIAL` vs `APPROVED_WITH_ATTRIBUTION`), commercial-use flags, and restriction badges.

---

## 5. Required Pre-Commercial Action Checklist (For Legal Counsel & Product Owners)

Before any commercial release or monetized deployment of Nyaya AI using Supreme Court judgment retrieval:

1. **[MUST DO] Replace `kaggle_sc_judgments` source for commercial production:** Re-acquire Supreme Court judgment PDFs directly from **official Supreme Court of India / e-SCR public sources** (where Section 52(1)(q)(iv) Copyright Act public-record status applies without Kaggle's `CC BY-NC-SA 4.0` wrapper) OR obtain written commercial permission from the dataset maintainer/licensor.
2. **[MUST DO] Re-index commercial judgment collection:** Keep non-commercial CC BY-NC-SA derived Qdrant points separated or purged prior to launching any monetized SaaS environment.
3. **[REVIEW] Verify IndicLegalQA (`CC BY 4.0`) attribution display:** Confirm whether product Terms of Service / About / Legal Sources notice must explicitly credit `L-NLProc/IndicLegalQA (CC BY 4.0)` with licence link and note modifications (deduplication/reconciliation of `10K` + `10K_Revised`).
4. **[REVIEW] Legal disclaimer & UPL compliance:** Maintain prominent UI disclaimers clarifying that AI legal research outputs and `IndicLegalQA` secondary matches do not constitute formal legal advice (Advocates Act, 1961 compliance).
5. **[REVIEW] Privacy / PII & Sealed Court Orders:** Audit ingestion coverage against court anonymization/expungement orders (e.g., POCSO, sexual offence victim identity protection under Section 228A IPC / Section 72 BNS) — ensure automated redaction or suppression workflows exist for sensitive orders.
6. **[SECURITY] Enforce zero-trust tenant separation:** Confirm `legal_judgment_chunks` (shared KB) remains isolated from private user `case_document_chunks` filtered by verified `owner_user_id` + `case_id` as required by `AGENTS.md`.
