# NyayaAI — P0.3: Supreme Court Judgment Database Seeding Report (Dry Run)

**Date:** 2026-11-26  
**Mode:** **DRY RUN ONLY** (Zero MongoDB writes performed)  
**Target Database:** `nyaya_ai` (`judgments` & `legal_sources` collections)

---

## 1. Six Source Files & Actual Record Contents

| # | File | Case Name | Neutral Citation | Official Citation | Case Number | Judgment Date | Bench Size | Authoritative Paras | Classification | JSON `verificationStatus` |
|---|---|---|---|---|---|---|---:|---:|---|---|
| 1 | `1954_INSC_25_MP_Sharma.json` | M.P. Sharma v. Satish Chandra, District Magistrate, Delhi | `1954 INSC 25` | `AIR 1954 SC 300` | Petitions Nos. 372 and 373 of 1953 | `1954-03-15` | 8 | 2 (paras 17, 18) | `overruled` | `VERIFIED` |
| 2 | `1978_INSC_12_Maneka_Gandhi.json` | Maneka Gandhi v. Union of India | `1978 INSC 12` | `(1978) 1 SCC 248` | Writ Petition (Civil) No. 231 of 1977 | `1978-01-25` | 7 | 2 (paras 56, 58) | `binding` | `VERIFIED` |
| 3 | `1997_INSC_105_DK_Basu.json` | D.K. Basu v. State of West Bengal | `1997 INSC 105` | `(1997) 1 SCC 416` | Writ Petition (Crl.) No. 592 of 1987 | `1997-12-18` | 2 | 3 (paras 35, 36, 37) | `binding` | `VERIFIED` |
| 4 | `2017_INSC_644_Puttaswamy.json` | Justice K.S. Puttaswamy (Retd.) v. Union of India | `2017 INSC 644` | `(2017) 10 SCC 1` | Writ Petition (Civil) No. 494 of 2012 | `2017-08-24` | 9 | 3 (paras 18, 42, 119) | `binding` | `VERIFIED` |
| 5 | `2018_INSC_793_Navtej_Johar.json` | Navtej Singh Johar & Ors. v. Union of India | `2018 INSC 793` | `(2018) 10 SCC 1` | Writ Petition (Criminal) No. 76 of 2016 | `2018-09-06` | 5 | 2 (paras 253, 268) | `binding` | `VERIFIED` |
| 6 | `2022_INSC_707_Satender_Antil.json` | Satender Kumar Antil v. Central Bureau of Investigation | `2022 INSC 707` | `(2022) 10 SCC 51` | Special Leave Petition (Crl.) No. 5191 of 2021 | `2022-07-11` | 2 | 3 (paras 26, 73, 89) | `binding` | `VERIFIED` |

---

## 2. Schema Mapping & Root Cause of Earlier Test Failures

### 2.1 JSON-to-Mongoose Mapping (`apps/server/src/models/Judgment.js`)
- `neutralCitation`: Unique sparse uppercase index (`neutralCitation` is distinct from `officialCitation`).
- `officialCitation`: Required (`AIR 1954 SC 300`, `(2017) 10 SCC 1`, etc.), non-unique indexed string.
- `sourceId`: Required `ObjectId` referencing `LegalSource` (`legal_sources` collection).
- `verificationStatus`: Enum `['VERIFIED', 'PENDING_VERIFICATION']` (supports `PENDING_VERIFICATION` natively).
- `precedentClassification`: Enum `['binding', 'persuasive', 'distinguishable', 'overruled', 'pending_verification']`.

### 2.2 Key Discovery — Why `judgment.test.js` & `legal-research.test.js` Failed Earlier
- **Actual `nyaya_ai` DB state:** Both `judgments` (**6 records**) and `legal_sources` (**linked**) were already populated in `nyaya_ai` with matching SHA-256 `sourceHash` values.
- **Root cause of test failures:** `apps/server/src/scripts/seedJudgments.js` previously resolved `data/legal-corpus/raw/supreme-court-judgments` using `process.cwd()`. When `node --test` ran from `d:\NyayaAI\apps\server`, `seedJudgments(true)` looked for `d:\NyayaAI\apps\server\data\legal-corpus\raw\supreme-court-judgments`, silently returned `[]`, and left the isolated test DBs (`nyaya_ai_judgment_test`, `nyaya_ai_research_test`) empty (`0 !== 6`).
- **Fix applied in `seedJudgments.js`:** Added `resolveJudgmentsDir()` using `import.meta.url` to resolve repo-root `data/legal-corpus/raw/supreme-court-judgments` reliably regardless of `cwd`, plus `runJudgmentSeedPlan({ dryRun })` for non-destructive, conflict-aware dry-run & idempotent seeding.

---

## 3. Provenance & Data Integrity Findings

- **Missing Provenance Fields Across All 6 JSON Files:**
  - `sourceUrl` (official Supreme Court / eSCR / IndiaCode URL): **missing** in all 6 JSONs.
  - `primaryPdfSource` (reference to verified primary judgment PDF): **missing** in all 6 JSONs.
- **Verification Policy:**
  - `runJudgmentSeedPlan` sets `plannedVerificationStatus = 'PENDING_VERIFICATION'` for any new record lacking `sourceUrl` + primary PDF evidence, rather than blindly marking curated JSONs `VERIFIED`.
  - The 6 pre-existing records already in `nyaya_ai.judgments` currently carry `verificationStatus: "VERIFIED"` from prior seeding and were **left untouched** during this dry run.

---

## 4. Dry-Run Execution Results

**Command:** `node src/scripts/seedJudgments.js --dry-run` (from `d:\NyayaAI\apps\server`)

| Metric | Count |
|---|---:|
| JSON files discovered (`filesDiscovered`) | **6** |
| Records parsed (`recordsParsed`) | **6** |
| Records passing Mongoose schema validation (`recordsValidated`) | **6** |
| Records that would be inserted (`wouldInsert`) | **0** |
| Records that would be skipped as exact duplicates (`wouldSkip`) | **6** |
| Conflicts detected (`conflicts`) | **0** |
| Validation errors (`validationErrors`) | **0** |
| Actual DB writes (`inserted`) | **0** |

### Duplicate Detection Details
All 6 JSON files matched existing `nyaya_ai.judgments` documents by `neutralCitation`, with identical `sourceHash` (SHA-256), `officialCitation`, and `caseName`, and linked `legal_sources` records (`existingSourceLinked: true`). No conflicts or overwrites were triggered.

---

## 5. Tests Prepared for Post-Seeding Execution

Once approved to proceed past dry-run, the following existing suites should be executed to verify Judgment Search, Precedent Finder, and Legal Research Assistant:
1. `apps/server/tests/judgment.test.js`
2. `apps/server/tests/legal-research.test.js`

*(Not executed yet in this dry-run task; judgment search is not claimed as verified until those post-seeding tests run.)*

---

## 6. Preservation Confirmations
- Zero records were inserted, updated, or deleted in MongoDB (`nyaya_ai.judgments` remains at 6 pre-existing records).
- Zero collections were dropped or modified.
- Zero Qdrant collections or vectors were created or modified.
- `.env` files, NVIDIA configuration, and Git state were untouched.
