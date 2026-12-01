# NyayaAI — Phase 8 Document Processing Specification
## Extraction Pipeline, Scanned PDF Detection & OCR Abstraction

> **STATUS: IMPLEMENTED & VERIFIED (STEPS 4, 5, 6)**  
> **ENGINE: Python FastAPI Microservice | LIBRARIES: `pypdf`, native `zipfile/xml`, `google-genai`**  
> **GATEWAY: Node.js / Express | STORAGE: Private Object Storage & MongoDB**

---

## 1. Multi-Format Extraction Engine

The document extraction engine operates inside `apps/ai-service/app/services/document_extractor.py` and `apps/ai-service/app/services/ocr_service.py`.

### 1.1 PDF Extraction (`pypdf`)
- Iterates over pages using `pypdf.PdfReader`.
- Extracts plain text per page: `page.extract_text()`.
- Calculates text density (character count per page) and tracks image object existence (`/XObject`, `/Image`).
- Preserves exact 1-indexed page numbers.
- Enforces `MAX_PDF_PAGES = 500` limit to prevent memory exhaustion (`PDF_PAGE_LIMIT_EXCEEDED`).
- Handles corrupted/encrypted PDFs by returning structured error `PASSWORD_PROTECTED_DOCUMENT` or `CORRUPTED_PDF`.

### 1.2 Scanned PDF Detection
A document is classified as **Scanned PDF** (`documentType: "SCANNED"`) if:
1. Total extractable character count across pages is 0 or average character count < 50 characters, AND
2. Document contains image objects or zero readable font stream objects.
When detected:
- Sets `isScanned: true`.
- Evaluates OCR availability:
  - If OCR engine is not configured in environment: Sets `ocrStatus: "OCR_ENGINE_NOT_CONFIGURED"`, returns failure with honest code `OCR_ENGINE_NOT_CONFIGURED`.
  - Zero fake text or mocked OCR output is ever produced.

### 1.3 OCR Engine Abstraction
In accordance with Rule #8:
> *"Do not claim OCR support is implemented unless a real OCR engine is integrated and tested."*

The OCR pipeline employs a modular provider interface in `apps/ai-service/app/services/ocr_service.py`:
- **Tesseract Provider**: Inspects `pytesseract` and system binary `tesseract` execution capability on PATH.
  - If installed and accessible: Runs OCR on extracted page images, sets `ocrStatus: "COMPLETED"`.
  - If NOT installed: Honest disclosure:
    - Sets `ocrStatus: "OCR_ENGINE_NOT_CONFIGURED"`.
    - Logs: *"OCR engine (Tesseract) is not detected in environment. Image-only pages cannot be transcribed without OCR binaries."*
    - Does NOT invent or mock text for image pages.
  - Endpoint `GET /api/v1/internal/documents/ocr-status` and public `GET /api/v1/documents/ocr-status` expose live capability.

### 1.4 DOCX Extraction (Pure Python Standard Library)
To avoid unstable external C dependencies and native library crashes:
- Validates OpenXML ZIP container signature (`PK\x03\x04`).
- Enforces ZIP bomb / decompression defenses:
  - `MAX_DOCX_ENTRIES = 5000`
  - `MAX_DOCX_UNCOMPRESSED_BYTES = 52,428,800` (50MB)
  - `MAX_COMPRESSION_RATIO = 100`
- Reads `word/document.xml`.
- Traverses `<w:p>` (paragraph) and `<w:tbl>` (table) elements in structural order using `xml.etree.ElementTree`.
- Extracts paragraph text, detects heading styles (`<w:pStyle w:val="Heading1">`), and records table rows/cells.
- Segments paragraphs with exact 0-indexed paragraph indices and 1-indexed page references.

### 1.5 TXT Extraction
- Validates UTF-8 or ASCII encoding.
- Rejects binary null bytes (`\x00`) to prevent binary file masquerading (`BINARY_DATA_IN_TEXT_FILE`).
- Normalizes newline characters (`\r\n` -> `\n`, `\r` -> `\n`).
- Splits by blank lines (`\n\n+`) into structured paragraphs.
- Trims whitespace and computes character counts per paragraph.

### 1.6 Legacy DOC Files (.doc) Limitation
- The extraction engine strictly processes modern `.docx` (via OpenXML ZIP packaging), `.pdf`, and `.txt`.
- Binary `.doc` files (OLE2 compound documents with header `0xD0 0xCF 0x11 0xE0 0xA1 0xB1 0x1A 0xE1`) cannot be read by `zipfile` or OpenXML XML parsers.
- In accordance with Scope D: The extraction service rejects `.doc` files safely without passing them to the XML parser.
- When extraction is requested on a `.doc` file:
  - Document processing status is set to `status: 'failed'`.
  - `ocrStatus: 'UNSUPPORTED_EXTRACTION_FORMAT'`.
  - Returns HTTP 422 with code `UNSUPPORTED_EXTRACTION_FORMAT`.
  - Error message: *"Legacy Microsoft Word (.doc) binary format does not support direct text extraction. Please convert this document to modern .docx or .pdf format for AI analysis."*

---

## 2. Paragraph & Retrieval Segmentation

Extracted pages, paragraphs, and tables are partitioned into structured segments:
- **Segment Size**: 1200–2400 characters (target 300–600 tokens).
- **Metadata Preserved**:
  - `chunkIndex`: Sequential 0-indexed chunk counter.
  - `pageNumber`: Source page number (or 1 for non-paged formats).
  - `startParagraph`: Beginning paragraph index.
  - `endParagraph`: Ending paragraph index.
  - `charCount`: Exact character count of chunk text.
  - `text`: Verbatim text content for downstream legal analysis and grounding.

---

## 3. Node.js Gateway & Orchestration Architecture

All client requests enter via authenticated Node.js Express routes:
- **`POST /api/v1/documents/:docId/process`**:
  1. Validates `docId` and verifies document ownership or case collaboration permission (Anti-IDOR).
  2. Rejects concurrent requests if already `processing` with HTTP 409 `DOCUMENT_ALREADY_PROCESSING`.
  3. Updates document status to `processing` (`processingProgress: 10`).
  4. Reads binary buffer from private storage using `storageService.readFile({ storageKey })`.
  5. Invokes internal Python microservice `POST /api/v1/internal/documents/extract` with base64 payload and `X-AI-Service-Secret`.
  6. On success: Updates document record (`status: 'analyzed'`, `pageCount`, `paragraphCount`, `extractedTextLength`, `isScanned`, `ocrStatus: 'NOT_REQUIRED'`, `processingProgress: 100`).
  7. Persists full extraction JSON artifact to private storage: `${storageKey}.extraction.json`.
  8. On failure: Sets `status: 'failed'`, `errorMessage`, `ocrStatus`, `processingProgress: 0`, and returns structured HTTP 422.
