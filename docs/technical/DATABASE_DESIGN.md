# Nyaya AI — Database & Vector Storage Design

> **Primary Database:** MongoDB (`nyaya_ai`) via Mongoose 8 ODM  
> **Vector Search Engine:** Qdrant (`Cosine`, `2048` dimensions via `nvidia/nemotron-3.5-embed-1b`)  
> **Canonical Schema Spec:** [database-schema.md](../database-schema.md) • [phase-20-dual-legal-corpus-architecture.md](../phase-20-dual-legal-corpus-architecture.md)

---

## 1. MongoDB Normalized Collections (`nyaya_ai`)

Inspection of `apps/server/src/models/*.js` and the live `nyaya_ai` database confirms **25 normalized Mongoose collections** with zero raw binary blobs embedded in MongoDB:

| Domain | Collections | Purpose |
|---|---|---|
| **Identity, Auth & Audit** | `users`, `sessions`, `audit_logs`, `notifications` | Registered users (`Citizen`, `Law Student`, `Lawyer`, `Admin`), SHA-256 hashed refresh sessions with TTL, security audit trail, notifications |
| **Legal Knowledge Base** | `legal_sources`, `legal_provisions`, `judgments`, `legal_datasets`, `sc_knowledge_documents`, `indic_legal_qa_records` | Statutes (IPC/CrPC/IEA & BNS/BNSS/BSA), sections, judgments, Kaggle/IndicLegalQA provenance, licence gating metadata, ingestion status |
| **Case Workspace** | `cases`, `case_members`, `case_parties`, `case_issues`, `case_precedents`, `evidence_items`, `timeline_events`, `case_intelligence_reports` | Case dockets, collaborator permissions, extracted parties/issues, precedent links, evidence keys, chronological timelines, versioned executive briefs |
| **Documents & Analysis** | `documents`, `document_chat_sessions`, `document_chat_messages`, `document_comparisons` | Private object storage keys + SHA-256 digests, OCR/extraction/summary/FIR/notice/contract outputs, document Q&A, multi-doc comparisons |
| **Conversational & Voice AI** | `conversations`, `messages`, `voice_sessions` | Multi-turn Legal Chat threads with verified citations & `ACADEMIC_NON_COMMERCIAL` grounding; duplex voice session transcripts & latency logs |

### 1.1 Key Database Governance Rules
- All business entities mandate `createdAt` and `updatedAt` timestamps.
- `users.email` is normalized (`lowercase: true`, `trim: true`) and unique-indexed.
- `sessions.refreshTokenHash` stores SHA-256 digests only (never plaintext tokens).
- `documents` stores `storageKey`, `sha256Checksum`, `mimeType`, and structured analysis subdocuments — raw binary PDFs/DOCX reside strictly outside MongoDB in private storage.

---

## 2. Qdrant Vector Engine Collections

Verified live Qdrant schema (`2048` float vectors, `Cosine` distance):

| Collection Name | Isolation / Corpus | Live Role |
|---|---|---|
| `academic_legal_judgment_chunks` | `ACADEMIC_NON_COMMERCIAL` | Supreme Court judgment PDF chunks (partially ingested from `archive.zip`) |
| `academic_legal_qa_chunks` | `ACADEMIC_NON_COMMERCIAL` | Reconciled IndicLegalQA pairs (`10,841` chunks; marked `SECONDARY_QA_REFERENCE_NOT_PRIMARY_AUTHORITY`) |
| `academic_legal_statute_chunks` | `ACADEMIC_NON_COMMERCIAL` | Verified statutory act/section embeddings (`2,808` chunks) |
| `commercial_legal_judgment_chunks` | `COMMERCIAL_ELIGIBLE` | Fail-closed empty commercial judgment collection (`0` chunks) |
| `commercial_legal_qa_chunks` | `COMMERCIAL_ELIGIBLE` | Fail-closed empty commercial QA collection (`0` chunks) |
| `commercial_legal_statute_chunks` | `COMMERCIAL_ELIGIBLE` | Fail-closed empty commercial statute collection (`0` chunks) |
| `case_document_chunks` | Tenant-isolated | Private user document segments filtered strictly by server-verified `owner_user_id` + `case_id` |
| `legal_statute_chunks` | Legacy / Back-Compat | Original statute collection (`2,808` chunks) |
| `legal_judgment_chunks` | Legacy / Back-Compat | Original judgment collection (`4,706` chunks) |
| `indic_legal_qa_chunks` | Legacy / Back-Compat | Original IndicLegalQA collection (`10,841` chunks) |

---

## 3. Mandatory Chunk Governance Metadata

Every dual-corpus vector point and `sc_knowledge_documents` record includes provenance & compliance metadata:
- `corpus_id`: `"ACADEMIC_NON_COMMERCIAL"` or `"COMMERCIAL_ELIGIBLE"`
- `dataset_id` / `source_dataset`, `source_name`, `source_url`
- `license_id`, `license_status`, `commercial_use_allowed`, `redistribution_allowed`
- `attribution_required`, `attribution_text`, `share_alike_required`
- `permission_evidence_ref`, `internal_document_id`, `document_sha256`, `extraction_method`, `ocr_status`

---

## 4. Related Design Specifications

- [database-schema.md](../database-schema.md) — Complete Mongoose collection field contracts
- [embedding-configuration.md](../embedding-configuration.md) — NVIDIA Nemotron `1b` (`2048`d) embedding specification
- [../Project Report/diagrams/database_er_diagram.md](../Project%20Report/diagrams/database_er_diagram.md) — Editable ER diagram
