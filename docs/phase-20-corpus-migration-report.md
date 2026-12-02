# Phase 20 – Dual-Corpus Migration, Verification & Pilot Report

> **Date:** 2026-12-01  
> **Migration Status:** **`IMPLEMENTED`** & **`TESTED`** (Zero destructive changes; legacy Qdrant collections & MongoDB records preserved 100% intact)  
> **Commercial Corpus Status:** **`NOT_APPROVED`** (`commercial_legal_*` collections hold **`0`** points)

---

## 1. Pre-Migration Backup & Non-Destructive Strategy

Before creating or populating isolated collections:
1. **MongoDB Pre-Migration Backup:** Exported `legal_datasets`, `legal_sources`, `judgments`, and collection counts (`sc_knowledge_documents: 171`, `indic_legal_qa_records: 10841`) to `data/legal-corpus/backups/mongo-pre-phase20-backup.json`.
2. **Qdrant Point-ID & Metadata Snapshot:** Captured all `18,355` point IDs (`2,808` statute IDs, `4,706` judgment IDs, `10,841` IndicLegalQA IDs) plus state/metadata JSON files into `data/legal-corpus/backups/pre-phase20-20261201-164924/qdrant-pre-migration-ids.json`.
3. **Dry-Run Classification Audit (`migrate-corpus --dry-run`, `7.62s`):** Audited all `18,355` existing Qdrant points with zero writes, generating `data/legal-corpus/metadata/phase20-migration-dryrun.json`:
   - `academicClassified`: `18,355` (`100%`)
   - `commercialEligible`: `0`
   - `nonCommercialOnly`: `4,679` (`kaggle_sc_judgments` `CC BY-NC-SA 4.0`)
   - `reviewRequired`: `13,676` (`2,808` statutes + `27` historical judgment seeds + `10,841` IndicLegalQA)
   - `missingProvenance`: `2,835` (`2,808` statutes + `27` historical seeds)
   - `duplicateVectors`: `0`
4. **Live Idempotent Backfill (`migrate-corpus --execute --batch-size 128`, `109.95s`):** Copied original `2048`d Cosine vectors and exact original point IDs from legacy collections into `academic_legal_statute_chunks`, `academic_legal_judgment_chunks`, and `academic_legal_qa_chunks` with enriched provenance payloads, leaving `commercial_legal_*` initialized and empty (`0` points).

---

## 2. Qdrant Counts: Before Migration vs. After Migration vs. Post-100-Doc Academic Pilot

| Qdrant Collection | Role / Corpus | Pre-Phase 20 | Post-Backfill Migration | Post-100-Doc Academic Pilot (Final) |
|---|---|---|---|---|
| `legal_statute_chunks` | Legacy Statutes (Preserved) | `2,808` | `2,808` | `2,808` |
| `legal_judgment_chunks` | Legacy Judgments (Preserved) | `4,706` | `4,706` | `4,706` |
| `indic_legal_qa_chunks` | Legacy QA (Preserved) | `10,841` | `10,841` | `10,841` |
| `case_document_chunks` | Tenant Private Cases (Preserved) | `0` | `0` | `0` |
| `academic_legal_statute_chunks` | `ACADEMIC_NON_COMMERCIAL` Statutes | `0` | `2,808` | **`2,808`** |
| `academic_legal_judgment_chunks` | `ACADEMIC_NON_COMMERCIAL` Judgments | `0` | `4,706` | **`8,065`** (`4,706` + `3,359` pilot) |
| `academic_legal_qa_chunks` | `ACADEMIC_NON_COMMERCIAL` Secondary QA | `0` | `10,841` | **`10,841`** |
| `commercial_legal_statute_chunks` | `COMMERCIAL_ELIGIBLE` Statutes | `0` | `0` | **`0`** |
| `commercial_legal_judgment_chunks` | `COMMERCIAL_ELIGIBLE` Judgments | `0` | `0` | **`0`** |
| `commercial_legal_qa_chunks` | `COMMERCIAL_ELIGIBLE` Secondary QA | `0` | `0` | **`0`** |

---

## 3. MongoDB (`nyaya_ai`) Counts: Before vs. After Phase 20 Sync