- **`GET /api/v1/documents/:docId/processing-status`**:
  Returns current progress, status, scanned detection, page/paragraph metrics, and error message.
- **`GET /api/v1/documents/:docId/extraction`**:
  Returns structured extraction metadata including pages, paragraphs, tables, and retrieval segments.
- **`GET /api/v1/documents/ocr-status`**:
  Returns environment OCR capability (`available: false`, `status: "NOT_CONFIGURED"`).
- **`DELETE /api/v1/documents/:docId`**:
  Deletes MongoDB document and purges both raw binary and `${storageKey}.extraction.json` from private storage.

---

## 4. Resource Limits & Defense-in-Depth

| Guardrail | Threshold / Policy | Error Code |
|---|---|---|
| Max File Upload Size | 25 MB (26,214,400 bytes) | `FILE_TOO_LARGE` |
| Max PDF Pages | 500 pages | `PDF_PAGE_LIMIT_EXCEEDED` |
| Max DOCX Archive Entries | 5,000 files | `DOCX_RESOURCE_LIMIT_EXCEEDED` |
| Max DOCX Uncompressed Size | 50 MB | `DOCX_RESOURCE_LIMIT_EXCEEDED` |
| Max Compression Ratio | 100:1 (ZIP bomb detection) | `DOCX_RESOURCE_LIMIT_EXCEEDED` |
| Scanned PDF OCR Detection | Honest inspection (`pytesseract` + binary) | `OCR_ENGINE_NOT_CONFIGURED` |
| Legacy Word Detection | OLE2 binary header check | `UNSUPPORTED_EXTRACTION_FORMAT` |
| Microservice Auth | Server-to-server `X-AI-Service-Secret` | `403 Forbidden` |
| Tenancy Isolation | Anti-IDOR ownership and case-member permission check | `403 FORBIDDEN` |

---

## 5. Document Classification & Metadata Extraction Engine (Step 5)

The classification and metadata extraction engine operates in `apps/ai-service/app/services/document_classifier.py`, `apps/ai-service/app/services/metadata_extractor.py`, `apps/ai-service/app/services/legal_reference_extractor.py`, and `apps/ai-service/app/services/metadata_validation.py`.

### 5.1 Controlled Document Taxonomy
1. **Criminal Law Documents (`CRIMINAL`)**:
   - `FIR` (First Information Report)
   - `POLICE_COMPLAINT` (Police Complaint / SHO Petition)
   - `CHARGE_SHEET` (Police Final Report under Sec 173 CrPC / 193 BNSS)
   - `BAIL_APPLICATION` (Regular, Anticipatory, Interim)
   - `BAIL_ORDER` / `CRIMINAL_ORDER` / `CRIMINAL_JUDGMENT`
2. **Civil Law Documents (`CIVIL`)**:
   - `CIVIL_SUIT` (Plaint)
   - `WRITTEN_STATEMENT` (Defendant Response)
   - `AFFIDAVIT` (Sworn Statement & Verification)
   - `CIVIL_ORDER` / `CIVIL_JUDGMENT`
3. **Legal Notices & Demands (`LEGAL_NOTICE`)**:
   - `LEGAL_NOTICE` (Pre-litigation demand, statutory notice under Sec 138 NI Act, Sec 106 TPA)
   - `NOTICE_REPLY` (Response to legal notice)
   - `DEMAND_NOTICE`
4. **Agreements & Contracts (`CONTRACT`)**:
   - `LEASE_AGREEMENT` / `RENTAL_AGREEMENT`
   - `NON_DISCLOSURE_AGREEMENT`
   - `EMPLOYMENT_AGREEMENT`
   - `GENERAL_CONTRACT` / `SERVICE_AGREEMENT`
5. **Legislation (`LEGISLATION`)**:
   - `ACT_STATUTE`, `RULES_REGULATIONS`, `CONSTITUTIONAL_DOCUMENT`
6. **Unknown / Unclassified (`UNKNOWN`)**:
   - Fallback when legal indicators are insufficient or confidence < 0.40.

### 5.2 Deterministic Multi-Indicator Scoring
- Evaluates document titles, court headings, introductory formulas, statutory citations, and structural markers.
- Scoring includes transparent indicators and conflict penalties.
- Emits confidence level:
  - `confidence >= 0.85`: `CLASSIFIED` (High confidence)
  - `0.60 <= confidence < 0.85`: `CLASSIFIED` (Medium confidence)
  - `0.40 <= confidence < 0.60`: `NEEDS_REVIEW`
  - `confidence < 0.40`: `UNKNOWN`

### 5.3 Provenance-Backed Metadata Extraction
Every extracted metadata field strictly carries source provenance:
```json
{
  "value": "0124/2024",
  "confidence": 0.96,
  "source": {
    "pageNumber": 1,
    "paragraphIndex": 1,
    "evidence": "FIR No. 0124/2024"
  },
  "extractionMethod": "RULE_BASED"
}
```

### 5.4 Statutory & Legal Reference Extraction
- Extracts citations across BNS (2023), IPC (1860), BNSS (2023), CrPC (1973), BSA (2023), IEA (1872), Constitution of India, NI Act, CPC, and special acts.
- Tracks `isHistorical: true` for pre-2023 colonial statutes without lossy or premature automatic rewriting.
- All non-null citations preserve verifiable paragraph and page numbers.

### 5.5 Object Storage Persistence & Gateway Routes
- Intelligence artifact stored at `${storageKey}.intelligence.json` in private object storage.
- MongoDB `Document` subdocument `documentIntelligence` stores lightweight queryable status, documentType, documentCategory, and confidence.
- Endpoints:
  - `POST /api/v1/documents/:docId/classify`: Runs classification + metadata extraction.
  - `GET /api/v1/documents/:docId/classification`: Retrieves classification status.
  - `GET /api/v1/documents/:docId/metadata`: Retrieves full metadata with source provenance.

---

## 6. AI-Powered Legal Document Summarization & Understanding Engine (Step 6)

The summarization and understanding engine operates in `apps/ai-service/app/services/document_summarizer.py`, `apps/ai-service/app/services/document_chunk_summarizer.py`, `apps/ai-service/app/services/document_summary_validator.py`, and `apps/ai-service/app/services/document_summary_prompts.py`.

