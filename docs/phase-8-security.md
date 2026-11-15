# NyayaAI — Phase 8 Security & Legal Safeguards Specification
## Tenant Isolation, Upload Protection & Confidentiality Defense

> **STATUS: LOCKED FOR PHASE 8 IMPLEMENTATION**  
> **BASELINE: docs/security-architecture.md & AGENTS.md**

---

## 1. Multi-Tenant Vector & Storage Isolation

1. **Storage Isolation**:
   - Uploaded files are placed in isolated object storage paths:
     `user-documents/{userId}/{caseIdOrStandalone}/{docId}/{fileName}`
   - Storage buckets have private ACLs. Direct public access is disabled.
   - Client access uses temporary pre-signed URLs expiring in 15 minutes.

2. **Qdrant Vector Isolation**:
   - All chunks from uploaded documents are stored in `case_document_chunks`.
   - In every Qdrant query, Node.js and FastAPI enforce:
     `must: [{ key: "owner_user_id", match: { value: <req.user._id> } }, { key: "document_id", match: { value: <docId> } }]`
   - Chunks belonging to User A can NEVER be retrieved or seen by User B.
   - Private case chunks are never mixed with public legal corpus queries (`legal_statute_chunks` and `legal_judgment_chunks`).

---

## 2. File Upload Defense & Magic-Byte Validation

To prevent malicious file uploads (e.g., polyglot files, executables masquerading as PDFs):
1. **Extension Checking**: File extension must be `.pdf`, `.docx`, `.doc`, or `.txt`.
2. **MIME-Type Checking**: Declared MIME type must match allowed list.
3. **Magic Byte Inspection**:
   - PDF: Starts with `%PDF-` (`0x25 0x50 0x44 0x46 0x2D`).
   - DOCX: Starts with PK zip header (`0x50 0x4B 0x03 0x04`).
   - TXT: Valid UTF-8 string with no binary null bytes (`\x00`).
4. **File Size Enforcement**: Strict ceiling of 25MB (26,214,400 bytes).

---

## 3. Mandatory Indian Legal Safeguards

1. **Allegation vs. Guilt Safeguard**:
   - An FIR or Police Notice contains allegations, not proven facts.
   - System prompts strictly forbid declaring any party guilty or criminally liable based on an FIR.
   - Mandatory output banner:
     *"NOTICE: An FIR contains initial accusations filed with law enforcement. It does not establish culpability or evidence of guilt."*

2. **Zero Hallucinated Criminal Sections**:
   - The AI will never invent penal provisions.
   - If an FIR mentions colonial IPC sections (e.g. 420, 302, 376), it notes the cross-mapped BNS sections (e.g. 318, 103, 64) with explicit indication that judicial proceedings apply the statute in force at the time of the alleged offense (Article 20(1) Constitution of India - Protection against ex post facto laws).

3. **Confidentiality in Audit Logging**:
   - Audit logs record document IDs, file sizes, and operations, but NEVER write raw document excerpts or confidential party names into logs.

---

## 4. Step 3 Verification Record: Implemented Security Controls

The following security controls have been implemented and verified via automated test suite `apps/server/tests/document-upload.test.js`:

| Security Mechanism | Implementation File | Verification Test | Status |
|---|---|---|:---:|
| **Authentication Enforcement** | `apps/server/src/routes/document.routes.js` | Rejects unauthenticated upload with 401 | **PASS** |
| **Owner ID Impersonation Guard** | `apps/server/src/controllers/document.controller.js` | Server enforces `req.user._id`, rejects client override | **PASS** |
| **Case Authorization Guard** | `apps/server/src/controllers/document.controller.js` | Rejects unauthorized case attachment with 403 | **PASS** |
| **Magic-Byte Signature Verification** | `apps/server/src/utils/fileValidation.js` | Rejects MIME spoofing & corrupted headers with 400 | **PASS** |
| **Executable Rejection (PE/ELF/Scripts)** | `apps/server/src/utils/fileValidation.js` | Rejects MZ, ELF, Mach-O headers with `EXECUTABLE_REJECTED` | **PASS** |
| **Text Null-Byte Inspection** | `apps/server/src/utils/fileValidation.js` | Rejects binary null bytes in `.txt` with `BINARY_DATA_IN_TEXT_FILE` | **PASS** |
| **Empty File Rejection** | `apps/server/src/utils/fileValidation.js` | Rejects 0-byte uploads with `EMPTY_FILE` | **PASS** |
| **Configurable Size Boundary** | `apps/server/src/utils/fileValidation.js` | Rejects files > 25MB with `FILE_TOO_LARGE` | **PASS** |
| **User Duplicate Detection** | `apps/server/src/controllers/document.controller.js` | Rejects duplicate hash for same user with 409 Conflict | **PASS** |
| **Database-Level Unique Index** | `apps/server/src/models/Document.js` | Enforces unique compound index `{ ownerId: 1, sha256Hash: 1 }`, race-condition safe | **PASS** |
| **Path Traversal Defense** | `apps/server/src/services/storage.service.js` | Guards `resolveStoragePath` against `..` escapes | **PASS** |
| **Anti-IDOR Access Control** | `apps/server/src/controllers/document.controller.js` | Rejects cross-user metadata and binary downloads with 403 | **PASS** |
| **Storage Rollback on DB Error** | `apps/server/src/controllers/document.controller.js` | Deletes stored file if MongoDB persistence fails (including duplicate key error) | **PASS** |
| **Storage Cleanup on Deletion** | `apps/server/src/controllers/document.controller.js` | Deletes binary from storage and removes empty document folder | **PASS** |
| **Safe Oversized Stream Handling** | `apps/server/src/middleware/upload.middleware.js` | Pauses stream, frees memory (`chunks.length = 0`), returns HTTP 413 without socket crash | **PASS** |
| **Multipart Field Restrictions** | `apps/server/src/middleware/upload.middleware.js` | Enforces single file part named `'file'`, rejects multiple files or unexpected fieldnames | **PASS** |

