# NyayaAI — Phase 8 Step 3: Focused Security Audit Report

> **DOCUMENT STATUS:** RESOLVED & VERIFIED IN STEP 3.1  
> **AUDIT TARGET:** Phase 8 Step 3 & Step 3.1 — Secure Legal Document Upload, Private Storage, and Security Corrections  
> **BRANCH:** `feature/phase-8-legal-document-intelligence`  
> **BASE COMMIT AUDITED:** `7fb3646`  
> **CORRECTIONS VERIFIED:** November 15, 2026 (15/15 Security Tests Passing)  
> **AUDITOR:** Antigravity AI — Indian Legal Intelligence Platform  

---

## 1. Executive Summary & Audit Classification Matrix

In accordance with user authorization and security governance guidelines, a comprehensive read-only security audit and empirical test evaluation of Phase 8 Step 3 was executed.

The objective was to examine the custom zero-dependency upload middleware, storage abstraction, duplicate file protection, pre-signed URL mechanics, MIME consistency, and deletion cascading prior to beginning Phase 8 Step 4 (Document Extraction).

### 1.1 Summary Matrix

| Audit Area | Item Inspected | Classification | Severity | Finding Summary |
|---|---|---|---|---|
| **Audit 1.1** | Boundary split across stream chunks | `PASS` | Low | Buffer concatenation prior to part slicing ensures split boundaries are cleanly assembled. |
| **Audit 1.2** | Multiple form fields handling | `PASS` | Low | Text fields (`documentCategory`, `caseId`) correctly extracted into `req.body`. |
| **Audit 1.3** | Malformed & missing boundaries | `PASS` | Low | Missing boundary returns `400 INVALID_MULTIPART`; missing body boundaries returns `400 EMPTY_FILE`. |
| **Audit 1.4** | Truncated uploads & connection drops | `PASS` | Low | Stream error handlers catch network aborts cleanly; unclosed connections cleaned up by Node HTTP lifecycle. |
| **Audit 1.5** | Oversized streaming requests | `FAIL / WARNING` | Medium | Calling `req.destroy()` terminates socket immediately; client receives `ECONNRESET` rather than HTTP 400. |
| **Audit 1.6** | Memory usage & backpressure | `FAIL / WARNING` | High | Buffering 25MB payloads in V8 RAM without disk spooling risks high heap pressure under concurrent traffic. |
| **Audit 1.7** | Unexpected file field names | `WARNING` | Low | Accepts any file part regardless of fieldname (`req.file` populated from last file part). |
| **Audit 1.8** | Content-Length mismatch & timeouts | `WARNING` | Low | No verification between `Content-Length` header and actual streamed bytes; relies on 5m server socket timeout. |
| **Audit 2.1** | Compound index uniqueness | `FAIL` | High | Compound index `{ ownerId: 1, sha256Hash: 1 }` lacks `{ unique: true }`. |
| **Audit 2.2** | Duplicate upload race condition | `FAIL` | High | Concurrent identical uploads pass `findOne` check simultaneously, creating duplicate document records (Status 201). |
| **Audit 3.1** | Pre-signed download URLs | `NOT_APPLICABLE / INFO` | Medium | In local dev mode, `storage.nyaya-ai.internal` is a simulated URL; token is unverified locally. |
| **Audit 3.2** | Direct authenticated download route | `PASS` | Critical Guard | `GET /api/v1/documents/:docId/download` strictly enforces JWT auth and `verifyDocAccess` Anti-IDOR. |
| **Audit 3.3** | Cross-user download attempt | `PASS` | Critical Guard | Unauthorized users receive `403 Forbidden` on both metadata, download, and URL endpoints. |
| **Audit 4.1** | File format & MIME consistency | `PASS` | Low | `.pdf`, `.docx`, `.doc`, `.txt` consistently configured across models, validators, and middlewares. |
| **Audit 4.2** | Legacy `.doc` extraction compatibility | `WARNING` | Medium | Legacy `.doc` (OLE2 binary) permitted by upload, but incompatible with OpenXML parsers scheduled for Step 4. |
| **Audit 5.1** | Deletion authorization | `PASS` | High Guard | Only document owner or case member with `manage_documents` can delete documents. |
| **Audit 5.2** | Evidence exhibit integrity | `PASS` | High Guard | Deleting a document safely unlinks linked `EvidenceItem` records (`documentId: null`) without deleting them. |
| **Audit 5.3** | Storage deletion failure handling | `PASS` | Medium Guard | Tolerates missing files (`ENOENT`) and catches storage errors without aborting MongoDB document deletion. |