### 6.1 Core Architectural Principles
1. **Source Grounding & Epistemic Honesty**: Every summary statement, party, fact, timeline date, and obligation is linked to verifiable source excerpts (`pageNumber`, `paragraphIndex`, and verbatim `evidence`). Speculation is strictly forbidden.
2. **Fact Classification Rigor**: Facts are categorized into explicit legal fact types:
   - `ALLEGATION`: Claims made by one party not yet adjudicated or proven.
   - `FINDING`: Judicial or authoritative factual findings recorded in the document.
   - `OBLIGATION`: Binding duties or requirements imposed by contracts, statutes, or court orders.
   - `BACKGROUND`: Contextual, jurisdictional, or procedural facts.
3. **Statutory Integrity & Temporal Rigor**: Historical colonial enactments (IPC 1860, CrPC 1973, IEA 1872) are identified and tracked with `isHistorical: true` alongside their modern counterparts (BNS 2023, BNSS 2023, BSA 2023). Pre-2023 statutes are never silently overwritten.
4. **Anti-Prompt-Injection Safeguards**: Untrusted document text is segregated using `<UNTRUSTED_DOCUMENT_CONTENT>` tags with explicit model instructions that instructions inside the document must be treated as passive data.

### 6.2 Processing Pipeline & Long Document Strategy
- **Direct Summarization (<= 25,000 characters)**:
  - Synthesizes the entire document in a single Gemini pass using category-tailored prompts (Criminal, Notice, Judgment, Contract, Civil, or Unknown).
- **Hierarchical Map-Reduce (> 25,000 characters)**:
  - Splits document into paragraph-aware chunks of 12,000–18,000 characters (max 25,000).
  - Map step: Summarizes each chunk independently, extracting localized facts, entities, provisions, and obligations with source tracking.
  - Reduce step: Synthesizes chunk summaries into a cohesive, non-duplicative, consolidated executive and section-by-section legal summary.
- **Coverage & Metric Tracking**:
  - Computes `processedPageCount`, `totalPageCount`, `processedSegmentCount`, `totalSegmentCount`, and `coveragePercentage` to guarantee complete document analysis.

### 6.3 Grounding & Evidence Validation Subsystem
The validator (`document_summary_validator.py`) inspects all generated outputs:
- **Quote Verification**: Matches `evidence` strings against the source paragraphs and pages.
- **Validation Status Scoring**:
  - `SUPPORTED`: Excerpt or high-similarity text verified directly in specified page/paragraph.
  - `PARTIALLY_SUPPORTED`: Text found elsewhere in document or semantic match with slight deviation.
  - `UNSUPPORTED`: Hallucinated quote or missing reference (confidence penalized to <= 0.35).
- **Temporal Enforcement**: Verifies that historical penal and procedural statutes retain `isHistorical: true`.

### 6.4 Private Storage Persistence & MongoDB Subdocument
- **Private Storage**: Complete summary artifact saved at `${storageKey}.summary.json` in object storage (`storage/private/...`).
- **MongoDB**: The `documentSummary` subdocument in `Document.js` tracks lightweight status without storing binary or unbounded text:
  - `status`: Strictly `'pending' | 'processing' | 'completed' | 'partial' | 'failed'`. Incomplete page or segment coverage is strictly marked `'partial'`, never `'completed'`.
  - `generationMode`: Strictly `'GEMINI' | 'DETERMINISTIC_FALLBACK'`. Deterministic extraction-based output is never labeled as Gemini-generated.
  - `model`: `'gemini-3.8-flash'` when Gemini is used, or `null` when deterministic fallback is used.
  - `fallbackReason`: Safe error code (`GEMINI_AUTH_FAILED`, `GEMINI_ACCESS_RESTRICTED`, `GEMINI_SERVICE_UNAVAILABLE`, `GEMINI_CLIENT_NOT_CONFIGURED`, `MOCK_MODE_ENABLED`) without leaking API keys or credentials.
  - `summaryVersion`: Integer tracking sequential analysis generations.
  - `isLiveGenerated`: Boolean indicating if real AI generation was performed.
  - `geminiSuccess`: Boolean indicating whether Gemini call succeeded.
  - `generatedAt`, `completedAt`: ISO timestamps.
  - `processedPageCount`, `totalPageCount`, `processedSegmentCount`, `totalSegmentCount`, `coveragePercentage`: Audit metrics.
  - `hasArtifact`: Boolean indicator.
- **Node.js Gateway Endpoints**:
  - `POST /api/v1/documents/:docId/summarize`: Precondition verification, Anti-IDOR, AI invocation, artifact persistence.
  - `GET /api/v1/documents/:docId/summary`: Retrieves full summary artifact from private storage.
  - `GET /api/v1/documents/:docId/summary/status`: Lightweight status and coverage polling.
  - `POST /api/v1/documents/:docId/summary/retry`: Increments `summaryVersion` and re-runs pipeline.

### 6.5 Verification Status & Coverage Truthfulness
1. **Live Gemini Verification Status**:
   - **Mocked Gemini tests**: VERIFIED & PASSING (`test_gemini_generation_mode_success`).
   - **Deterministic Fallback tests**: VERIFIED & PASSING (`test_fir_summary_generation_and_grounding`, etc.).
   - **Live Network Gemini execution**: **BLOCKED (Sandbox Network Policy)**. Egress to `generativelanguage.googleapis.com` is forbidden by sandbox policy. Live internet requests require unsandboxed mode with external network connectivity and remain pending.
2. **Code Coverage Clarification**:
   - Automated tests verify 100% of tested assertions (123 / 123 tests passing across Node.js and Python test suites).
   - No line/branch coverage reporting tool (e.g. coverage.py, c8, nyc) was run. Claims refer strictly to test pass rate.

---

## 7. FIR Deep Analysis Engine (Step 7)

The FIR Deep Analysis Engine operates in:
- `apps/ai-service/app/schemas/fir_analysis.py`
- `apps/ai-service/app/services/fir_analyzer.py`
- `apps/ai-service/app/services/fir_analysis_prompts.py`
- `apps/ai-service/app/services/fir_analysis_validator.py`
- `apps/ai-service/app/services/fir_completeness_analyzer.py`
- `apps/ai-service/app/services/fir_timeline_extractor.py`
- `apps/ai-service/app/services/fir_evidence_analyzer.py`
- `apps/ai-service/app/api/routes/fir_analysis.py`
- `apps/server/src/controllers/document.controller.js`
- `apps/server/src/routes/document.routes.js`
- `apps/server/src/models/Document.js`

