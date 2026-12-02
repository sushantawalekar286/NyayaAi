# Chapter 17 — Results and Current Status

All figures below were observed directly from live local infrastructure (`127.0.0.1:27017`, `127.0.0.1:6333`), checkpoint metadata ([sc-kb-state.json](../../data/legal-corpus/metadata/sc-kb-state.json)), and repository source inspection during documentation authoring.

## 17.1 Live Database & Qdrant Vector Metrics

### Qdrant Collections (`2048`-dim Cosine, Observed `2026-12-02`)

| Qdrant Collection Name | Corpus / Scope | Live Point Count | Governance Status |
|---|---|---:|---|
| `academic_legal_judgment_chunks` | `ACADEMIC_NON_COMMERCIAL` | **`17,261`** | Active — Incremental SC PDF Ingestion |
| `academic_legal_qa_chunks` | `ACADEMIC_NON_COMMERCIAL` | **`10,841`** | Complete Reconciled IndicLegalQA (`CC BY 4.0`) |
| `academic_legal_statute_chunks` | `ACADEMIC_NON_COMMERCIAL` | **`2,808`** | Active Statutory Acts & Sections |
| `commercial_legal_judgment_chunks` | `COMMERCIAL_ELIGIBLE` | **`0`** | Empty (`NOT_APPROVED`) |
| `commercial_legal_qa_chunks` | `COMMERCIAL_ELIGIBLE` | **`0`** | Empty (`NOT_APPROVED`) |
| `commercial_legal_statute_chunks` | `COMMERCIAL_ELIGIBLE` | **`0`** | Empty (`NOT_APPROVED`) |
| `case_document_chunks` | Tenant Private Cases | **`0`** | Filtered by `owner_user_id` + `case_id` |
| `legal_judgment_chunks` | Legacy Collection | **`4,706`** | Back-compat Preserved |
| `legal_statute_chunks` | Legacy Collection | **`2,808`** | Back-compat Preserved |
| `indic_legal_qa_chunks` | Legacy Collection | **`10,841`** | Back-compat Preserved |

### Supreme Court PDF Batch Checkpoint Summary (`sc-kb-state.json`)
- **Total PDFs Discovered in `archive.zip`**: `48,294` PDFs (`47,400` rows in `judgments.csv`)
- **Tracked Archive Entries (`nextArchiveIndex: 446`)**: `662` documents processed/inspected so far
  - **Successfully Indexed**: **`633`** judgments (`17,234` vectors tracked in checkpoint; `17,261` live points in `academic_legal_judgment_chunks`)
  - **OCR Pipeline Telemetry**: `21` OCR completed (`ocrCompletedDocuments`), `28` OCR low-quality flagged (`ocrLowQualityDocuments`), `0` OCR failures (`ocrFailedDocuments`)
  - **Skipped / Edge Classifications**: `10` duplicate PDF hashes, `5` empty PDFs, `12` missing CSV rows, `7` unsupported regional-language PDFs, `5` transient NVIDIA network failures pending retry
- **IndicLegalQA Reconciled Totals**: `10,841` unique QA pairs processed and indexed (`61` duplicates skipped, `0` failed records).

### MongoDB Live Collection Counts (`nyaya_ai`, `25` Collections)
- `indic_legal_qa_records`: `10,841` • `legal_provisions`: `2,517` • `sc_knowledge_documents`: `462` synced metadata docs • `legal_sources`: `13` • `legal_datasets`: `2` • `judgments`: `6` • `audit_logs`: `157` • `voice_sessions`: `34` • `sessions`: `34` • `users`: `6` • `cases`: `2` • `conversations`: `3` • `messages`: `11` • `documents`: `1` • `evidence_items`: `1` • `timeline_events`: `2` • `case_members`: `1`.

## 17.2 Honest Feature Readiness Summary

- **Implemented & Live**: Core Auth/RBAC, Legal Chat RAG + `CitationVerifier`, Situation-Based Research, Judgment Search & Precedent Finder, Document Upload + OCR + Specialized Analyzers (Summarizer, FIR, Notice, Contract, Comparison, Doc Chat), Case Workspace + Case Intelligence Briefs, Real-Time WebSocket Voice Assistant (`local_pcm_rag` + optional `gemini_live`), Dual-Corpus Safeguards, `IndicLegalQA` (`10,841` pairs).
- **Partially Implemented (Ongoing)**: Full ~`48K` Supreme Court PDF archive ingestion (`633` of `48,294` indexed via checkpoint batches).
- **In Development (`PREVIEW_FEATURES`)**: Citizen Help Portal, Virtual Courtroom Simulator, Automated Legal Drafting Studio, Law Student Academy UI.
- **Blocked Intentionally**: `COMMERCIAL_ELIGIBLE` corpus population (`0` vectors; `NOT_APPROVED`).
