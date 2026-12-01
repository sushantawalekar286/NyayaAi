import { describe, it, before, after } from 'node:test';
import assert from 'node:assert/strict';
import mongoose from 'mongoose';
import http from 'node:http';
import path from 'node:path';
import fs from 'node:fs';
import app from '../src/app.js';
import User from '../src/models/User.js';
import Case from '../src/models/Case.js';
import CaseMember from '../src/models/CaseMember.js';
import Document from '../src/models/Document.js';
import EvidenceItem from '../src/models/EvidenceItem.js';
import TimelineEvent from '../src/models/TimelineEvent.js';
import storageService from '../src/services/storage.service.js';

const TEST_PORT = 5065;
const BASE_URL = `http://localhost:${TEST_PORT}/api/v1`;
const TEST_DB_URI = 'mongodb://localhost:27017/nyaya_ai_doc_security_audit_test';
const TEST_STORAGE_DIR = path.resolve('storage/test_audit_uploads');

let server;
let citizenUser;
let citizenToken;
let lawyerUser;
let lawyerToken;
let testCase;

const createValidPdfBuffer = (label = 'Standard Test PDF') => {
  return Buffer.from(
    `%PDF-1.4\n1 0 obj\n<< /Type /Catalog /Pages 2 0 R >>\nendobj\n2 0 obj\n<< /Type /Pages /Kids [3 0 R] /Count 1 >>\nendobj\n3 0 obj\n<< /Type /Page /Parent 2 0 R >>\nendobj\n% ${label}\nxref\n0 4\ntrailer\n<< /Root 1 0 R >>\n%%EOF`
  );
};

const createValidOle2DocBuffer = () => {
  // Legacy Word OLE2 compound document magic bytes: 0xD0, 0xCF, 0x11, 0xE0, 0xA1, 0xB1, 0x1A, 0xE1
  const header = Buffer.from([0xd0, 0xcf, 0x11, 0xe0, 0xa1, 0xb1, 0x1a, 0xe1]);
  const body = Buffer.from('Legacy Word Document Binary Payload Sample Content');
  return Buffer.concat([header, body]);
};