---

## 2. Audit 1 — Multipart Upload Parser (`upload.middleware.js`)

**Target File:** `apps/server/src/middleware/upload.middleware.js`

### 2.1 Boundary Parsing Across Stream Chunks (`PASS`)
- **Inspection**: The middleware collects raw binary chunks in an array (`chunks.push(chunk)`) as they arrive on the incoming `req` stream. The full payload is concatenated into `fullBuffer = Buffer.concat(chunks)` before `parseMultipart(fullBuffer, boundary)` is invoked.
- **Test Evidence**: In `document-security-audit.test.js` (Test 1), a valid multipart payload containing a PDF and metadata fields was streamed in tiny **5-byte chunks**. This forced the boundary string (`----AuditBoundaryChunkTest123`) to be sliced across multiple `data` events.
- **Result**: The parser successfully parsed the boundary, extracted the PDF buffer intact (with correct SHA-256 and magic bytes), and created the document with HTTP 201.

### 2.2 Multiple Form Fields Handling (`PASS`)
- **Inspection**: Lines 49–82 iterate over every part between boundaries. If `filename` is absent, the part is treated as a form field:
  ```javascript
  fields[fieldName] = contentBuffer.toString('utf-8').trim();
  ```
  At line 123, `req.body = { ...req.body, ...fields };` merges all fields.
- **Verification**: Form fields such as `documentCategory`, `caseId`, and description are correctly parsed and accessible in `req.body`.

### 2.3 Malformed and Missing Boundaries (`PASS`)
- **Missing Boundary in Header**: If `Content-Type: multipart/form-data` lacks the `boundary=` parameter, regex match fails at line 95. The middleware immediately returns HTTP 400 with `{ code: 'INVALID_MULTIPART' }`. (Verified in Test 2a).
- **Missing Boundaries in Body**: If the boundary parameter is declared in headers but absent in the request body, `bodyBuffer.indexOf(boundaryBuffer, 0)` returns `-1`. The part loop does not execute; `req.file` remains `null`. The controller rejects with HTTP 400 `{ code: 'EMPTY_FILE' }`. (Verified in Test 2b).
- **Malformed Header Delimiter**: If a multipart part is missing the standard `\r\n\r\n` separator between headers and content, `headerEndIdx` evaluates to `-1` and the part is skipped. The upload fails safely with HTTP 400. (Verified in Test 2c).

### 2.4 Truncated Uploads & Connection Drops (`PASS`)
- **Inspection**: The middleware registers `req.on('error')` returning HTTP 500 `{ code: 'UPLOAD_STREAM_ERROR' }`. If the client drops the TCP connection prematurely, Node HTTP emits `close` on the request, and the partial in-memory chunks are freed by the garbage collector without leaving dangling filesystem artifacts.

### 2.5 Oversized Streaming Requests (`FAIL / WARNING`)
- **Inspection**: Lines 108–115 enforce:
  ```javascript
  req.on('data', (chunk) => {
    totalSize += chunk.length;
    if (totalSize > MAX_FILE_SIZE + 1024 * 1024) {
      req.destroy();
      return res.status(400).json({
        success: false,
        error: { code: 'FILE_TOO_LARGE', message: 'Uploaded multipart file exceeds maximum 25MB limit' },
      });
    }
    chunks.push(chunk);
  });
  ```
