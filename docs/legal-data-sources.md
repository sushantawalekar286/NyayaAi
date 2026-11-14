# NyayaAI – Legal Data Sources Inventory & Catalog

> **Document Status: VERIFIED & LOCKED**  
> **Corpus Root:** `data/legal-corpus/` &bull; **Metadata Master:** `data/legal-corpus/metadata/legal-sources.json`  
> **Last Ingestion Run:** 2026-11-14T05:05:16Z  

---

## 1. Discovered and Ingested Legal Sources

The following 7 official legal PDF documents were identified in the repository root, verified against statutory enactments, moved to the canonical directory structure, extracted, parsed, chunked, and synced to MongoDB (`nyaya_ai`):

| Source ID | Document Title | Act Name | Short Code | Category | Path in Corpus | Pages | Sections Extracted | Chunks Generated | Enactment / Effective Date |
|---|---|---|---|---|---|---|---|---|---|
| `src_constitution_india` | The Constitution of India | Constitution of India | `COI` | `constitution` | `data/legal-corpus/raw/constitution/Constitution_of_India.pdf` | 402 | 111 | 122 | 1950-01-26 (Active) |
| `src_bns_2023` | The Bharatiya Nyaya Sanhita, 2023 (Act No. 45 of 2023) | Bharatiya Nyaya Sanhita, 2023 | `BNS` | `current-criminal-laws` | `data/legal-corpus/raw/current-criminal-laws/BNS_2023.pdf` | 112 | 351 | 468 | 2024-07-01 (Active) |
| `src_bnss_2023` | The Bharatiya Nagarik Suraksha Sanhita, 2023 (Act No. 46 of 2023) | Bharatiya Nagarik Suraksha Sanhita, 2023 | `BNSS` | `current-criminal-laws` | `data/legal-corpus/raw/current-criminal-laws/BNSS_2023.pdf` | 249 | 484 | 915 | 2024-07-01 (Active) |
| `src_bsa_2023` | The Bharatiya Sakshya Adhiniyam, 2023 (Act No. 47 of 2023) | Bharatiya Sakshya Adhiniyam, 2023 | `BSA` | `current-criminal-laws` | `data/legal-corpus/raw/current-criminal-laws/BSA_2023.pdf` | 47 | 159 | 225 | 2024-07-01 (Active) |
| `src_ipc_1860` | The Indian Penal Code, 1860 (Act No. 45 of 1860) | Indian Penal Code, 1860 | `IPC` | `historical-criminal-laws` | `data/legal-corpus/raw/historical-criminal-laws/IPC1860.pdf` | 205 | 486 | 550 | 1862-01-01 to 2024-06-30 |
| `src_crpc_1973` | The Code of Criminal Procedure, 1973 (Act No. 2 of 1974) | Code of Criminal Procedure, 1973 | `CRPC` | `historical-criminal-laws` | `data/legal-corpus/raw/historical-criminal-laws/ccp1973.pdf` | 368 | 44 | 47 | 1974-04-01 to 2024-06-30 |
| `src_cp_act_2019` | The Consumer Protection Act, 2019 (Act No. 35 of 2019) | Consumer Protection Act, 2019 | `CPA` | `civil-laws` | `data/legal-corpus/raw/civil-laws/CP Act 2019_1732700731.pdf` | 40 | 102 | 154 | 2020-07-20 (Active) |

**Totals**:
- **Total Physical Pages Processed**: 1,423 pages
- **Total Statutory Sections Parsed & Synced**: 1,737 provisions
- **Total Text Chunks Generated**: 2,481 chunks
- **Total Characters Processed**: 3,767,260 characters

---

## 2. Missing & Planned Legal Data Sources (NOT INGESTED)

In strict adherence to rule 10 ("Never invent missing metadata") and rule 8 ("Record missing documents: do not mark missing documents as ingested"):

The following major Indian statutes are **planned but not yet present** in the dataset:

| Planned Document | Statutory Name | Category | Status | Reason / Requirement |
|---|---|---|---|---|
| Indian Evidence Act, 1872 | Act No. 1 of 1872 | `historical-criminal-laws` | **MISSING** | Pre-July 1, 2024 evidentiary code required for historical case analysis. |
| Code of Civil Procedure, 1908 | Act No. 5 of 1908 (CPC) | `civil-laws` | **MISSING** | Primary procedural law governing civil suits, appeals, and executions. |
| Indian Contract Act, 1872 | Act No. 9 of 1872 | `civil-laws` | **MISSING** | Commercial litigation, contract formation, indemnity, and breach. |
| Specific Relief Act, 1963 | Act No. 47 of 1963 | `civil-laws` | **MISSING** | Injunctions, specific performance, and declarations. |
| Limitation Act, 1963 | Act No. 36 of 1963 | `civil-laws` | **MISSING** | Statutory limitation schedules for appeals, writs, and petitions. |
| Information Technology Act, 2000 | Act No. 21 of 2000 | `civil-laws` / `cyber` | **MISSING** | Digital evidence, cyber crimes, and intermediary liability. |
| Supreme Court Judgments (Full-text) | SCR / SCC / Neutral Citations | `supreme-court-judgments` | **MISSING** | Landmark precedent paperbooks and ratio decidendi repository. |
| High Court Judgments | Delhi, Bombay, Allahabad HC | `high-court-judgments` | **MISSING** | Appellate jurisprudence across state high courts. |

---

## 3. Legal Temporal Validity & Cross-Mapping Matrix

The pipeline enforces temporal distinction between colonial and modern laws:

1. **Current Criminal Codes (`effectiveFrom: 2024-07-01`, `effectiveTo: null`, `isCurrent: true`)**:
   - `BNS` (Bharatiya Nyaya Sanhita, 2023)
   - `BNSS` (Bharatiya Nagarik Suraksha Sanhita, 2023)
   - `BSA` (Bharatiya Sakshya Adhiniyam, 2023)
2. **Historical Codes (`effectiveTo: 2024-06-30`, `isCurrent: false`)**:
   - `IPC` (Indian Penal Code, 1860)
   - `CRPC` (Code of Criminal Procedure, 1973)
3. **Cross-Mapping Registry**:
   - BNS 103 (Murder) ↔ IPC 302
   - BNS 316 (Criminal breach of trust) ↔ IPC 405 / 406
   - BNS 318 (Cheating) ↔ IPC 415 / 420
   - BNSS 35 (Notice of appearance) ↔ CrPC 41A
   - BNSS 482 (Anticipatory bail) ↔ CrPC 438
   - BNSS 483 (Special bail powers) ↔ CrPC 439
   - BNSS 528 (Inherent powers of High Court) ↔ CrPC 482
   - BSA 63 (Admissibility of electronic records) ↔ IEA 65B