---

## 5. Step 4 Verification Record: Extraction Pipeline Security Controls

The following extraction pipeline security mechanisms have been implemented and verified via automated test suites `apps/ai-service/tests/test_document_extractor.py` and `apps/server/tests/document-processing.test.js`:

| Security Mechanism | Implementation File | Verification Test | Status |
|---|---|---|:---:|
| **Processing Authentication** | `apps/server/src/routes/document.routes.js` | Rejects unauthenticated `/process`, `/status`, `/extraction` with 401 | **PASS** |
| **Anti-IDOR Ownership Guard** | `apps/server/src/controllers/document.controller.js` | User B cannot process or view User A's document (403 FORBIDDEN) | **PASS** |
| **Concurrent Processing Guard** | `apps/server/src/controllers/document.controller.js` | Rejects duplicate processing request if in flight (409 Conflict) | **PASS** |
| **DOCX ZIP Bomb Defense** | `apps/ai-service/app/services/document_extractor.py` | Enforces 50MB uncompressed, 5,000 files, 100x ratio limits | **PASS** |
| **DOCX Safe XML Parsing** | `apps/ai-service/app/services/document_extractor.py` | Standard library ElementTree prevents XXE / entity expansions | **PASS** |
| **PDF Page Limit Ceiling** | `apps/ai-service/app/services/document_extractor.py` | Rejects PDFs > 500 pages with `PDF_PAGE_LIMIT_EXCEEDED` | **PASS** |
| **Honest OCR Zero-Mock Policy** | `apps/ai-service/app/services/ocr_service.py` | Discloses missing Tesseract, returns `OCR_ENGINE_NOT_CONFIGURED` without mock text | **PASS** |
| **Legacy DOC Format Safety** | `apps/ai-service/app/services/document_extractor.py` | Rejects OLE2 `.doc` with `UNSUPPORTED_EXTRACTION_FORMAT` safely | **PASS** |
| **Internal Microservice Secret** | `apps/ai-service/app/api/routes/document_processing.py` | Validates `X-AI-Service-Secret`, rejects invalid secret with 403 | **PASS** |
| **Extraction Artifact Isolation** | `apps/server/src/controllers/document.controller.js` | Persists `${storageKey}.extraction.json` in private storage | **PASS** |
| **Complete Storage Cleanup** | `apps/server/src/controllers/document.controller.js` | Deletes both binary file and extraction JSON on document deletion | **PASS** |

---

## 6. Architectural Memory Limitation & Scope Boundaries

1. **In-Memory Buffering Limitation**:
   - The zero-dependency multipart parser in `upload.middleware.js` buffers incoming file bytes in V8 memory up to the 25MB ceiling before parsing.
   - Immediate memory cleanup (`chunks.length = 0`) is executed upon stream completion, oversized limit trigger, or client disconnect (`req.on('close')`).
   - *Limitation*: Heavy concurrency of large uploads (e.g., 20+ concurrent 25MB files) can elevate V8 heap memory.
   - *Production Recommendation*: Replace in-memory buffering with disk-spooling streaming (e.g. `busboy` writing directly to `storage/tmp/`) once external package installation is unblocked.

2. **Legacy Microsoft Word (.doc) Extraction Boundary**:
   - `.doc` (OLE2 binary) files are permitted for secure upload and private storage.
   - Step 4 text extraction and AI analysis strictly support `.pdf`, `.docx`, and `.txt`.
   - When extraction is triggered on a legacy `.doc` file, the system will not attempt OpenXML parsing; it will mark the document as `UNSUPPORTED_EXTRACTION_FORMAT` and notify the user to upload modern `.docx` or `.pdf`.