- **Observed Flaw**: Calling `req.destroy()` immediately destroys the underlying network socket. In Node.js, destroying the incoming request socket closes the TCP pipe before `res.status(400).json(...)` can be flushed to the client.
- **Empirical Evidence**: In Test 7, streaming 27MB to `/api/v1/documents/upload` resulted in `error: ECONNRESET` on the client rather than an HTTP 400 Bad Request JSON response. While this successfully protects the server from storing the oversized file, the client receives an abrupt connection drop instead of a structured REST error.

### 2.6 Memory Usage and Backpressure (`FAIL / ARCHITECTURAL RISK`)
- **Vulnerability**: The zero-dependency parser stores the entire upload payload in RAM (`chunks = []` -> `Buffer.concat(chunks)`).
- **Risk Assessment**: For a 25MB upload, approximately 50MB of heap is allocated during concatenation and slicing. Under concurrent uploads (e.g., 20 simultaneous users uploading 25MB files), V8 heap consumption would exceed 1 GB, triggering aggressive garbage collection pauses or potential `ERR_WORKER_OUT_OF_MEMORY`.
- **Mitigation Recommendation**: In production environments where npm package installations are unrestricted, replace the custom in-memory buffering with a streaming disk-spooling parser (such as `busboy` streaming chunks directly to temporary files in `storage/tmp/` with backpressure control).

### 2.7 Duplicate or Unexpected File Fields (`WARNING`)
- **Observation**: If a multipart payload contains multiple file parts, line 71 assigns `file = { ... }` sequentially, silently dropping all preceding files and retaining only the last file part.
- **Field Name Validation**: The parser does not enforce `fieldName === 'file'`. A client sending `name="exploit"` or `name="avatar"` will still have its file processed as the legal document.
- **Recommendation**: Validate that `fieldName === 'file'`, and reject requests containing multiple file parts with HTTP 400 `{ code: 'SINGLE_FILE_ONLY' }`.

---

## 3. Audit 2 — Duplicate File Prevention & Index Concurrency

**Target Files:** `apps/server/src/models/Document.js`, `apps/server/src/controllers/document.controller.js`

### 3.1 MongoDB Index Inspection (`FAIL`)
In `apps/server/src/models/Document.js`:
```javascript
// Line 132:
documentSchema.index({ ownerId: 1, sha256Hash: 1 });
```
- **CRITICAL FINDING**: The index definition **lacks `{ unique: true }`**.
- **Inspection of Live MongoDB Collection**:
  During test execution (Test 3), MongoDB collection indexes were inspected via `Document.collection.indexes()`. The live index metadata confirmed:
  ```json
  {
    "v": 2,
    "key": { "ownerId": 1, "sha256Hash": 1 },
    "name": "ownerId_1_sha256Hash_1",
    "background": true
  }
  ```
  The index is a standard secondary index, **not a unique index**.

### 3.2 Race Condition & Concurrency Vulnerability (`FAIL`)
- **Controller Implementation** (`document.controller.js`, lines 122–138):
  ```javascript
  const existingDoc = await Document.findOne({
    ownerId: userId,
    sha256Hash: validation.sha256Hash,
  });
  if (existingDoc) {
    return res.status(409).json({ ... });
  }
  ```
- **Concurrency Defect**: This duplicate check is implemented purely at the application level via a read query prior to write. Under concurrent traffic:
  1. Request A and Request B send the identical file simultaneously for User 1.
  2. Both execute `Document.findOne({ ownerId, sha256Hash })` concurrently; both find `null`.
  3. Both generate unique `documentId` and `storageKey` values.
  4. Both call `Document.create()`.
  5. Because the MongoDB index is not unique, **both inserts succeed**.