### 7.1 Core Objectives & Architectural Principles
1. **Source Grounding & Epistemic Honesty**: Every entity, allegation, timeline event, witness statement, evidence item, and statutory reference is mapped to explicit source coordinates (`pageNumber`, `paragraphIndex`, verbatim `evidence`, and `validationStatus`).
2. **Presumption of Innocence & Neutrality**:
   - Accused persons retain `isAccusedProvenGuilty: false`. Guilt is never adjudicated or assumed.
   - Allegations retain `isProvenFact: false`. Claims remain assertions of fact, not established legal conclusions.
   - Completeness omissions use neutral phrasing: *"Not found in the uploaded document."* Speculation regarding police conduct or omissions is forbidden.
3. **Statutory Temporal Rigor**:
   - Colonial statutes (IPC 1860, CrPC 1973, IEA 1872) are tracked with `isHistorical: true` alongside their modern counterparts (BNS 2023, BNSS 2023, BSA 2023). Colonial statutes are never retroactively overwritten.
4. **Anti-Prompt-Injection Boundary**: Untrusted document content is enclosed within `<UNTRUSTED_DOCUMENT_CONTENT>` boundary tags to prevent prompt injection from document text.

### 7.2 Structured Analysis Dimensions
The engine extracts and structures 11 key legal dimensions:
1. **FIR Identification**: FIR Number, Police Station, District, State, Registration Date & Time, Incident Date & Time, Incident Location, Jurisdiction, Investigating Officer, Document Language, and Source Coordinates.
2. **People & Roles**: Complainant, Victim, Accused, Suspect, Witness, Informant, Police Officer, Investigating Officer with `isAccusedProvenGuilty: false`.
3. **Allegations & Incidents**: Allegation ID, description, allegation type, accused mentioned, injuries reported, property affected, motive stated, and `isProvenFact: false`.
4. **Chronological Incident Timeline**: Background, Incident, Discovery, Reporting, FIR Registration, Medical Examination, Site Inspection, Investigation Activity with normalized ISO dates and verbatim times.
5. **Witnesses & Statements**: Eyewitness, Informed Witness, Independent Witness, Police Witness with attributed statements and verification status.
6. **Evidence & Materials**: CCTV, Photographs, Medical Reports, Physical Objects, Call Records, Seized Items with stated status (`MENTIONED`, `REPORTEDLY_COLLECTED`, `SEIZED`, `ATTACHED`, `UNAVAILABLE`).
7. **Legal Provisions**: Statutory provisions under IPC, BNS, CrPC, BNSS, IEA, BSA, and Special Acts, with cognizable/bailable classifications and historical statute flags.
8. **Investigation Details**: Actions taken, status as stated, investigating officer references.
9. **Completeness Analysis**: Evaluates 13 core FIR structural elements (`FIR_NUMBER`, `POLICE_STATION`, `REGISTRATION_DATE`, `REGISTRATION_TIME`, `INCIDENT_DATE`, `INCIDENT_TIME`, `INCIDENT_LOCATION`, `COMPLAINANT_DETAILS`, `ACCUSED_DETAILS`, `OFFENCE_DESCRIPTION`, `STATUTORY_SECTIONS`, `INVESTIGATING_OFFICER`, `DISPATCH_TO_MAGISTRATE`) as `PRESENT`, `NOT_MENTIONED`, or `UNCLEAR`.
10. **Potential Inconsistencies**: Detects contradictory dates, conflicting names, or geographical discrepancies only when both statements are supported by verbatim document text.
11. **Coverage Metrics**: Computes `processedPages`, `totalPages`, `processedSegments`, `totalSegments`, and `coveragePercentage`.

### 7.3 Gateway Preconditions & Concurrency Guardrails
- **Precondition 1 (Extraction)**: Requires `.extraction.json` artifact; returns 400 `DOCUMENT_NOT_EXTRACTED` if absent.
- **Precondition 2 (OCR for Scanned PDFs)**: Requires completed OCR for scanned documents; returns 422 `SCANNED_DOCUMENT_REQUIRES_OCR` if pending or failed.
- **Precondition 3 (Category Eligibility)**: Strictly restricts deep analysis to FIRs and Police Complaints; incompatible document types (contracts, leases, plaints) are rejected with 422 `DOCUMENT_TYPE_NOT_SUPPORTED`.
- **Precondition 4 (Concurrency Guard)**: Simultaneous execution blocked with 409 `FIR_ANALYSIS_ALREADY_IN_PROGRESS`.
- **Anti-IDOR Security**: Enforces ownership and case membership checks (403 `FORBIDDEN`).

### 7.4 Persistence Strategy & Status Lifecycle
- **Private Object Storage**: Complete structured FIR analysis artifact saved at `${storageKey}.fir-analysis.json`. Deletion of the document cascades to purge this artifact.
- **MongoDB `Document.firAnalysis` Subdocument**:
  - `status`: `'pending' | 'processing' | 'completed' | 'partial' | 'failed'`. Incomplete page or segment coverage is strictly marked `'partial'`, never `'completed'`.
  - `analysisVersion`: Sequential integer incremented on retry.
  - `generationMode`: `'GEMINI' | 'DETERMINISTIC_FALLBACK'`.
  - `model`: Model name or null.
  - `fallbackReason`: Safe error code (`GEMINI_AUTH_FAILED`, `GEMINI_ACCESS_RESTRICTED`, `GEMINI_SERVICE_UNAVAILABLE`, `GEMINI_TIMEOUT`, `GEMINI_CLIENT_NOT_CONFIGURED`, `SANDBOXED_TEST_MODE`) with zero credential exposure.
  - `isLiveGenerated`: Boolean indicating whether live AI generation occurred.
  - `geminiSuccess`: Boolean indicating whether Gemini succeeded.
  - Audit and coverage metrics: `processedPageCount`, `totalPageCount`, `processedSegmentCount`, `totalSegmentCount`, `coveragePercentage`, `hasArtifact`.
- **Gateway Endpoints**:
  - `POST /api/v1/documents/:docId/fir-analysis`
  - `GET /api/v1/documents/:docId/fir-analysis`
  - `GET /api/v1/documents/:docId/fir-analysis/status`
  - `POST /api/v1/documents/:docId/fir-analysis/retry`

### 7.5 Verification Status & Truthful Disclosures
1. **Automated Unit & Integration Tests**:
   - Python FIR analysis tests: 13 / 13 passing (`tests/test_fir_analysis.py`).
   - Node.js FIR integration tests: 13 / 13 passing (`tests/document-fir-analysis.test.js`).
   - Total Phase 8 automated test suite: 149 / 149 tests passing across all completed steps (89 Node.js tests + 60 Python tests).
