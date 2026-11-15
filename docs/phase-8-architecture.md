# NyayaAI — Phase 8 Architecture Specification
## Legal Document Intelligence & Analysis

> **STATUS: LOCKED FOR PHASE 8 IMPLEMENTATION**  
> **ARCHITECTURAL BASELINE: AGENTS.md & docs/architecture-lock.md**  
> **BRANCH: `feature/phase-8-legal-document-intelligence`**

---

## 1. System Topology & Processing Topology

Phase 8 introduces secure document ingestion, multi-format text extraction, OCR capability abstraction, structured legal intelligence analysis (FIRs, legal notices, contracts, and general legal instruments), document-specific RAG conversational interfaces, and side-by-side contract/notice comparison.

```
┌────────────────────────────────────────────────────────────────────────┐
│                        React 18 + Vite Web App                         │
│   (Document Dashboard, Upload, Processing Status, AI Analysis Tabs,   │
│         Specialized FIR/Notice/Contract Views, Document Chat)          │
└───────────────────────────────────┬────────────────────────────────────┘
                                    │ HTTPS / JWT
                                    ▼
┌────────────────────────────────────────────────────────────────────────┐
│                   Node.js Express API Gateway (:5000)                  │
│                      /api/v1/documents/*                               │
│  - JWT Authentication & RBAC (Citizen, Law Student, Lawyer, Admin)    │
│  - File Magic-Byte & SHA-256 Integrity Verification (PDF, DOCX, TXT)   │
│  - Private Storage Abstraction (MinIO / S3 / Encrypted Local FS)       │
│  - Document Ownership & Case Membership Authorization                 │
│  - Audit Logging of Access, Downloads, and Analysis Invocations        │
└───────────────────┬────────────────────────────────┬───────────────────┘
                    │                                │
    Internal S2S    │ X-AI-Service-Secret            │ Mongoose ODM
                    ▼                                ▼
┌──────────────────────────────────────┐  ┌──────────────────────────────┐
│  Python FastAPI Microservice (:8000) │  │  MongoDB (nyaya_ai)          │
│   /api/v1/internal/documents/*       │  │  - Collection #7: documents  │
│  - Multi-Format Extraction Engine    │  │  - Collection #12:           │
│    (pypdf, XML docx, TXT)            │  │    analysis_runs             │
│  - Scanned PDF & OCR Abstraction     │  │  - Collection #5: cases      │
│  - Structure & Provenance Segmenter  │  │  - Collection #4: audit_logs │
│  - Structured Intelligence Analyzers │  └──────────────────────────────┘
│    (FIR, Notice, Contract, Summary)  │
│  - Document RAG Engine               │
│  - Semantic Document Comparator      │
└───────────────────┬──────────────────┘
                    │
       ┌────────────┴────────────┐
       ▼                         ▼
┌──────────────┐          ┌──────────────┐
│Google Gemini │          │Qdrant Vector │
│gemini-3.8-   │          │Engine (:6333)│
│flash (Gen)   │          │case_document_│
│gemini-embed- │          │chunks        │
│ding-2 (768d) │          │(Isolated by  │
└──────────────┘          │owner_user_id)│
                          └──────────────┘
```

---

## 2. Core Operational Capabilities (Features A through H)

### Feature A: Secure Legal Document Upload
- **Supported Formats**: PDF (`application/pdf`), DOCX (`application/vnd.openxmlformats-officedocument.wordprocessingml.document`), DOC (`application/msword`), and TXT (`text/plain`).
- **File Validation**:
  - Size limit: 25MB (26,214,400 bytes).
  - Magic byte verification: validates binary file headers (`%PDF-`, `PK\x03\x04` for docx, valid UTF-8/ASCII for txt) to reject renamed executables or malicious payloads.
  - Cryptographic checksum: SHA-256 computed on stream to prevent duplicate uploads and guarantee non-repudiation.
- **Storage Privacy**:
  - Binaries are stored exclusively in Private Object Storage (`user-documents/{userId}/{caseIdOrStandalone}/{docId}/{fileName}`).
  - Public URLs are strictly prohibited. Client downloads require 15-minute cryptographically signed pre-signed URLs.

### Feature B: Document Processing & Extraction Pipeline
- **Pipeline Stages**:
  1. File registration & storage persistence.
  2. Text & structure extraction:
     - PDF: Page-by-page extraction via `pypdf`, preserving exact page numbering.
     - DOCX: Native XML parsing (`word/document.xml`), extracting paragraphs, headings, and tables with zero external binary dependencies.
     - TXT: Clean UTF-8 line and paragraph segmentation.
  3. Scanned PDF Detection: Page text density evaluation. If extractable text per page < 50 characters and images are present, marks document as scanned.
  4. OCR Abstraction: Checks if system OCR engine (e.g. Tesseract) is configured. If unconfigured, explicitly reports `OCR_ENGINE_NOT_CONFIGURED` without falsifying OCR output.
  5. Vector Chunking: Segments extracted text into semantically cohesive paragraphs (approx 300–600 tokens) with exact page and paragraph metadata, embedded via `gemini-embedding-2` (768-dim) into Qdrant collection `case_document_chunks`.