- **Empirical Test Evidence**: In `document-security-audit.test.js` (Test 3), two simultaneous uploads with the identical synthetic PDF were dispatched via `Promise.all`:
  - Request 1 Status: `201 Created`
  - Request 2 Status: `201 Created`
  - Documents in DB with identical hash: `2`
- **Correction Required**:
  1. Add `{ unique: true }` to `documentSchema.index({ ownerId: 1, sha256Hash: 1 }, { unique: true })`.
  2. Catch MongoDB duplicate key error code `11000` in `uploadDocument` and return HTTP 409 `{ code: 'DUPLICATE_DOCUMENT' }`.

### 3.3 Migration Safety & Existing Records
- If duplicate records already exist in production, applying `{ unique: true }` will cause MongoDB index creation to fail.
- Before applying the unique index in production, a non-destructive deduplication script must identify and flag or consolidate any existing duplicates.

---

## 4. Audit 3 — Temporary Download URLs & Pre-Signed Token Security

**Target Route:** `GET /api/v1/documents/:docId/download-url`  
**Target Services:** `apps/server/src/controllers/document.controller.js`, `apps/server/src/services/storage.service.js`

### 4.1 URL Generation & Local Simulated Endpoint (`NOT_APPLICABLE / INFO`)
- **Inspection**:
  In `storage.service.js`:
  ```javascript
  export const generateDownloadUrl = ({ storageKey, fileName }) => {
    const expiresAt = new Date(Date.now() + PRESIGNED_EXPIRY_SECONDS * 1000);
    const downloadToken = crypto.randomBytes(24).toString('hex');
    const downloadUrl = `https://storage.nyaya-ai.internal/${STORAGE_BUCKET}/${storageKey}?download=true&token=${downloadToken}&expires=${Math.floor(expiresAt.getTime() / 1000)}`;
    return { downloadUrl, expiresAt };
  };
  ```
- **Finding**:
  In the current local development environment, the generated URL points to `https://storage.nyaya-ai.internal/...`. This is a **simulated/placeholder URL** adhering to the API contract, as private object storage (S3/MinIO) is mocked locally using filesystem storage (`PRIVATE_STORAGE_DIR`).
- **Token Verification**:
  Because `storage.nyaya-ai.internal` is a simulated domain, the generated random token is not stored or validated by a local server. In production S3/MinIO, pre-signed URLs use AWS SigV4 cryptographic signatures evaluated by the cloud storage service.

### 4.2 Direct Authenticated Download Route (`PASS`)
- For local filesystem storage, actual binary downloads are served by:
  `GET /api/v1/documents/:docId/download`
- **Security Verification**:
  - Requires valid JWT authentication (`authMiddleware`).
  - Calls `verifyDocAccess(req, doc)` to verify document ownership or case membership.
  - Resolves file path using `resolveStoragePath` (which prevents path traversal outside `storage/private`).
  - Serves binary with `Content-Type`, `Content-Disposition: attachment`, and audit logging (`DOCUMENT_DOWNLOAD`).

### 4.3 Cross-User Replay & Anti-IDOR (`PASS`)
- **Test Evidence**:
  In `document-security-audit.test.js` (Test 5), Lawyer User attempted to access Citizen User's private document:
  - `GET /api/v1/documents/:citizenDocId/download` -> Returned `403 Forbidden` (`FORBIDDEN`).
  - `GET /api/v1/documents/:citizenDocId/download-url` -> Returned `403 Forbidden` (`FORBIDDEN`).
- No unauthorized user can view metadata, request download URLs, or download binary files belonging to another user.

---

## 5. Audit 4 — File Format & MIME Type Consistency

**Target Files:** `apps/server/src/models/Document.js`, `apps/server/src/utils/fileValidation.js`

### 5.1 Format Consistency (`PASS`)
- The allowed formats are consistently defined across all layers:
  - `.pdf` -> `application/pdf`
  - `.docx` -> `application/vnd.openxmlformats-officedocument.wordprocessingml.document`
  - `.doc` -> `application/msword`
  - `.txt` -> `text/plain`