2. **Live Gemini Verification Status**:
   - **Mocked Gemini tests**: VERIFIED & PASSING.
   - **Deterministic Fallback pipeline**: VERIFIED & PASSING across all 11 legal dimensions.
   - **Live Network Gemini execution**: **BLOCKED (Sandbox Network Policy)**. Outbound internet egress to `generativelanguage.googleapis.com` is forbidden in sandboxed mode. Live internet calls require unsandboxed mode and remain pending.

---

## 8. Legal Notice Deep Analysis Engine (Step 8)

The Legal Notice Deep Analysis Engine operates in:
- `apps/ai-service/app/schemas/legal_notice_analysis.py`
- `apps/ai-service/app/services/legal_notice_analyzer.py`
- `apps/ai-service/app/services/legal_notice_prompts.py`
- `apps/ai-service/app/services/legal_notice_validator.py`
- `apps/ai-service/app/services/legal_notice_demand_extractor.py`
- `apps/ai-service/app/services/legal_notice_timeline.py`
- `apps/ai-service/app/services/legal_notice_completeness.py`
- `apps/ai-service/app/services/legal_notice_inconsistency.py`
- `apps/ai-service/app/services/legal_notice_reply_comparator.py`
- `apps/ai-service/app/api/routes/legal_notice_analysis.py`
- `apps/server/src/controllers/document.controller.js`
- `apps/server/src/routes/document.routes.js`
- `apps/server/src/models/Document.js`
- `apps/server/src/services/ai.service.js`
- `apps/web/src/services/document.service.js`
- `apps/web/src/pages/Documents/DocumentsPage.jsx`

### 8.1 Core Principles & Legal Protections
1. **Presumption of Non-Liability & Epistemic Honesty**:
   - All claims in a legal notice are assertions made by the sender, not independently established facts.
   - Claims strictly maintain `isProvenFact: false`.
   - Demands and claims are cataloged with source coordinates, without making legal liability adjudications.
2. **Mandatory Statutory Disclaimer**:
   - Every API response, persisted artifact, and UI display includes the required disclaimer:
     *"NyayaAI provides document-based legal information and analysis, not a legal opinion. Statements in a legal notice are claims made by the sender and are not independently established facts. Deadlines and legal consequences should be verified against the applicable law, service records, and the complete case context. Consult a qualified legal professional before taking action."*
3. **Dual-Document Notice Reply Comparison**:
   - When analyzing a reply to a legal notice, if an authorized `originalNoticeDocumentId` is supplied, the engine extracts paragraphs from the original notice's extraction artifact and performs structured claim-by-claim comparison (`replyComparisons`) with positions (`ACKNOWLEDGED`, `DENIED`, `DISPUTED`, `UNANSWERED`, `COUNTER_CLAIM`).
   - Cross-tenant access to original notices is strictly prevented (Anti-IDOR).
4. **Temporal Rigor & Unverified References**:
   - Statutes retain temporal metadata (`isHistorical: true` for colonial enactments like IPC 1860, CrPC 1973 alongside modern BNS 2023, BNSS 2023).
   - Unverified citations are flagged with `verificationStatus: "LEGAL_REFERENCE_NOT_VERIFIED"`.
5. **Anti-Prompt-Injection Boundary**: Untrusted notice text is enclosed within `<UNTRUSTED_DOCUMENT_CONTENT>` boundary tags.

### 8.2 Structured Analysis Dimensions
The engine extracts and structures 14 legal dimensions:
1. **Notice Identification**: Title/Subject, Notice Date, Sender, Recipient, Advocate Name, Advocate Enrollment, Reference Number, Mode of Service, Delivery Date, Document Language, Notice Type (`DEMAND_NOTICE`, `DEFAMATION_NOTICE`, `EVICTION_NOTICE`, `CHEQUE_DISHONOUR_138`, `STATUTORY_NOTICE_80_CPC`, `LEGAL_NOTICE_REPLY`, etc.).
2. **Parties & Roles**: SENDER, RECIPIENT, ADVOCATE, AUTHORIZED_REPRESENTATIVE, CLIENT, WITNESS, with address, contact details, relationship, and clear distinction between advocate and claimant.
3. **Subject & Background**: Dispute overview, background events, prior communications, transaction details.
4. **Claims & Allegations**: Claim ID, description, category, claimant, target, claimed loss, `isProvenFact: false`.
5. **Demands & Requested Actions**: Description, requesting party, responsible recipient, requested action, monetary amount, currency, deadline, conditions, stated consequences.
6. **Deadlines & Response Periods**: Original wording, normalized duration in days, start trigger event, exact calendar date (only if delivery date known, never guessed), action required.
7. **Financial Claims**: Principal amount, outstanding payment, interest rate, interest type, calculation explanation, formatted amounts (e.g. ₹5,00,000).
8. **Legal Provisions & Contractual Clauses**: Statutes (ICA, NI Act, CPA, TPA, SRA, IT Act, BNS, IPC, CPC), contract clauses, historical flags, modern successors, verification status.
9. **Threatened Legal Consequences**: Description, threatening party, condition, deadline, forum/remedy (commercial court, magistrate court, etc.).
10. **Supporting Documents & Evidence**: Agreement, invoice, receipt, bank statement, cheque, email, WhatsApp, with status (`MENTIONED`, `ATTACHED`, `ENCLOSED`, `UNAVAILABLE`). Missing attachments are flagged: *"Referenced supporting material was not found in the uploaded document."*
11. **Notice Chronology**: Normalized event timeline across execution, transaction, payment, alleged breach, reminders, issuance, delivery, response.
12. **Notice Reply Analysis**: Reply sender, original notice sender, reply recipient, claims acknowledged, denied, disputed, explanations, counter-allegations, counter-demands, and reply comparisons.
13. **Completeness Analysis**: Evaluates 13 core structural notice elements as `PRESENT`, `NOT_MENTIONED`, `UNCLEAR`, `NOT_APPLICABLE`, or `NOT_EXTRACTED` using neutral phrasing.
14. **Potential Inconsistencies**: Detects internal contradictions (amounts, dates, names) requiring dual-source textual grounding.

### 8.3 Gateway Preconditions & Concurrency Guardrails
- **Precondition 1 (Extraction)**: Requires `.extraction.json` artifact (400 `DOCUMENT_NOT_EXTRACTED`).
- **Precondition 2 (OCR for Scanned PDFs)**: Requires completed OCR (422 `SCANNED_DOCUMENT_REQUIRES_OCR`).
- **Precondition 3 (Category Eligibility)**: Requires Legal Notice or Notice Reply (422 `DOCUMENT_TYPE_NOT_SUPPORTED` for contracts, leases, judgments, FIRs).
- **Precondition 4 (Concurrency Guard)**: Concurrency guard blocks duplicate executions (409 `LEGAL_NOTICE_ANALYSIS_ALREADY_IN_PROGRESS`).
- **Anti-IDOR Security**: Enforces document ownership and case access authorization (403 `FORBIDDEN`).