describe('Phase 8 Step 3.1: Security Corrections & Verification Suite', () => {
  before(async () => {
    process.env.NODE_ENV = 'test';
    process.env.JWT_SECRET = 'audit-test-secret-jwt-key-min-32-chars-long';
    process.env.COOKIE_SECRET = 'audit-test-cookie-secret-min-32-chars-long';
    process.env.PRIVATE_STORAGE_DIR = TEST_STORAGE_DIR;

    if (mongoose.connection.readyState === 0) {
      await mongoose.connect(TEST_DB_URI, { serverSelectionTimeoutMS: 5000 });
    }

    await User.deleteMany({});
    await Case.deleteMany({});
    await CaseMember.deleteMany({});
    await Document.deleteMany({});
    await EvidenceItem.deleteMany({});
    await TimelineEvent.deleteMany({});

    // Sync indexes to ensure unique index { ownerId: 1, sha256Hash: 1 } is applied
    await Document.syncIndexes();

    await fs.promises.rm(TEST_STORAGE_DIR, { recursive: true, force: true }).catch(() => {});
    await fs.promises.mkdir(TEST_STORAGE_DIR, { recursive: true });

    await new Promise((resolve) => {
      server = http.createServer(app).listen(TEST_PORT, resolve);
    });

    const passCitizen = await User.hashPassword('CitizenPass@123');
    citizenUser = await User.create({
      fullName: 'Aarav Patel',
      email: 'audit.citizen@example.com',
      passwordHash: passCitizen,
      role: 'Citizen',
    });

    const passLawyer = await User.hashPassword('LawyerPass@123');
    lawyerUser = await User.create({
      fullName: 'Adv. Meenakshi Sundaram',
      email: 'audit.lawyer@example.com',
      passwordHash: passLawyer,
      role: 'Lawyer',
    });

    const res1 = await fetch(`${BASE_URL}/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: 'audit.citizen@example.com', password: 'CitizenPass@123' }),
    });
    const data1 = await res1.json();
    citizenToken = data1.data.accessToken;

    const res2 = await fetch(`${BASE_URL}/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: 'audit.lawyer@example.com', password: 'LawyerPass@123' }),
    });
    const data2 = await res2.json();
    lawyerToken = data2.data.accessToken;

    testCase = await Case.create({
      title: 'Audit Trial Matter',
      caseRefNumber: 'AUD-2026-99',
      court: 'High Court of Delhi',
      clientName: 'Audit Corp',
      opposingParty: 'Respondent Ltd',
      ownerId: lawyerUser._id,
      status: 'Active',
      caseType: 'Civil',
    });
  });

  after(async () => {
    if (server) {
      await new Promise((resolve) => server.close(resolve));
    }
    await User.deleteMany({});
    await Case.deleteMany({});
    await CaseMember.deleteMany({});
    await Document.deleteMany({});
    await EvidenceItem.deleteMany({});
    await TimelineEvent.deleteMany({});
    await mongoose.disconnect();
    await fs.promises.rm(TEST_STORAGE_DIR, { recursive: true, force: true }).catch(() => {});
  });

  // =========================================================================
  // Scope A: Database-Level Duplicate Prevention & Race Condition Safety
  // =========================================================================
  describe('Scope A — Database-Level Duplicate Prevention', () => {
    it('should verify { ownerId: 1, sha256Hash: 1 } is defined as a UNIQUE index in MongoDB', async () => {
      const indexes = await Document.collection.indexes();
      const ownerHashIndex = indexes.find(
        (idx) => idx.key && idx.key.ownerId === 1 && idx.key.sha256Hash === 1
      );

      assert.ok(ownerHashIndex, 'Index on ownerId and sha256Hash must exist');
      assert.equal(ownerHashIndex.unique, true, 'Compound index { ownerId: 1, sha256Hash: 1 } must have unique: true');
    });

    it('should reject sequential duplicate upload with 409 DUPLICATE_DOCUMENT', async () => {
      const pdfBuffer = createValidPdfBuffer('Sequential Duplicate Test PDF');
      const payload = JSON.stringify({
        fileName: 'Sequential_Test.pdf',
        mimeType: 'application/pdf',
        fileData: pdfBuffer.toString('base64'),
      });

      // 1. Initial upload succeeds
      const res1 = await fetch(`${BASE_URL}/documents/upload`, {
        method: 'POST',
        headers: { Authorization: `Bearer ${citizenToken}`, 'Content-Type': 'application/json' },
        body: payload,
      });
      assert.equal(res1.status, 201);
      const json1 = await res1.json();
      assert.equal(json1.success, true);

      // 2. Sequential duplicate upload is rejected with 409
      const res2 = await fetch(`${BASE_URL}/documents/upload`, {
        method: 'POST',
        headers: { Authorization: `Bearer ${citizenToken}`, 'Content-Type': 'application/json' },
        body: payload,
      });
      assert.equal(res2.status, 409);
      const json2 = await res2.json();
      assert.equal(json2.success, false);
      assert.equal(json2.error.code, 'DUPLICATE_DOCUMENT');
      assert.equal(json2.data.existingDocumentId, json1.data.document._id);
    });

    it('should handle concurrent identical uploads safely: 1 accepted, 1 rejected with 409, no orphaned file', async () => {
      const pdfBuffer = createValidPdfBuffer('Concurrent Race Condition Secure Test PDF');
      const payload = JSON.stringify({
        fileName: 'Concurrent_Filing.pdf',
        mimeType: 'application/pdf',
        fileData: pdfBuffer.toString('base64'),
      });

      // Execute two uploads concurrently
      const [resA, resB] = await Promise.all([
        fetch(`${BASE_URL}/documents/upload`, {
          method: 'POST',
          headers: { Authorization: `Bearer ${citizenToken}`, 'Content-Type': 'application/json' },
          body: payload,
        }),
        fetch(`${BASE_URL}/documents/upload`, {
          method: 'POST',
          headers: { Authorization: `Bearer ${citizenToken}`, 'Content-Type': 'application/json' },
          body: payload,
        }),
      ]);

      const statuses = [resA.status, resB.status].sort();
      // Exactly one must be 201 Created and one must be 409 Conflict
      assert.deepEqual(statuses, [201, 409], 'Concurrent identical uploads must result in exactly one 201 and one 409');

      // Verify that MongoDB has exactly ONE record for this hash
      const crypto = await import('crypto');
      const hash = crypto.createHash('sha256').update(pdfBuffer).digest('hex');
      const docsInDb = await Document.find({ ownerId: citizenUser._id, sha256Hash: hash });
      assert.equal(docsInDb.length, 1, 'Only exactly 1 document record must exist in MongoDB');

      // Verify storage file exists for the accepted record
      const acceptedDoc = docsInDb[0];
      const fileExists = await storageService.fileExists({ storageKey: acceptedDoc.storageKey });
      assert.equal(fileExists, true, 'Storage file for accepted upload must exist');

      // Verify no orphaned storage files exist in user directory for this document
      const baseDir = storageService.getBaseStorageDir();
      const userDir = path.resolve(baseDir, `user-documents/${citizenUser._id}/standalone`);
      if (fs.existsSync(userDir)) {
        const subdirs = await fs.promises.readdir(userDir);
        // Each document has its own subfolder named after documentId
        // Confirm only subfolders matching actual DB documents exist
        const allUserDocs = await Document.find({ ownerId: citizenUser._id }).distinct('_id');
        const allDocIdStrs = allUserDocs.map((id) => id.toString());
        for (const dir of subdirs) {
          assert.ok(allDocIdStrs.includes(dir), `Folder ${dir} must belong to a valid DB document record`);
        }
      }
    });
  });

  // =========================================================================
  // Scope B: Safe Oversized Stream Handling & HTTP 413
  // =========================================================================
  describe('Scope B — Safe Oversized Stream Handling', () => {
    it('should return HTTP 413 FILE_TOO_LARGE and not abruptly close connection', async () => {
      const boundary = '----OversizedStreamSafeBoundary';
      const chunkSize = 64 * 1024; // 64 KB chunks
      const totalTarget = 27 * 1024 * 1024; // 27 MB (> 26 MB limit)
      const totalChunks = Math.ceil(totalTarget / chunkSize);

      const res = await new Promise((resolve, reject) => {
        const req = http.request(
          {
            hostname: 'localhost',
            port: TEST_PORT,
            path: '/api/v1/documents/upload',
            method: 'POST',
            headers: {
              Authorization: `Bearer ${citizenToken}`,
              'Content-Type': `multipart/form-data; boundary=${boundary}`,
            },
          },
          (response) => {
            let body = '';
            response.on('data', (d) => (body += d));
            response.on('end', () => {
              try {
                resolve({ statusCode: response.statusCode, body: JSON.parse(body) });
              } catch {
                resolve({ statusCode: response.statusCode, rawBody: body });
              }
            });
          }
        );

        req.on('error', (err) => {
          // If socket error occurs, pass through to inspect
          resolve({ error: err });
        });

        const dummyHeader = Buffer.from(
          `--${boundary}\r\nContent-Disposition: form-data; name="file"; filename="huge.pdf"\r\nContent-Type: application/pdf\r\n\r\n%PDF-1.4\n`
        );
        req.write(dummyHeader);

        const dummyChunk = Buffer.alloc(chunkSize, 'A');
        for (let i = 0; i < totalChunks; i++) {
          req.write(dummyChunk);
        }

        req.end();
      });

      assert.equal(res.statusCode, 413, 'Server must return HTTP 413 Payload Too Large');
      assert.equal(res.body.success, false);
      assert.equal(res.body.error.code, 'FILE_TOO_LARGE');
    });

    it('should return HTTP 413 when Base64 JSON payload exceeds 25MB', async () => {
      // 26MB dummy buffer
      const hugeBuffer = Buffer.alloc(26 * 1024 * 1024, 0x41);
      const res = await fetch(`${BASE_URL}/documents/upload`, {
        method: 'POST',
        headers: { Authorization: `Bearer ${citizenToken}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({
          fileName: 'oversized_base64.pdf',
          fileData: hugeBuffer.toString('base64'),
        }),
      });

      // Handled either by express.json limit (413) or middleware size check (413)
      assert.equal(res.status, 413);
    });
  });

  // =========================================================================
  // Scope C: Multipart File-Field Restrictions
  // =========================================================================
  describe('Scope C — Multipart File-Field Restrictions', () => {
    it('should accept valid multipart upload with single file named "file" and preserve form fields', async () => {
      const boundary = '----ValidSingleFileBoundary';
      const pdfContent = createValidPdfBuffer('Valid Single File');
      const body = Buffer.concat([
        Buffer.from(`--${boundary}\r\nContent-Disposition: form-data; name="documentCategory"\r\n\r\nCOURT_ORDER\r\n`),
        Buffer.from(`--${boundary}\r\nContent-Disposition: form-data; name="caseId"\r\n\r\n${testCase._id.toString()}\r\n`),
        Buffer.from(`--${boundary}\r\nContent-Disposition: form-data; name="file"; filename="order.pdf"\r\nContent-Type: application/pdf\r\n\r\n`),
        pdfContent,
        Buffer.from(`\r\n--${boundary}--\r\n`),
      ]);

      const res = await fetch(`${BASE_URL}/documents/upload`, {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${lawyerToken}`,
          'Content-Type': `multipart/form-data; boundary=${boundary}`,
        },
        body,
      });

      assert.equal(res.status, 201);
      const json = await res.json();
      assert.equal(json.data.document.fileName, 'order.pdf');
      assert.equal(json.data.document.documentCategory, 'COURT_ORDER');
      assert.equal(json.data.document.caseId, testCase._id.toString());
    });

    it('should reject unexpected file field name (e.g. name="avatar") with 400 INVALID_FILE_FIELD', async () => {
      const boundary = '----InvalidFieldBoundary';
      const pdfContent = createValidPdfBuffer('Unexpected Field Name');
      const body = Buffer.concat([
        Buffer.from(`--${boundary}\r\nContent-Disposition: form-data; name="avatar"; filename="photo.pdf"\r\nContent-Type: application/pdf\r\n\r\n`),
        pdfContent,
        Buffer.from(`\r\n--${boundary}--\r\n`),
      ]);

      const res = await fetch(`${BASE_URL}/documents/upload`, {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${citizenToken}`,
          'Content-Type': `multipart/form-data; boundary=${boundary}`,
        },
        body,
      });

      assert.equal(res.status, 400);
      const json = await res.json();
      assert.equal(json.error.code, 'INVALID_FILE_FIELD');
      assert.ok(json.error.message.includes("File part must be named 'file'"));
    });

    it('should reject multiple file parts with 400 MULTIPLE_FILES_REJECTED', async () => {
      const boundary = '----MultiFileBoundary';
      const pdf1 = createValidPdfBuffer('Doc 1');
      const pdf2 = createValidPdfBuffer('Doc 2');
      const body = Buffer.concat([
        Buffer.from(`--${boundary}\r\nContent-Disposition: form-data; name="file"; filename="doc1.pdf"\r\nContent-Type: application/pdf\r\n\r\n`),
        pdf1,
        Buffer.from(`\r\n--${boundary}\r\nContent-Disposition: form-data; name="file"; filename="doc2.pdf"\r\nContent-Type: application/pdf\r\n\r\n`),
        pdf2,
        Buffer.from(`\r\n--${boundary}--\r\n`),
      ]);

      const res = await fetch(`${BASE_URL}/documents/upload`, {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${citizenToken}`,
          'Content-Type': `multipart/form-data; boundary=${boundary}`,
        },
        body,
      });

      assert.equal(res.status, 400);
      const json = await res.json();
      assert.equal(json.error.code, 'MULTIPLE_FILES_REJECTED');
      assert.ok(json.error.message.includes('Exactly one file part named \'file\' is permitted'));
    });

    it('should reject multipart request with missing file part with 400 MISSING_FILE', async () => {
      const boundary = '----NoFileBoundary';
      const body = Buffer.from(
        `--${boundary}\r\nContent-Disposition: form-data; name="documentCategory"\r\n\r\nFIR\r\n--${boundary}--\r\n`
      );

      const res = await fetch(`${BASE_URL}/documents/upload`, {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${citizenToken}`,
          'Content-Type': `multipart/form-data; boundary=${boundary}`,
        },
        body,
      });

      assert.equal(res.status, 400);
      const json = await res.json();
      assert.equal(json.error.code, 'MISSING_FILE');
    });
  });

  // =========================================================================
  // Scope D: Legacy DOC Clarification & Status Verification
  // =========================================================================
  describe('Scope D — Legacy DOC Handling & Status Enum', () => {
    it('should permit upload and private storage of legacy .doc files with application/msword', async () => {
      const docBuffer = createValidOle2DocBuffer();
      const res = await fetch(`${BASE_URL}/documents/upload`, {
        method: 'POST',
        headers: { Authorization: `Bearer ${citizenToken}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({
          fileName: 'Pleading_Draft_2003.doc',
          mimeType: 'application/msword',
          documentCategory: 'OTHER',
          fileData: docBuffer.toString('base64'),
        }),
      });

      assert.equal(res.status, 201);
      const json = await res.json();
      assert.equal(json.data.document.fileName, 'Pleading_Draft_2003.doc');
      assert.equal(json.data.document.mimeType, 'application/msword');
      assert.equal(json.data.document.status, 'uploaded');
    });

    it('should verify Document model supports UNSUPPORTED_EXTRACTION_FORMAT in ocrStatus enum', () => {
      const ocrEnum = Document.schema.path('ocrStatus').enumValues;
      assert.ok(
        ocrEnum.includes('UNSUPPORTED_EXTRACTION_FORMAT'),
        'ocrStatus enum must include UNSUPPORTED_EXTRACTION_FORMAT for Step 4'
      );
    });
  });

  // =========================================================================
  // Existing Security Guardrail Checks (Anti-IDOR, Deletion, URL Inspection)
  // =========================================================================
  describe('General Security Guardrails', () => {
    it('should parse multipart upload when boundary is split across 5-byte chunks', async () => {
      const boundary = '----AuditBoundaryChunkTest123';
      const pdfContent = createValidPdfBuffer('Chunk Split PDF');
      
      const multipartBody = Buffer.concat([
        Buffer.from(`--${boundary}\r\nContent-Disposition: form-data; name="documentCategory"\r\n\r\nAFFIDAVIT\r\n`),
        Buffer.from(`--${boundary}\r\nContent-Disposition: form-data; name="file"; filename="split_chunk.pdf"\r\nContent-Type: application/pdf\r\n\r\n`),
        pdfContent,
        Buffer.from(`\r\n--${boundary}--\r\n`),
      ]);

      const res = await new Promise((resolve, reject) => {
        const req = http.request(
          {
            hostname: 'localhost',
            port: TEST_PORT,
            path: '/api/v1/documents/upload',
            method: 'POST',
            headers: {
              Authorization: `Bearer ${citizenToken}`,
              'Content-Type': `multipart/form-data; boundary=${boundary}`,
              'Content-Length': multipartBody.length,
            },
          },
          (response) => {
            let body = '';
            response.on('data', (d) => (body += d));
            response.on('end', () => {
              resolve({ statusCode: response.statusCode, body: JSON.parse(body) });
            });
          }
        );

        req.on('error', reject);

        const chunkSize = 5;
        for (let i = 0; i < multipartBody.length; i += chunkSize) {
          req.write(multipartBody.subarray(i, i + chunkSize));
        }
        req.end();
      });

      assert.equal(res.statusCode, 201);
      assert.equal(res.body.success, true);
      assert.equal(res.body.data.document.fileName, 'split_chunk.pdf');
    });

    it('should reject unauthorized cross-user download attempt with 403 Forbidden', async () => {
      const pdfBuffer = createValidPdfBuffer('Confidential Citizen Document');
      const uploadRes = await fetch(`${BASE_URL}/documents/upload`, {
        method: 'POST',
        headers: { Authorization: `Bearer ${citizenToken}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({
          fileName: 'Confidential_Citizen_File.pdf',
          mimeType: 'application/pdf',
          fileData: pdfBuffer.toString('base64'),
        }),
      });
      const uploadData = await uploadRes.json();
      const docId = uploadData.data.document._id;

      // Lawyer attempts to download citizen's standalone document
      const downloadRes = await fetch(`${BASE_URL}/documents/${docId}/download`, {
        headers: { Authorization: `Bearer ${lawyerToken}` },
      });
      assert.equal(downloadRes.status, 403);
      const json = await downloadRes.json();
      assert.equal(json.error.code, 'FORBIDDEN');
    });

    it('should reject download of deleted document with 404 DOCUMENT_NOT_FOUND', async () => {
      const pdfBuffer = createValidPdfBuffer('Temporary Document For Deletion');
      const uploadRes = await fetch(`${BASE_URL}/documents/upload`, {
        method: 'POST',
        headers: { Authorization: `Bearer ${citizenToken}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({
          fileName: 'To_Be_Deleted.pdf',
          mimeType: 'application/pdf',
          fileData: pdfBuffer.toString('base64'),
        }),
      });
      const uploadData = await uploadRes.json();
      const docId = uploadData.data.document._id;

      // Delete document
      const delRes = await fetch(`${BASE_URL}/documents/${docId}`, {
        method: 'DELETE',
        headers: { Authorization: `Bearer ${citizenToken}` },
      });
      assert.equal(delRes.status, 200);

      // Attempt to download deleted document
      const downloadRes = await fetch(`${BASE_URL}/documents/${docId}/download`, {
        headers: { Authorization: `Bearer ${citizenToken}` },
      });
      assert.equal(downloadRes.status, 404);
      const json = await downloadRes.json();
      assert.equal(json.error.code, 'DOCUMENT_NOT_FOUND');
    });

    it('should deny case-bound uploads to members without manage_documents', async () => {
      const membership = await CaseMember.create({
        caseId: testCase._id,
        userId: citizenUser._id,
        role: 'viewer',
        permissions: ['view_documents'],
        invitedBy: lawyerUser._id,
        status: 'Accepted',
      });

      try {
        const pdfBuffer = createValidPdfBuffer('Read Only Member Upload');
        const response = await fetch(`${BASE_URL}/documents/upload`, {
          method: 'POST',
          headers: { Authorization: `Bearer ${citizenToken}`, 'Content-Type': 'application/json' },
          body: JSON.stringify({
            fileName: 'Read_Only_Member.pdf',
            mimeType: 'application/pdf',
            caseId: testCase._id.toString(),
            fileData: pdfBuffer.toString('base64'),
          }),
        });

        assert.equal(response.status, 403);
        assert.equal((await response.json()).error.code, 'UNAUTHORIZED_CASE_ACCESS');
        assert.equal(
          await Document.findOne({ ownerId: citizenUser._id, fileName: 'Read_Only_Member.pdf' }),
          null,
          'A denied upload must not create document metadata'
        );
      } finally {
        await CaseMember.deleteOne({ _id: membership._id });
      }
    });

    it('should safely delete case-linked document, unlink evidence items, and preserve case matter', async () => {
      const pdfBuffer = createValidPdfBuffer('Contract Exhibit A');
      const uploadRes = await fetch(`${BASE_URL}/documents/upload`, {
        method: 'POST',
        headers: { Authorization: `Bearer ${lawyerToken}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({
          fileName: 'Contract_Exhibit_A.pdf',
          mimeType: 'application/pdf',
          documentCategory: 'CONTRACT',
          caseId: testCase._id.toString(),
          fileData: pdfBuffer.toString('base64'),
        }),
      });
      assert.equal(uploadRes.status, 201);
      const uploadData = await uploadRes.json();
      const docId = uploadData.data.document._id;

      const evidence = await EvidenceItem.create({
        caseId: testCase._id,
        exhibitNumber: 'Ex-P1',
        title: 'Signed Master Services Agreement',
        evidenceType: 'Electronic Record',
        admissibilityStatus: 'Pending Verification',
        submittedBy: lawyerUser._id,
        documentId: docId,
        bsaCompliance: {
          isSection63Applicable: true,
          hashAlgorithm: 'SHA-256',
          hashValue: uploadData.data.document.sha256Hash,
        },
      });

      assert.equal(evidence.documentId.toString(), docId);

      // Delete document
      const delRes = await fetch(`${BASE_URL}/documents/${docId}`, {
        method: 'DELETE',
        headers: { Authorization: `Bearer ${lawyerToken}` },
      });
      assert.equal(delRes.status, 200);

      // Verify EvidenceItem is unlinked but NOT deleted
      const updatedEvidence = await EvidenceItem.findById(evidence._id);
      assert.ok(updatedEvidence);
      assert.equal(updatedEvidence.documentId, null);

      // Verify Case remains intact
      const caseAfter = await Case.findById(testCase._id);
      assert.ok(caseAfter);
      assert.equal(caseAfter.status, 'Active');
    });
  });
});