- Magic bytes verification in `fileValidation.js`:
  - PDF: `%PDF-` (`0x25 0x50 0x44 0x46 0x2D`)
  - DOCX: Zip header `PK\x03\x04` + `[Content_Types].xml` or `word/`
  - DOC: OLE2 header `0xD0 0xCF 0x11 0xE0 0xA1 0xB1 0x1A 0xE1`
  - TXT: UTF-8/ASCII verification with null-byte (`0x00`) rejection.
  - Executable rejection: MZ, ELF, Java Class, Mach-O, Shebang.

### 5.2 Legacy `.doc` Extraction Risk for Step 4 (`WARNING`)
- While `.doc` (OLE2 binary) is safely uploaded and stored, **Step 4 (Document Extraction)** will parse Word documents in Python using OpenXML parsers (`python-docx`).
- `python-docx` **only supports `.docx`** and cannot read binary `.doc` files.
- Furthermore, legacy binary `.doc` files pose historical security risks (macros, shellcode, parsing buffer overflows).
- **Recommendation for Step 4**: Either add an automated conversion pipeline (via headless LibreOffice) or document that while `.doc` files can be stored for archival purposes, AI text extraction and semantic chunking require `.docx` or `.pdf`.

---

## 6. Audit 5 — Deletion & Evidence Integrity

**Target Controller:** `apps/server/src/controllers/document.controller.js` (`deleteDocument`)

### 6.1 Authorization & Ownership Verification (`PASS`)
- Deletion requires that the requester is either:
  1. The direct owner of the document (`doc.ownerId.equals(userId)`), OR
  2. The owner of the associated case matter, OR
  3. A case member with explicit `manage_documents` permission.
- Unauthorized deletion attempts receive `403 Forbidden`.

### 6.2 Evidence Exhibit Integrity & Unlinking (`PASS`)
- **Inspection** (Line 695):
  ```javascript
  await EvidenceItem.updateMany({ documentId: doc._id }, { documentId: null });
  ```
- **Finding**: When a document is deleted, linked `EvidenceItem` records in MongoDB are **NOT deleted**. Instead, their `documentId` reference is safely unlinked to `null`.
- **Test Evidence**: In Test 8, an evidence exhibit (`Signed Master Services Agreement`) under Section 63 BSA compliance was linked to a case document. Upon document deletion:
  - Document was removed from MongoDB and private disk storage.
  - The `EvidenceItem` record remained intact in the case docket with `documentId: null`.
  - The parent `Case` matter remained intact and active.

### 6.3 Storage Deletion Failure Handling (`PASS`)
- **Inspection** (Lines 699–704):
  ```javascript
  if (doc.storageKey) {
    try {
      await storageService.deleteFile({ storageKey: doc.storageKey });
    } catch (storageErr) {
      console.warn('[Storage Delete Warning]:', storageErr.message);
    }
  }
  await Document.deleteOne({ _id: doc._id });
  ```
- If the storage file is already missing or deletion throws an error, the error is caught as a warning, and the MongoDB metadata record is still deleted. This prevents "zombie" database records that can never be deleted if physical storage becomes desynchronized.
- **Risk**: In rare cases of storage backend timeouts, the physical file might remain orphaned in object storage. A periodic storage reconciliation cron job is recommended for production.

---

## 7. Audit 6 — Empirical Test Evidence Summary

All 10 targeted security tests in `apps/server/tests/document-security-audit.test.js` were executed against the live test server and MongoDB database.

### 7.1 Test Execution Log