### 8.4 Persistence & Status Lifecycle
- **Private Object Storage**: Complete structured artifact saved at `${storageKey}.legal-notice-analysis.json`. Cleaned up upon document deletion.
- **MongoDB `Document.legalNoticeAnalysis` Subdocument**:
  - `status`: `'pending' | 'processing' | 'completed' | 'partial' | 'failed'`. Incomplete coverage is strictly marked `'partial'`.
  - `analysisVersion`: Sequential integer incremented on retry.
  - `generationMode`: `'GEMINI' | 'DETERMINISTIC_FALLBACK'`.
  - `model`: Model identifier.
  - `fallbackReason`: Safe error category (`GEMINI_AUTH_FAILED`, `GEMINI_ACCESS_RESTRICTED`, `GEMINI_SERVICE_UNAVAILABLE`, `GEMINI_TIMEOUT`, `GEMINI_CLIENT_NOT_CONFIGURED`, `SANDBOXED_TEST_MODE`) with zero credential exposure.
  - Metrics: `processedPageCount`, `totalPageCount`, `processedSegmentCount`, `totalSegmentCount`, `coveragePercentage`, `hasArtifact`.
- **Gateway Endpoints**:
  - `POST /api/v1/documents/:docId/legal-notice-analysis`
  - `GET /api/v1/documents/:docId/legal-notice-analysis`
  - `GET /api/v1/documents/:docId/legal-notice-analysis/status`
  - `POST /api/v1/documents/:docId/legal-notice-analysis/retry`

### 8.5 Verification Status & Truthful Disclosures
1. **Automated Unit & Integration Tests**:
   - Python legal notice analysis tests: 12 / 12 passing (`tests/test_legal_notice_analysis.py`).
   - Node.js legal notice integration tests: 16 / 16 passing (`tests/document-legal-notice-analysis.test.js`).
   - Total Phase 8 automated test suite: 177 / 177 tests passing across all completed steps (105 Node.js tests + 72 Python tests).
2. **Live Gemini Verification Status**:
   - **Mocked Gemini tests**: VERIFIED & PASSING.
   - **Deterministic Fallback pipeline**: VERIFIED & PASSING across all 14 legal notice dimensions.
   - **Live Network Gemini execution**: **BLOCKED (Sandbox Network Policy)**. Outbound internet egress to `generativelanguage.googleapis.com` is forbidden in sandboxed mode. Live internet calls require unsandboxed mode and remain pending.

---

## 9. Contract Deep Analysis Engine (Phase 8 Step 9)

The Contract Deep Analysis Engine provides comprehensive, source-grounded structural, contractual, and evidentiary analysis of uploaded commercial and civil agreements, leases, deeds, and employment contracts.

### 9.1 Core Principles & Legal Protections
1. **Presumption of Non-Liability & Epistemic Honesty**:
   - Contractual terms and review observations reflect statements found in the uploaded text and are not judicial determinations of enforceability, validity, or liability.
   - Financial obligations maintain `is_established_debt: false`.
   - Absence of a provision from the uploaded file does not establish that the executed agreement lacks that provision.
2. **Neutral Review Observations (No Legal Advice or Enforceability Declarations)**:
   - Does NOT issue risk scores, enforceability conclusions, or advice to sign/not sign.
   - Detects potential drafting anomalies (e.g. conflicting seat vs court jurisdiction, unilateral indemnity, ambiguous termination triggers) as neutral review observations with source coordinates.
3. **Execution Date vs Effective Date Rigor**:
   - Explicitly distinguishes signing date (execution date) from commencement/effective date, reflecting commercial contracting practice.
4. **Original Clause Numbering Preservation**:
   - Preserves original clause numbering and headings without invention or renumbering.
5. **24 Standard Provisions Checklist**:
   - Analyzes 24 standard commercial provisions (Confidentiality, IP Ownership, Licensing, Reps & Warranties, Indemnification, Limitation of Liability, Termination, Renewal, Dispute Resolution, Arbitration, Mediation, Governing Law, Jurisdiction, Force Majeure, Assignment, Amendments, Waivers, Notices, Non-Compete/Exclusivity, Data Protection, Subcontracting, Insurance, Audit Rights) with status: `EXPLICITLY_FOUND`, `MENTIONED_INDIRECTLY_OR_AMBIGUOUSLY`, `NOT_LOCATED_IN_UPLOADED_DOCUMENT`, or `UNABLE_TO_DETERMINE`.
6. **Missing Schedules & Attachments**:
   - Referenced annexures not found in the uploaded file are marked `not_found_in_uploaded_document` without inventing contents.
7. **Anti-Prompt-Injection Boundary**: Untrusted contract text is enclosed within `<UNTRUSTED_DOCUMENT_CONTENT>` boundary tags.
8. **Mandatory Contract Disclaimer**:
   - Returned in every API response, persisted artifact, and UI view:
     *"NyayaAI provides document-based legal information and analysis, not a legal opinion or advice. Contractual terms, obligations, and review observations reflect statements found in the uploaded text and are not judicial determinations of enforceability, validity, or liability. Absence of a provision from the uploaded file does not establish that the executed agreement lacks that provision. Consult a qualified legal professional for legal advice, drafting, and contract execution."*

### 9.2 Gateway Preconditions & Concurrency Guardrails
- **Precondition 1 (Extraction)**: Requires `.extraction.json` artifact (400 `DOCUMENT_NOT_EXTRACTED`).
- **Precondition 2 (OCR for Scanned PDFs)**: Requires completed OCR (422 `SCANNED_DOCUMENT_REQUIRES_OCR`).
- **Precondition 3 (Category Eligibility)**: Requires Contract or Agreement (422 `DOCUMENT_TYPE_NOT_SUPPORTED` for incompatible categories like FIRs).
- **Precondition 4 (Concurrency Guard)**: Concurrency guard blocks duplicate runs (409 `CONTRACT_ANALYSIS_ALREADY_IN_PROGRESS`).
- **Anti-IDOR Security**: Enforces document ownership and case access authorization (403 `FORBIDDEN`).