| MongoDB Collection | Pre-Phase 20 | Post-Phase 20 & Pilot (Final Verified) | Dual-Corpus Classification |
|---|---|---|---|
| `legal_datasets` | `2` | **`2`** | `kaggle_sc_judgments` (`NON_COMMERCIAL_ONLY`, `ACADEMIC_NON_COMMERCIAL`, `commercialUseAllowed: false`); `indic_legal_qa` (`REVIEW_REQUIRED`, `ACADEMIC_NON_COMMERCIAL`, `commercialUseAllowed: false`) |
| `sc_knowledge_documents` | `171` (`150` indexed) | **`262`** (`238` indexed, `8,038` vectors; `12` `missing_pdf`; `7` `unsupported_language`; `5` `skipped_empty`) | `corpusId: ACADEMIC_NON_COMMERCIAL`, `licenseStatus: NON_COMMERCIAL_ONLY`, `commercialUseAllowed: false` |
| `indic_legal_qa_records` | `10,841` | **`10,841`** | `corpusId: ACADEMIC_NON_COMMERCIAL`, `licenseStatus: REVIEW_REQUIRED`, `verificationStatus: SECONDARY_QA_REFERENCE_NOT_PRIMARY_AUTHORITY` |
| `legal_sources` | `13` | **`13`** | `corpusId: ACADEMIC_NON_COMMERCIAL`, `licenseStatus: REVIEW_REQUIRED`, `commercialUseAllowed: false` |
| `judgments` (seed metadata) | `6` | **`6`** | Seed provenance historical records; unmigrated to commercial corpus (`REVIEW_REQUIRED`) |

---

## 4. 100-Document Academic Pilot & Commercial Isolation Check

- **Commercial Safeguard Negative Verification:**  
  `ingest_sc_kb.py ingest-sc --corpus commercial --mode sample --batch-size 5 --acknowledge-non-commercial` exited with code `2`:  
  `"Rejected from COMMERCIAL_ELIGIBLE: non-commercial licence 'CC BY-NC-SA 4.0' (NON_COMMERCIAL_ONLY) cannot be overridden by admin or CLI flags."`
- **Academic Pilot (`ingest_sc_kb.py ingest-sc --corpus academic --mode sample --batch-size 100 --acknowledge-non-commercial`):**
  - Target collection: `academic_legal_judgment_chunks` (`ACADEMIC_NON_COMMERCIAL`)
  - Processed: `100` (`indexedCount: 87`, `ocrCompletedCount: 7`, `duplicatePdfCount: 1`, `emptyPdfCount: 5`, `unsupportedLanguageCount: 7`, `ocrFailedCount: 0`, `failedCount: 0`)
  - Chunks / Vectors Upserted: `3,359` (`2,084.21s`)
  - Commercial Collections After Pilot: **`0`** (`commercial_legal_judgment_chunks: 0`, `commercial_legal_statute_chunks: 0`, `commercial_legal_qa_chunks: 0`).
- **Remaining Archive PDFs Pending Resumable Academic Ingestion:**  
  `48,294` total archive PDFs - `250` processed archive PDFs (`262` tracked minus `12` missing CSV rows not present in zip) = **`48,044` archive PDFs remaining** (`~70–80` hours estimated at current throughput).
- **Prepared Resumable Academic Continuation Command:**
  ```powershell
  $env:PYTHONPATH="d:\NyayaAI\apps\ai-service"
  $env:QDRANT_URL="http://127.0.0.1:6333"
  .\apps\ai-service\.venv\Scripts\python.exe .\apps\ai-service\scripts\ingest_sc_kb.py ingest-sc --corpus academic --mode resume --batch-size 200 --acknowledge-non-commercial
  ```

---

## 5. Verification, Security & Regression Test Results (Observed)

| Check / Suite | Scope | Result | Details |
|---|---|---|---|
| Python Dual-Corpus & Regression Suite (`unittest`, sandboxed) | `test_dual_corpus_architecture` (`10` tests) + `test_sc_kb_ingestion`, `test_qdrant_service`, `test_rag_service`, `test_judgment_ingestion`, `test_legal_research_engine`, `test_situation_research_service`, `test_document_extractor` | **`87 / 87 PASSED`** (`OK`, `28.053s`) | Proven: NC never overrides into commercial; missing/`REVIEW_REQUIRED` blocked; empty commercial fails closed; IDs preserved & resumable migration safe on failure |
| Node.js Auth, RBAC & Legal Suites (`node --test`) | `tests/feature-permissions.test.js`, `tests/legal.test.js`, `tests/legal-research.test.js`, `tests/auth.test.js` | **`79 / 79 PASSED`** (`0` failed) | Verifies Admin-only access (`401`/`403` isolation), feature permissions, auth, legal research & situation research |
| Live Qdrant Dual-Corpus Isolation Probe (`task-10262`) | Direct query against live Qdrant collections | **PASSED** | `ACADEMIC_NON_COMMERCIAL`: `SEMANTIC_DENSE` returns SC judgments (`8,065`), QA (`10,841`, `SECONDARY_QA_REFERENCE_NOT_PRIMARY_AUTHORITY`), statutes (`2,808`). `COMMERCIAL_ELIGIBLE`: `INSUFFICIENT_COMMERCIAL_EVIDENCE` (`0` judgments, `0` QA, `0` statutes) |
| Node Syntax Checks (`node --check`) | All `11` modified/added Node server files | **PASSED** (`exit 0`) | Models, `legalCorpus.js`, sync service, AI gateways, admin controller & routes |
| React Vite Build (`npm run build`) | `apps/web` (`KnowledgeBasePanel.jsx`, `adminLegalService.js`) | **PASSED** (`7.90s`, `1,709` modules) | Zero build errors |