```
▶ Phase 8 Step 3: Focused Security Audit Test Suite
  ✔ 1. should parse multipart upload when boundary is split across 5-byte chunks (34.9655ms)
  ✔ 2a. should reject multipart request missing boundary in Content-Type header with 400 (8.1281ms)
  ✔ 2b. should reject multipart request with boundary parameter but missing body boundaries (7.4272ms)
  ✔ 2c. should reject multipart part with malformed header delimiter (missing \r\n\r\n) (13.4296ms)
  [AUDIT 2 EVIDENCE] ownerId+sha256Hash index in DB: {
    v: 2,
    key: { ownerId: 1, sha256Hash: 1 },
    name: 'ownerId_1_sha256Hash_1',
    background: true
  }
  [AUDIT 2 EVIDENCE] Concurrent upload statuses: 201 201
  [AUDIT 2 EVIDENCE] Documents in DB with identical hash: 2
  ✔ 3. audit concurrent identical uploads to check index uniqueness & race condition (38.5895ms)
  [AUDIT 3 EVIDENCE] Generated Download URL: https://storage.nyaya-ai.internal/nyaya-ai-private-storage/...
  [AUDIT 3 EVIDENCE] Is Simulated Domain: true
  ✔ 4. should inspect temporary download URL generation, token, and simulated domain (26.3659ms)
  ✔ 5. should reject unauthorized cross-user download attempt with 403 Forbidden (34.4916ms)
  ✔ 6. should reject download of deleted document with 404 DOCUMENT_NOT_FOUND (61.4588ms)
  [AUDIT 1 EVIDENCE] Oversized upload result - statusCode: null error: ECONNRESET
  ✔ 7. should terminate connection when stream exceeds 25MB + 1MB boundary limit (111.7707ms)
  ✔ 8. should safely delete case-linked document, unlink evidence items, and preserve case matter (65.2048ms)
✔ Phase 8 Step 3: Focused Security Audit Test Suite (2964.9102ms)
ℹ tests 10
ℹ suites 1
ℹ pass 10
ℹ fail 0
ℹ duration_ms 4738.9353
```

---

## 8. Prioritized Corrections & Recommendations

Before proceeding to **Phase 8 Step 4 (Document Extraction & Analysis Pipeline)**, the following corrections are submitted for user review and approval:

### Correction 1 (High Priority): Enforce Unique Index on `{ ownerId: 1, sha256Hash: 1 }`
- **Issue**: Non-unique index allows concurrent duplicate uploads to create redundant documents.
- **Fix**:
  1. Update `apps/server/src/models/Document.js` line 132:
     ```javascript
     documentSchema.index({ ownerId: 1, sha256Hash: 1 }, { unique: true });
     ```
  2. In `uploadDocument`, wrap DB creation in a `try...catch` handling MongoDB error code `11000`:
     ```javascript
     if (dbErr.code === 11000 && dbErr.keyPattern?.sha256Hash) {
       return res.status(409).json({
         success: false,
         error: { code: 'DUPLICATE_DOCUMENT', message: 'A document with identical content already exists in your workspace.' },
       });
     }
     ```

### Correction 2 (Medium Priority): Clean Response for Oversized Uploads
- **Issue**: Calling `req.destroy()` terminates the socket before HTTP 400 can be transmitted, causing `ECONNRESET`.
- **Fix**: Pause the stream (`req.pause()`), send the HTTP 400 JSON response, and destroy the socket after a small delay (`setTimeout(() => req.destroy(), 100)`) or on `res.on('finish')`.

### Correction 3 (Low Priority): Enforce `fieldName === 'file'` in Multipart Parser
- **Issue**: Accepts any file field name.
- **Fix**: In `upload.middleware.js`, require `fieldName === 'file'` and reject extra file parts if more than one is detected.

### Correction 4 (Documentation & Step 4 Scope): Policy on Legacy `.doc` Files
- **Clarification**: Explicitly note in Step 4 planning that extraction is supported for `.pdf`, `.docx`, and `.txt`. Legacy `.doc` files will either return an informational note requesting `.docx` format or require an external converter.

---

## 9. Conclusion

Phase 8 Step 3 established the foundational upload and private storage layer. The focused security audit identified three addressable security gaps (index uniqueness, stream abortion handling, and multipart field constraints) and documented the architectural trade-off of in-memory buffering.