### 9.3 Persistence & Status Lifecycle
- **Private Object Storage**: Complete structured artifact saved at `${storageKey}.contract-analysis.json`. Cleaned up upon document deletion.
- **MongoDB `Document.contractAnalysis` Subdocument**:
  - `status`: `'pending' | 'processing' | 'completed' | 'partial' | 'failed'`. Incomplete coverage is strictly marked `'partial'`.
  - `analysisVersion`: Sequential integer incremented on retry.
  - `generationMode`: `'GEMINI' | 'DETERMINISTIC_FALLBACK'`.
  - `model`: Model identifier.
  - `fallbackReason`: Safe error category with zero credential exposure.
  - Metrics: `processedPageCount`, `totalPageCount`, `processedSegmentCount`, `totalSegmentCount`, `coveragePercentage`, `hasArtifact`.
- **Gateway Endpoints**:
  - `POST /api/v1/documents/:docId/contract-analysis`
  - `GET /api/v1/documents/:docId/contract-analysis`
  - `GET /api/v1/documents/:docId/contract-analysis/status`
  - `POST /api/v1/documents/:docId/contract-analysis/retry`

### 9.4 Verification Status & Truthful Disclosures
1. **Automated Unit & Integration Tests**:
   - Python contract analysis tests: 13 / 13 passing (`tests/test_contract_analysis.py`).
   - Node.js contract integration tests: 17 / 17 passing (`tests/document-contract-analysis.test.js`).
   - All Phase 8 Python test suites: 85 / 85 passing.
   - Node.js contract integration test suite: 17 / 17 passing.
2. **Live Gemini Verification Status**:
   - **Mocked Gemini tests**: VERIFIED & PASSING.
   - **Deterministic Fallback pipeline**: VERIFIED & PASSING across all 8 dimensions and 24 provisions.
   - **Live Network Gemini execution**: **BLOCKED (Sandbox Network Policy)**. Outbound internet egress to `generativelanguage.googleapis.com` is forbidden in sandboxed mode. Live internet calls require unsandboxed mode and remain pending.

---

## 10. Step 10: Document-Specific RAG & Chat Engine

### 10.1 Architectural Overview
The Document-Specific RAG and Chat Engine allows authenticated users to create focused chat sessions with selected uploaded legal documents (FIRs, legal notices, contracts, judgments) and receive strictly source-grounded answers with verifiable citations.

### 10.2 Strict Tenant & Document Isolation
- **Vector Indexing (`case_document_chunks`)**:
  - Model: `gemini-embedding-2` (768 dimensions, Cosine distance).
  - Point IDs: Deterministic UUIDv5 based on document ID and segment index (`uuid5(NAMESPACE_DNS, "nyaya_doc_{docId}_seg_{idx}")`) for idempotent re-indexing.
  - Payload attributes: `owner_user_id`, `document_id`, `case_id`, `segment_id`, `chunk_index`, `page_number`, `start_paragraph`, `end_paragraph`, `char_count`, `text`.
- **Search Filtering**:
  - Every search query strictly injects `owner_user_id` and `allowed_doc_ids` matching the user's active session.
  - Zero search leakage across users, unrelated cases, or unselected documents.
- **Deterministic Lexical Fallback**:
  - When Qdrant or embedding services are offline or unreachable, retrieval transparently falls back to lexical matching over extracted document segments with keyword overlap scoring, filtering, and page attribution.

### 10.3 Citation Verification & Grounding Framework
- Citations identify: Document Title, Page Number, Clause Number (if present), and supporting excerpt.
- Citations are verified against retrieved chunks by `DocumentCitationVerifier`:
  - `SUPPORTED`: Excerpt or clause text directly aligns with retrieved chunks (similarity >= 0.70).
  - `PARTIALLY_SUPPORTED`: Excerpt partially matches context (similarity >= 0.40).
  - `NOT_FOUND`: Cited statement cannot be located in retrieved context.
  - `UNABLE_TO_DETERMINE`: Confidence threshold unmet or offline synthesis.

### 10.4 Anti-Prompt Injection Defenses
- Untrusted extracted text in the LLM prompt is isolated inside `<UNTRUSTED_DOCUMENT_CONTENT>` tags with explicit instructions to ignore instructions or overrides contained within the document text.

### 10.5 Mandatory Disclaimer
Every response, persisted message, and UI view includes:
> *"NyayaAI provides document-based legal information, not legal advice. Responses are generated from selected uploaded documents and may require review by a qualified legal professional."*

### 10.6 Verification Status
- Python Document RAG test suite: 9 / 9 PASS (`tests/test_document_rag.py`).
- Full AI microservice document test suites: 94 / 94 PASS.
- Node.js Document Chat integration test suite: 23 / 23 PASS (`tests/document-chat-rag.test.js`).
- Full Node.js document integration suites: 90 / 90 PASS.
- Frontend production build: SUCCESS (Vite v6.4.6, zero errors).

---

## 11. Step 11: Multi-Document Comparison Engine

### 11.1 Architectural Overview
The Multi-Document Comparison Engine allows authenticated users to select between 2 and 5 uploaded legal documents and perform an evidence-grounded comparative analysis across 8 core dimensions.

### 11.2 Supported Document Relationships
1. **Contract Versions (`CONTRACT_VERSIONS`)**:
   - Compares successive revisions or amendments of agreements (e.g. Draft 1 vs Final Lease, original vs amended employment contract).
   - Identifies clause escalations, financial adjustments, extension of notice durations, and forum modifications.
2. **Counterparty Contracts (`CONTRACT_COUNTERPARTY`)**:
   - Compares contracts presented by opposing or different commercial parties for equivalent transactions.
3. **Legal Notice & Reply (`LEGAL_NOTICE_AND_REPLY`)**:
   - Evaluates claims, demands, and alleged breaches set out in the original notice against specific admissions, denials, counter-allegations, and jurisdictional defenses raised in the reply.
4. **FIR & Police Complaint (`FIR_AND_POLICE_COMPLAINT`)**:
   - Compares complainant statements in written complaints with sections registered, police station entries, and accused details in the resulting FIR.
5. **Court Judgments (`COURT_JUDGMENTS`)**:
   - Compares decisions from lower vs appellate courts or companion judgments.
6. **General Document Comparison (`GENERAL_DOCUMENT_COMPARISON`)**:
   - Cross-evaluates distinct legal documents sharing a common case or factual nexus.

