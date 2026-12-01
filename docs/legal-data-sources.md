# NyayaAI – Legal Data Sources Inventory & Catalog

> **Document Status: Local File Inventory Verified; Database Sync NOT VERIFIED**  
> **Corpus Root:** `data/legal-corpus/` &bull; **Metadata Master:** `data/legal-corpus/metadata/legal-sources.json`  
> **Last Ingestion Report:** 2026-11-14T16:57:11Z  

---

## 1. Discovered and Processed Statutory Sources

Seven statutory PDF files are present in the canonical raw directories. The source catalog contains their source URLs and SHA-256 values; a read-only audit confirmed that each current PDF hash matches its catalog value. The local ingestion report records seven successful sources and 3,657 generated chunks. This does not independently verify legal correctness or prove that the outputs were synchronized to MongoDB (`nyaya_ai`); MongoDB synchronization was not checked in this audit.

| Source ID | Document Title | Act Name | Short Code | Category | Path in Corpus | Pages | Sections Extracted | Chunks Generated | Enactment / Effective Date |
|---|---|---|---|---|---|---|---|---|---|
| `src_constitution_india` | The Constitution of India | Constitution of India | `COI` | `constitution` | `data/legal-corpus/raw/constitution/Constitution_of_India.pdf` | 402 | 437 | 526 | 1950-01-26 (Active) |
| `src_bns_2023` | The Bharatiya Nyaya Sanhita, 2023 (Act No. 45 of 2023) | Bharatiya Nyaya Sanhita, 2023 | `BNS` | `current-criminal-laws` | `data/legal-corpus/raw/current-criminal-laws/BNS_2023.pdf` | 112 | 351 | 468 | 2024-07-01 (Active) |
| `src_bnss_2023` | The Bharatiya Nagarik Suraksha Sanhita, 2023 (Act No. 46 of 2023) | Bharatiya Nagarik Suraksha Sanhita, 2023 | `BNSS` | `current-criminal-laws` | `data/legal-corpus/raw/current-criminal-laws/BNSS_2023.pdf` | 249 | 484 | 905 | 2024-07-01 (Active) |
| `src_bsa_2023` | The Bharatiya Sakshya Adhiniyam, 2023 (Act No. 47 of 2023) | Bharatiya Sakshya Adhiniyam, 2023 | `BSA` | `current-criminal-laws` | `data/legal-corpus/raw/current-criminal-laws/BSA_2023.pdf` | 47 | 159 | 225 | 2024-07-01 (Active) |
| `src_ipc_1860` | The Indian Penal Code, 1860 (Act No. 45 of 1860) | Indian Penal Code, 1860 | `IPC` | `historical-criminal-laws` | `data/legal-corpus/raw/historical-criminal-laws/IPC1860.pdf` | 205 | 486 | 552 | 1862-01-01 to 2024-06-30 |
| `src_crpc_1973` | The Code of Criminal Procedure, 1973 (Act No. 2 of 1974) | Code of Criminal Procedure, 1973 | `CRPC` | `historical-criminal-laws` | `data/legal-corpus/raw/historical-criminal-laws/ccp1973.pdf` | 368 | 498 | 827 | 1974-04-01 to 2024-06-30 |
| `src_cp_act_2019` | The Consumer Protection Act, 2019 (Act No. 35 of 2019) | Consumer Protection Act, 2019 | `CPA` | `civil-laws` | `data/legal-corpus/raw/civil-laws/CP Act 2019_1732700731.pdf` | 40 | 102 | 154 | 2020-07-20 (Active) |

**Totals**:
- **Total Physical Pages Processed**: 1,423 pages
- **Total Statutory Sections Parsed**: 2,517 provisions
- **Total Text Chunks Generated**: 3,657 chunks
- **Total Characters Processed**: 3,767,260 characters

### Judgment files present (2026-11-24 audit)

Six structured Supreme Court judgment JSON records are present:

- `1954_INSC_25_MP_Sharma.json`
- `1978_INSC_12_Maneka_Gandhi.json`
- `1997_INSC_105_DK_Basu.json`
- `2017_INSC_644_Puttaswamy.json`
- `2018_INSC_793_Navtej_Johar.json`
- `2022_INSC_707_Satender_Antil.json`

The records contain case name, court, case number, decision date, citations, and 15 selected authoritative paragraphs in total. None of those paragraphs has a page reference. The records contain `sourceTitle` and `sourceType`, but no per-judgment source URL, source ID, source hash, or original source reference. The High Court judgment directory exists but contains no judgment files. These curated JSON records are not evidence that full-text source judgments are available.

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
| Supreme Court Judgments (full-text sources) | SCR / SCC / Neutral Citations | `supreme-court-judgments` | **PARTIALLY PRESENT** | Six curated structured JSON records exist, but source-page references and complete source judgments were not found. |
| High Court Judgments | Delhi, Bombay, Allahabad HC | `high-court-judgments` | **NOT PRESENT** | Directory exists but no judgment files were found. |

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
3. **Cross-Mapping Registry & Verification Status**:
   - `BNS 103` (Murder) ↔ `IPC 302` [**VERIFIED**: Both source PDFs present]
   - `BNS 316` (Criminal breach of trust) ↔ `IPC 406` [**VERIFIED**: Both source PDFs present]
   - `BNS 318` (Cheating) ↔ `IPC 420` [**VERIFIED**: Both source PDFs present]
   - `BNSS 187` (Remand) ↔ `CrPC 167` [**VERIFIED**: Both source PDFs present]
   - `BNSS 482` (Anticipatory bail) ↔ `CrPC 438` [**VERIFIED**: Both source PDFs present]
   - `BNSS 483` (Special bail powers) ↔ `CrPC 439` [**VERIFIED**: Both source PDFs present]
   - `BNSS 528` (Inherent powers of High Court) ↔ `CrPC 482` [**VERIFIED**: Both source PDFs present]
   - `BNSS 35` (Notice of appearance) ↔ `CrPC 41A` [**PENDING VERIFICATION**: CrPC 41A introduced by 2008 Amendment Act (Act 5 of 2009); not in present 1974 PDF edition]
   - `BNSS 479` (Undertrial detention maximum period) ↔ `CrPC 436A` [**PENDING VERIFICATION**: CrPC 436A introduced by Act 25 of 2005; present only in late appendix in 1974 edition]
   - `BSA 61` (Secondary evidence) ↔ `IEA 63` [**PENDING VERIFICATION**: Indian Evidence Act, 1872 PDF is missing from raw corpus]
   - `BSA 63` (Electronic records admissibility) ↔ `IEA 65B` [**PENDING VERIFICATION**: Indian Evidence Act, 1872 PDF is missing from raw corpus]