---

## 10. Phase 8 Step 3.1: Implemented Corrections & Empirical Verification

Under explicit user authorization, all four approved corrections were implemented and verified with 15 automated security tests in `apps/server/tests/document-security-audit.test.js`.

### 10.1 Status of Corrected vs Remaining Findings

| Audit Item | Pre-Correction Status | Post-Correction Status | Verification Evidence |
|---|---|---|---|
| **Audit 2.1: Compound Index Uniqueness** | `FAIL` (non-unique) | `RESOLVED (PASS)` | Verified in MongoDB driver: `ownerId_1_sha256Hash_1` has `unique: true`. Zero duplicate records existed prior to sync. |
| **Audit 2.2: Duplicate Race Condition** | `FAIL` (both 201) | `RESOLVED (PASS)` | Concurrent identical uploads: exactly 1 returns `201 Created`, 1 returns `409 DUPLICATE_DOCUMENT`. Storage file rolled back; 0 orphan files. |
| **Audit 1.5: Oversized Streaming Requests** | `FAIL` (`ECONNRESET`) | `RESOLVED (PASS)` | Returns structured HTTP `413 FILE_TOO_LARGE`. Stream paused, memory freed (`chunks.length = 0`), remaining bytes discarded via `req.resume()`. |
| **Audit 1.7: Unexpected / Multiple Files** | `WARNING` | `RESOLVED (PASS)` | Middleware enforces exactly one file named `'file'`. Rejects `INVALID_FILE_FIELD`, `MULTIPLE_FILES_REJECTED`, and `MISSING_FILE` with HTTP 400. |
| **Audit 4.2: Legacy .doc Clarification** | `WARNING` | `RESOLVED (PASS)` | Added `UNSUPPORTED_EXTRACTION_FORMAT` to `ocrStatus` enum in `Document.js`. Documented policy that Step 4 extraction will reject `.doc` without attempting OpenXML parsing. |
| **Audit 1.6: In-Memory Buffering Limitation** | `ARCHITECTURAL RISK` | `REMAINING (DOCUMENTED)` | The custom zero-dependency parser continues to buffer up to 25MB in V8 heap memory before slicing. See Section 10.2 for disk-spooling redesign plan. |

### 10.2 Architectural Evaluation of In-Memory Buffering & Proposed Streaming Plan
- **Current Behavior**: Up to 26MB of buffer is held in Node.js V8 memory during upload. Once parsing finishes, `chunks.length = 0` is called immediately to free memory. If an upload is rejected early (e.g. limit exceeded or client disconnect), `chunks.length = 0` cleans up memory immediately.
- **Why In-Memory Remains in Step 3.1**: The downstream pipeline (`validateFile`, `storageService.saveFile`, magic bytes verification, SHA-256 calculation) operates synchronously on an in-memory `Buffer`. Rewriting this to stream to temporary disk storage (`storage/tmp/`) without external npm packages (due to sandbox restrictions) requires a custom streaming byte-matching state machine and changes `req.file` from `{ buffer }` to `{ path }`.
- **Proposed Future Production Plan**:
  When external dependencies can be installed or in a dedicated container:
  1. Integrate `busboy` streaming directly to `storage/tmp/${tempUploadId}` via `fs.createWriteStream`.
  2. Compute SHA-256 and inspect magic bytes incrementally via stream piping.
  3. Rename/move the temp file to canonical private storage key path upon successful validation, eliminating memory allocations.

### 10.3 Summary of Test Suite Execution
- `apps/server/tests/document-security-audit.test.js`: **15 passed, 0 failed**
- `apps/server/tests/document-upload.test.js`: **22 passed, 0 failed**
- Total Server Regression Suite: **142 passed, 0 failed**
- Python AI microservice: **61 passed, 1 skipped (sandbox network policy)**

