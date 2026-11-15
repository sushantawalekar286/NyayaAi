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
| **Path Traversal Defense** | `apps/server/src/services/storage.service.js` | Guards `resolveStoragePath` against `..` escapes | **PASS** |
| **Anti-IDOR Access Control** | `apps/server/src/controllers/document.controller.js` | Rejects cross-user metadata and binary downloads with 403 | **PASS** |
| **Storage Rollback on DB Error** | `apps/server/src/controllers/document.controller.js` | Deletes stored file if MongoDB persistence fails | **PASS** |
| **Storage Cleanup on Deletion** | `apps/server/src/controllers/document.controller.js` | Deletes binary from storage when document is deleted | **PASS** |