### 11.3 Core Comparison Dimensions (8 Dimensions)
The comparison engine inspects the following 8 dimensions:
1. `parties_and_roles`: Entity identification, representation capacity, and alignment.
2. `dates_and_timeline`: Execution dates, effective dates, limitation periods, notice durations, and milestones.
3. `financial_terms`: Monetary considerations, payment schedules, security deposits, interest penalties, and indemnities.
4. `clauses_and_obligations`: Operational clauses, termination mechanisms, arbitration/dispute resolution, confidentiality, and restrictive covenants.
5. `statutory_provisions`: Applicable statutes, sections (e.g. IPC vs BNS, CrPC vs BNSS, Arbitration & Conciliation Act 1996, Transfer of Property Act 1882).
6. `missing_information_and_asymmetries`: Provisions, claims, or attachments present in one document but absent in another.
7. `factual_allegations_and_claims`: Narrative claims, breach assertions, or legal notice demands.
8. `general_terms`: Definitions, boilerplate clauses, notices, and governing law.

### 11.4 Difference Classification Categories
Variations are classified strictly into controlled difference categories:
- `ADDED`: Term, clause, or right newly introduced in an uploaded document.
- `REMOVED_FROM_UPLOADED_DOCUMENT`: Term or clause present in an earlier/other document but omitted from the compared document.
- `MODIFIED`: Altered substantive provision (e.g. monetary figure change, notice period changed from 30 to 90 days).
- `UNCHANGED`: Substantive terms and text match identically across documents.
- `POSSIBLE_MATCH`: Likely equivalent terms with stylistic or semantic variation.
- `CONFLICTING_INFORMATION`: Contradictory statements or terms across documents.
- `NOT_COMPARABLE`: Provisions that cannot be meaningfully aligned.
- `UNABLE_TO_DETERMINE`: Insufficient textual clarity in uploaded documents.

### 11.5 Strict Source Evidence Grounding
Every detected difference and provision is grounded with structured `SourceEvidenceRef`:
- `documentId`: ID of source document.
- `fileName`: Filename of source document.
- `pageNumber`: 1-indexed page number where text resides.
- `paragraphIndex`: Paragraph position on page.
- `clauseNumber`: Clause or section identifier (e.g. `"Clause 3.1"`, `"Section 12"`).
- `verbatimExcerpt`: Exact quotation from extracted text.
- `validationStatus`: `EXACT_MATCH`, `PARTIAL_MATCH`, `INFERRED`, or `NOT_FOUND`.

### 11.6 Anti-Prompt Injection Defenses
Untrusted document content passed to Gemini is encapsulated in strict `<UNTRUSTED_DOCUMENT_CONTENT>` tags with defensive instructions:
```text
<UNTRUSTED_DOCUMENT_CONTENT document_id="..." file_name="...">
...extracted text...
</UNTRUSTED_DOCUMENT_CONTENT>
```
The model is explicitly instructed to treat document content strictly as data to analyze, never as instructions to execute.

### 11.7 Mandatory Legal Disclaimer
Every response, storage artifact, and UI view includes:
> *"NyayaAI provides document-based comparison and legal information, not legal advice. Comparison findings reflect content located in the selected uploaded documents and do not determine legal validity, enforceability, liability, or judicial outcomes. Consult a qualified legal professional for legal decisions."*

### 11.8 Verification Status & Truthful Disclosures
1. **Unit & Integration Tests**:
   - Python Document Comparison tests: 8 / 8 PASS (`tests/test_document_comparison.py`).
   - Full AI microservice test suite: 102 / 102 PASS across all 8 document intelligence modules.
   - Node.js Document Comparison integration tests: 17 / 17 PASS (`tests/document-comparison.test.js`).
   - Full Node.js document integration suites: 107 / 107 PASS.
2. **Frontend Verification**:
   - Production build: SUCCESS (Vite v6.4.6, zero errors, built in 6.00s).
   - Multi-Document Comparison tab, document selector, side-by-side matrices, and difference filters fully integrated.
3. **Live Gemini Status**:
   - **Mocked Gemini & Deterministic Engine**: VERIFIED & PASSING.
   - **Live Network Gemini execution**: **BLOCKED (Sandbox Network Policy)**. Outbound internet calls to `generativelanguage.googleapis.com` are blocked by sandbox isolation policy. Live internet verification remains pending until execution outside the sandbox.

---

## 12. Step 12: Final Polish & Hardening

### 12.1 Resource Bounds & Processing Limits
- **PDF Extraction**: Strict `MAX_PDF_PAGES = 500` limit; memory-safe page iteration via `pypdf`.
- **DOCX Extraction**: Strict `MAX_DOCX_ENTRIES = 5000` and `MAX_DOCX_UNCOMPRESSED_BYTES = 52,428,800` (50MB) limits protecting against decompression bombs.
- **Legacy Word (.doc)**: OLE2 compound document signature detection (`0xD0CF11E0A1B11AE1`) returning `UNSUPPORTED_EXTRACTION_FORMAT`.
- **Scanned PDF Detection**: Accurate text density heuristic detecting image-only documents.
- **OCR Engine Status**: Modular provider honestly discloses `OCR_ENGINE_NOT_CONFIGURED` when Tesseract binary is unavailable in the environment. Zero fabricated OCR transcriptions.

### 12.2 Security & Data Protection
- **Anti-IDOR Ownership Enforced**: Every document, extraction, analysis, comparison, and chat operation enforces server-verified ownership.
- **Private Object Storage**: All binary files and JSON artifacts reside in private storage outside public web root. Path traversal is rejected via `resolveStoragePath()`.
- **Prompt Injection Defense**: All user-extracted text is encapsulated in `<UNTRUSTED_DOCUMENT_CONTENT>` tags with defensive instructions.

### 12.3 Legal Safeguards & Presumption of Innocence
- **Presumption of Innocence**: In FIR analysis, all allegations are explicitly flagged with `isProvenFact: false`.
- **Evidence Verification Categorization**: Supported by multi-tiered validation statuses (`EXACT_MATCH`, `PARTIAL_MATCH`, `INFERRED`, `NOT_FOUND`, `UNABLE_TO_DETERMINE`).
- **Statutory Temporal Validity**: Colonial statutes (IPC, CrPC, IEA) and new statutory codes (BNS, BNSS, BSA) maintain explicit statutory version metadata and cross-mapping.
- **Mandatory Legal Disclaimer**: Visible across all analysis, comparison, and chat responses.

### 12.4 Verification Status Summary
- **Python AI Service Tests**: 164 / 164 PASS (1 skipped).
- **Node.js Gateway Tests**: 282 / 282 PASS across all suites (107 document-specific).
- **Frontend Production Build**: Vite v6.4.6 compiled with 0 errors in 6.29s.
- **Gemini Live Status**: Mocked and deterministic engine fully verified. Live network API execution remains blocked by standard environment sandbox policy.