### Feature C: Structured AI Document Summary
- Extracts:
  - Document Category (FIR, Notice, Agreement, Court Order, etc.).
  - Parties Involved (Entities, roles, representatives).
  - Key Dates (Execution dates, limitation periods, hearing dates).
  - Subject Matter & Summary Overview.
  - Statutory Provisions Cited.
  - Obligations, Covenants, & Conditions.
  - Deadlines & Action Items.
  - Critical Risks, Liabilities, & Red Flags.
  - Missing Information / Incomplete Exhibits.
- Provenance: Every extracted fact is tagged with `pageNumber` and `paragraphNumber`.

### Feature D: Specialized FIR (First Information Report) Analysis
- **Statutory Safeguards**:
  - FIRs represent unsubstantiated police allegations, never judicial guilt.
  - Explicit warning banner: *"An FIR contains initial allegations recorded by police and does NOT constitute evidence or a finding of guilt."*
- **Extraction Components**:
  - Police Station, FIR Number, Registration Date & Time.
  - Complainant / Informant details.
  - Accused / Suspect details.
  - Date, time, and location of alleged incident.
  - Alleged acts and criminal allegations.
  - Penal sections mentioned (e.g. BNS vs predecessor IPC).
  - Witnesses & recovery of evidence noted.
  - Procedural Next Steps (Arrest guidelines under BNSS §35 / CrPC §41A, anticipatory bail applicability under BNSS §482 / CrPC §438).
  - Questions to discuss with legal counsel.

### Feature E: Specialized Legal Notice Analysis
- **Key Extractions**:
  - Sender (Claimant / Advocate) and Addressee.
  - Date of Notice & Service details.
  - Specific Grievances & Allegations.
  - Primary Demands (Monetary settlement, specific performance, cessation of activity).
  - Deadlines (Statutory response windows, e.g. 15 days under Section 138 NI Act, 30 days under Consumer Protection Act).
  - Threatened Consequences (Civil suit, criminal prosecution, arbitration).
  - Ambiguous / Overly broad clauses.
  - Strategic questions for an advocate consultation.

### Feature F: Commercial Contract & Agreement Analysis
- **Supported Instruments**:
  - Rental / Lease Agreements, Employment Contracts, Master Service Agreements (MSA), Non-Disclosure Agreements (NDA), Partnership Deeds, Vendor Contracts.
- **Key Extractions**:
  - Contracting Parties & Effective Dates.
  - Term & Termination Triggers (Termination for convenience, for cause, cure periods).
  - Payment Obligations, Penalties, & Interest.
  - Confidentiality & Non-Compete Scope.
  - Indemnity & Limitation of Liability (Detects unilateral or uncapped indemnification).
  - Dispute Resolution Mechanism (Arbitration seat, governing law, exclusive court jurisdiction).
  - Missing Standard Protective Clauses.
  - Clauses requiring professional legal review.

### Feature G: Conversational "Ask Your Document" (Document RAG)
- Document-specific conversational assistant answering queries grounded exclusively in the uploaded document.
- Strictly retrieves from Qdrant `case_document_chunks` filtered by server-verified `owner_user_id` and `document_id`.
- Refuses to answer outside the scope of the document unless cross-referencing public statutory law (BNS, BNSS, BSA, COI) requested by the user.

### Feature H: Side-by-Side Document Comparison
- Compares Document A and Document B (e.g. Original Lease vs Renewal Lease, Employment Agreement vs Revised Offer).
- Synthesizes:
  - Identical / Unchanged clauses.
  - Modified terms (highlighting altered deadlines, liability caps, or financial amounts).
  - Newly added clauses.
  - Omitted / Deleted clauses.
  - Risk assessment of the differences with page/paragraph citations.

---

## 3. Strict Server-Side Tenant & Vector Isolation

In Qdrant, confidential user documents reside exclusively in `case_document_chunks`.
Every query submitted to this collection **MUST** include:
```json
{
  "must": [
    { "key": "owner_user_id", "match": { "value": "<server_verified_user_id>" } },
    { "key": "document_id", "match": { "value": "<server_verified_document_id>" } }
  ]
}
```
If a document is associated with a case, `case_id` is also injected.
The frontend browser is NEVER trusted to provide tenant filtering parameters.

---

## 4. Google Gemini Configuration Verification

All Phase 8 document intelligence features inherit the verified live models from Phase 6 and Phase 7:
- **Generation Model**: `gemini-3.8-flash` (Structured JSON outputs, strict prompt boundaries, citation verification).
- **Embedding Model**: `gemini-embedding-2` (768-dimensional normalized vectors via Matryoshka Representation Learning).
- **Mock Quarantining**: Mock embedding and generation fallbacks are strictly confined to offline unit tests (`mock_mode=True`) and never utilized in production.
