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
import TimelineEvent from '../src/models/TimelineEvent.js';
import storageService from '../src/services/storage.service.js';

const TEST_PORT = 5059;
const BASE_URL = `http://localhost:${TEST_PORT}/api/v1`;
const TEST_DB_URI = 'mongodb://localhost:27017/nyaya_ai_document_upload_test';
const TEST_STORAGE_DIR = path.resolve('storage/test_private_uploads');

let server;
let citizenToken = null;
let citizenUser = null;
let lawyerToken = null;
let lawyerUser = null;
let lawyer2Token = null;
let lawyer2User = null;
let testCaseId = null;

// Synthetic valid file buffers
const createValidPdfBuffer = () => {
  return Buffer.from(
    '%PDF-1.4\n1 0 obj\n<< /Type /Catalog /Pages 2 0 R >>\nendobj\n2 0 obj\n<< /Type /Pages /Kids [3 0 R] /Count 1 >>\nendobj\n3 0 obj\n<< /Type /Page /Parent 2 0 R >>\nendobj\nxref\n0 4\ntrailer\n<< /Root 1 0 R >>\n%%EOF'
  );
};

const createValidDocxBuffer = () => {
  // ZIP header PK\x03\x04 followed by [Content_Types].xml marker
  const header = Buffer.from([0x50, 0x4b, 0x03, 0x04]);
  const content = Buffer.from(
    '000000000000000000000000[Content_Types].xml\x00word/document.xml\x00Legal Agreement Sample Text'
  );
  return Buffer.concat([header, content]);
};

const createValidTxtBuffer = () => {
  return Buffer.from('LEGAL NOTICE UNDER SECTION 138 OF THE NEGOTIABLE INSTRUMENTS ACT, 1881.\nTake notice that cheque no 401294 was dishonoured.');
};

describe('NyayaAI Phase 8 Step 3: Secure Document Upload & Private Storage Suite', () => {
  before(async () => {
    process.env.NODE_ENV = 'test';
    process.env.JWT_SECRET = 'test-suite-super-secret-jwt-key-min-32-chars-long';
    process.env.COOKIE_SECRET = 'test-suite-cookie-secret-min-32-chars-long';
    process.env.PRIVATE_STORAGE_DIR = TEST_STORAGE_DIR;

    if (mongoose.connection.readyState === 0) {
      await mongoose.connect(TEST_DB_URI, { serverSelectionTimeoutMS: 5000 });
    }

    // Clean up test collections
    await User.deleteMany({});
    await Case.deleteMany({});
    await CaseMember.deleteMany({});
    await Document.deleteMany({});
    await TimelineEvent.deleteMany({});

    // Ensure clean test storage directory
    await fs.promises.rm(TEST_STORAGE_DIR, { recursive: true, force: true }).catch(() => {});
    await fs.promises.mkdir(TEST_STORAGE_DIR, { recursive: true });

    // Start HTTP test server
    await new Promise((resolve) => {
      server = http.createServer(app).listen(TEST_PORT, resolve);
    });

    // 1. Create Citizen User
    const passCitizen = await User.hashPassword('CitizenPass@123');
    citizenUser = await User.create({
      fullName: 'Aarav Patel',
      email: 'aarav.patel@example.com',
      passwordHash: passCitizen,
      role: 'Citizen',
    });

    // 2. Create Lawyer User 1
    const passLawyer = await User.hashPassword('LawyerPass@123');
    lawyerUser = await User.create({
      fullName: 'Adv. Meenakshi Sundaram',
      email: 'm.sundaram@karnatakabar.org.in',
      passwordHash: passLawyer,
      role: 'Lawyer',
    });

    // 3. Create Lawyer User 2 (unauthorized outsider)
    const passLawyer2 = await User.hashPassword('Lawyer2Pass@123');
    lawyer2User = await User.create({
      fullName: 'Adv. Vikramaditya Rathore',
      email: 'v.rathore@rajasthanbar.org.in',
      passwordHash: passLawyer2,
      role: 'Lawyer',
    });

    // Log in users to get tokens
    const loginRes1 = await fetch(`${BASE_URL}/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: 'aarav.patel@example.com', password: 'CitizenPass@123' }),
    });
    const data1 = await loginRes1.json();
    citizenToken = data1.data.accessToken;

    const loginRes2 = await fetch(`${BASE_URL}/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: 'm.sundaram@karnatakabar.org.in', password: 'LawyerPass@123' }),
    });
    const data2 = await loginRes2.json();
    lawyerToken = data2.data.accessToken;

    const loginRes3 = await fetch(`${BASE_URL}/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: 'v.rathore@rajasthanbar.org.in', password: 'Lawyer2Pass@123' }),
    });
    const data3 = await loginRes3.json();
    lawyer2Token = data3.data.accessToken;

    // Create a Case owned by Lawyer 1
    const testCase = await Case.create({
      title: 'Commercial Dispute Matter',
      caseRefNumber: 'ARB-2026-041',
      court: 'High Court of Karnataka',
      clientName: 'Infosys Limited',
      opposingParty: 'Tata Consultancy Services',
      ownerId: lawyerUser._id,
      status: 'Active',
      caseType: 'Civil',
    });
    testCaseId = testCase._id.toString();
  });

  after(async () => {
    if (server) {
      await new Promise((resolve) => server.close(resolve));
    }
    await User.deleteMany({});
    await Case.deleteMany({});
    await CaseMember.deleteMany({});
    await Document.deleteMany({});
    await TimelineEvent.deleteMany({});
    await mongoose.disconnect();
    // Clean up test storage
    await fs.promises.rm(TEST_STORAGE_DIR, { recursive: true, force: true }).catch(() => {});
  });

  // =========================================================================
  // 1. Authenticated Successful Uploads (PDF, DOCX, TXT)
  // =========================================================================
  describe('1. Authenticated Valid File Uploads', () => {
    it('should successfully upload an authentic standalone PDF document', async () => {
      const pdfBuffer = createValidPdfBuffer();
      const res = await fetch(`${BASE_URL}/documents/upload`, {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${citizenToken}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          fileName: 'Consumer_Complaint_Affidavit.pdf',
          mimeType: 'application/pdf',
          documentCategory: 'AFFIDAVIT',
          fileData: pdfBuffer.toString('base64'),
        }),
      });

      assert.equal(res.status, 201);
      const json = await res.json();
      assert.equal(json.success, true);
      assert.ok(json.data.document._id);
      assert.equal(json.data.document.fileName, 'Consumer_Complaint_Affidavit.pdf');
      assert.equal(json.data.document.mimeType, 'application/pdf');
      assert.equal(json.data.document.documentCategory, 'AFFIDAVIT');
      assert.equal(json.data.document.caseId, null); // Standalone document
      assert.equal(json.data.document.status, 'uploaded');
      assert.ok(json.data.document.sha256Hash);

      // Verify file exists in private storage
      const docInDb = await Document.findById(json.data.document._id);
      assert.ok(docInDb);
      const exists = await storageService.fileExists({ storageKey: docInDb.storageKey });
      assert.equal(exists, true);

      // Verify content matches
      const readBack = await storageService.readFile({ storageKey: docInDb.storageKey });
      assert.equal(readBack.toString(), pdfBuffer.toString());
    });

    it('should successfully upload an authentic DOCX agreement', async () => {
      const docxBuffer = createValidDocxBuffer();
      const res = await fetch(`${BASE_URL}/documents/upload`, {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${citizenToken}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          fileName: 'Master_Service_Agreement.docx',
          mimeType: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
          documentCategory: 'AGREEMENT',
          fileData: docxBuffer.toString('base64'),
        }),
      });

      assert.equal(res.status, 201);
      const json = await res.json();
      assert.equal(json.success, true);
      assert.equal(json.data.document.fileName, 'Master_Service_Agreement.docx');
      assert.equal(json.data.document.documentCategory, 'AGREEMENT');
    });

    it('should successfully upload an authentic plain text legal notice', async () => {
      const txtBuffer = createValidTxtBuffer();
      const res = await fetch(`${BASE_URL}/documents/upload`, {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${citizenToken}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          fileName: 'Legal_Notice_Section_138.txt',
          mimeType: 'text/plain',
          documentCategory: 'LEGAL_NOTICE',
          fileData: txtBuffer.toString('base64'),
        }),
      });

      assert.equal(res.status, 201);
      const json = await res.json();
      assert.equal(json.success, true);
      assert.equal(json.data.document.mimeType, 'text/plain');
      assert.equal(json.data.document.documentCategory, 'LEGAL_NOTICE');
    });
  });

  // =========================================================================
  // 2. Authentication, Authorization & Security Boundaries
  // =========================================================================
  describe('2. Authentication & Security Guardrails', () => {
    it('should reject unauthenticated upload with 401 Unauthorized', async () => {
      const pdfBuffer = createValidPdfBuffer();
      const res = await fetch(`${BASE_URL}/documents/upload`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          fileName: 'Habeas_Corpus_Petition.pdf',
          fileData: pdfBuffer.toString('base64'),
        }),
      });

      assert.equal(res.status, 401);
    });

    it('should ignore client-supplied ownerUserId and strictly enforce authenticated user ID', async () => {
      const fakeOwnerId = new mongoose.Types.ObjectId().toString();
      const pdfBuffer = Buffer.from('%PDF-1.4\nFIR Copy Cybercrime Unique Hash 2026\n%%EOF');
      const res = await fetch(`${BASE_URL}/documents/upload`, {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${citizenToken}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          fileName: 'FIR_Copy_Cybercrime_2024.pdf',
          mimeType: 'application/pdf',
          documentCategory: 'FIR',
          ownerId: fakeOwnerId,
          ownerUserId: fakeOwnerId,
          fileData: pdfBuffer.toString('base64'),
        }),
      });

      assert.equal(res.status, 201);
      const json = await res.json();
      // Server MUST assign authenticated user ID, never client-supplied ID
      assert.equal(json.data.document.ownerId, citizenUser._id.toString());
      assert.notEqual(json.data.document.ownerId, fakeOwnerId);
    });

    it('should reject upload referencing a case the user has no authorization for (403 Forbidden)', async () => {
      // Citizen attempts to upload into Lawyer 1's case
      const pdfBuffer = createValidPdfBuffer();
      const res = await fetch(`${BASE_URL}/documents/upload`, {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${citizenToken}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          fileName: 'Unauthorized_Case_Filing.pdf',
          mimeType: 'application/pdf',
          caseId: testCaseId,
          fileData: pdfBuffer.toString('base64'),
        }),
      });

      assert.equal(res.status, 403);
      const json = await res.json();
      assert.equal(json.error.code, 'UNAUTHORIZED_CASE_ACCESS');
    });

    it('should reject non-existent caseId with 404 Case Not Found', async () => {
      const nonExistentCaseId = new mongoose.Types.ObjectId().toString();
      const pdfBuffer = createValidPdfBuffer();
      const res = await fetch(`${BASE_URL}/documents/upload`, {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${citizenToken}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          fileName: 'Filing_Bad_Case.pdf',
          mimeType: 'application/pdf',
          caseId: nonExistentCaseId,
          fileData: pdfBuffer.toString('base64'),
        }),
      });

      assert.equal(res.status, 404);
      const json = await res.json();
      assert.equal(json.error.code, 'CASE_NOT_FOUND');
    });
  });

  // =========================================================================
  // 3. Validation Guardrails (MIME, Extension, Signatures, Empty & Size)
  // =========================================================================
  describe('3. File Integrity & Signature Validation Guardrails', () => {
    it('should reject unsupported file extension (e.g. .exe) with 400 Bad Request', async () => {
      const res = await fetch(`${BASE_URL}/documents/upload`, {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${citizenToken}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          fileName: 'payload.exe',
          mimeType: 'application/octet-stream',
          fileData: Buffer.from('executable binary text').toString('base64'),
        }),
      });

      assert.equal(res.status, 400);
      const json = await res.json();
      assert.equal(json.error.code, 'UNSUPPORTED_EXTENSION');
    });

    it('should reject empty / zero-byte file upload with 400 Bad Request', async () => {
      const res = await fetch(`${BASE_URL}/documents/upload`, {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${citizenToken}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          fileName: 'empty_document.pdf',
          mimeType: 'application/pdf',
          fileData: '',
        }),
      });

      assert.equal(res.status, 400);
      const json = await res.json();
      assert.equal(json.error.code, 'EMPTY_FILE');
    });

    it('should reject MIME spoofing when declared PDF has invalid magic bytes', async () => {
      // File named .pdf with declared application/pdf, but content is arbitrary plain text without %PDF-
      const fakePdfBuffer = Buffer.from('This is a text document pretending to be a PDF.');
      const res = await fetch(`${BASE_URL}/documents/upload`, {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${citizenToken}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          fileName: 'spoofed_petition.pdf',
          mimeType: 'application/pdf',
          fileData: fakePdfBuffer.toString('base64'),
        }),
      });

      assert.equal(res.status, 400);
      const json = await res.json();
      assert.equal(json.error.code, 'INVALID_FILE_SIGNATURE');
    });

    it('should reject files containing executable magic bytes (e.g. MZ header) with EXECUTABLE_REJECTED', async () => {
      // Starts with MZ (Windows PE executable header: 0x4D, 0x5A) disguised as .pdf
      const exeBuffer = Buffer.from([0x4d, 0x5a, 0x90, 0x00, 0x03, 0x00, 0x00, 0x00]);
      const res = await fetch(`${BASE_URL}/documents/upload`, {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${citizenToken}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          fileName: 'trojan_disguised.pdf',
          mimeType: 'application/pdf',
          fileData: exeBuffer.toString('base64'),
        }),
      });

      assert.equal(res.status, 400);
      const json = await res.json();
      assert.equal(json.error.code, 'EXECUTABLE_REJECTED');
    });

    it('should reject plain text containing binary null bytes with 400 Bad Request', async () => {
      // Plain text containing 0x00 null byte
      const corruptTxtBuffer = Buffer.from([0x48, 0x65, 0x6c, 0x6c, 0x6f, 0x00, 0x57, 0x6f, 0x72, 0x6c, 0x64]);
      const res = await fetch(`${BASE_URL}/documents/upload`, {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${citizenToken}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          fileName: 'binary_script.txt',
          mimeType: 'text/plain',
          fileData: corruptTxtBuffer.toString('base64'),
        }),
      });

      assert.equal(res.status, 400);
      const json = await res.json();
      assert.equal(json.error.code, 'BINARY_DATA_IN_TEXT_FILE');
    });

    it('should reject duplicate upload of an identical file by the same user with 409 Conflict', async () => {
      const pdfBuffer = Buffer.from('%PDF-1.4\nUnique duplicate test content 2026\n%%EOF');
      // Upload 1st time
      const res1 = await fetch(`${BASE_URL}/documents/upload`, {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${citizenToken}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          fileName: 'Original_Contract.pdf',
          mimeType: 'application/pdf',
          documentCategory: 'CONTRACT',
          fileData: pdfBuffer.toString('base64'),
        }),
      });
      assert.equal(res1.status, 201);

      // Upload 2nd time with identical content
      const res2 = await fetch(`${BASE_URL}/documents/upload`, {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${citizenToken}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          fileName: 'Original_Contract_Copy.pdf',
          mimeType: 'application/pdf',
          documentCategory: 'CONTRACT',
          fileData: pdfBuffer.toString('base64'),
        }),
      });

      assert.equal(res2.status, 409);
      const json2 = await res2.json();
      assert.equal(json2.error.code, 'DUPLICATE_DOCUMENT');
    });
  });

  // =========================================================================
  // 4. Secure Document Access & Anti-IDOR Enforcement
  // =========================================================================
  describe('4. Secure Access, Retrieval & Cross-User Isolation', () => {
    let citizenDocId = null;

    before(async () => {
      const pdf = Buffer.from('%PDF-1.4\nCitizen Private Confidential Will\n%%EOF');
      const res = await fetch(`${BASE_URL}/documents/upload`, {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${citizenToken}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          fileName: 'Confidential_Family_Settlement.pdf',
          mimeType: 'application/pdf',
          documentCategory: 'OTHER',
          fileData: pdf.toString('base64'),
        }),
      });
      const data = await res.json();
      citizenDocId = data.data.document._id;
    });

    it('should allow document owner to retrieve metadata via GET /api/v1/documents/:docId', async () => {
      const res = await fetch(`${BASE_URL}/documents/${citizenDocId}`, {
        headers: { Authorization: `Bearer ${citizenToken}` },
      });
      assert.equal(res.status, 200);
      const json = await res.json();
      assert.equal(json.data.document._id, citizenDocId);
      assert.equal(json.data.document.fileName, 'Confidential_Family_Settlement.pdf');
    });

    it('should reject unauthorized cross-user access to another user document metadata (403 Forbidden)', async () => {
      // Lawyer 2 attempts to view Citizen document
      const res = await fetch(`${BASE_URL}/documents/${citizenDocId}`, {
        headers: { Authorization: `Bearer ${lawyer2Token}` },
      });
      assert.equal(res.status, 403);
      const json = await res.json();
      assert.equal(json.error.code, 'FORBIDDEN');
    });

    it('should allow document owner to download file binary via GET /api/v1/documents/:docId/download', async () => {
      const res = await fetch(`${BASE_URL}/documents/${citizenDocId}/download`, {
        headers: { Authorization: `Bearer ${citizenToken}` },
      });
      assert.equal(res.status, 200);
      assert.equal(res.headers.get('content-type'), 'application/pdf');
      const text = await res.text();
      assert.ok(text.includes('Citizen Private Confidential Will'));
    });

    it('should reject unauthorized cross-user download attempt (403 Forbidden)', async () => {
      const res = await fetch(`${BASE_URL}/documents/${citizenDocId}/download`, {
        headers: { Authorization: `Bearer ${lawyer2Token}` },
      });
      assert.equal(res.status, 403);
    });

    it('should list only documents owned by the authenticated user in GET /api/v1/documents', async () => {
      const res = await fetch(`${BASE_URL}/documents`, {
        headers: { Authorization: `Bearer ${citizenToken}` },
      });
      assert.equal(res.status, 200);
      const json = await res.json();
      assert.ok(json.data.documents.length >= 2);
      for (const d of json.data.documents) {
        assert.equal(d.ownerId.toString(), citizenUser._id.toString());
      }
    });

    it('should delete document and remove binary from private storage', async () => {
      const pdf = Buffer.from('%PDF-1.4\nEphemeral temporary file to delete\n%%EOF');
      const createRes = await fetch(`${BASE_URL}/documents/upload`, {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${citizenToken}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          fileName: 'Temporary_Exhibit.pdf',
          mimeType: 'application/pdf',
          fileData: pdf.toString('base64'),
        }),
      });
      const createJson = await createRes.json();
      const tempDocId = createJson.data.document._id;
      const tempDoc = await Document.findById(tempDocId);
      assert.ok(tempDoc);

      // Verify file exists before delete
      const existsBefore = await storageService.fileExists({ storageKey: tempDoc.storageKey });
      assert.equal(existsBefore, true);

      // Delete document
      const delRes = await fetch(`${BASE_URL}/documents/${tempDocId}`, {
        method: 'DELETE',
        headers: { Authorization: `Bearer ${citizenToken}` },
      });
      assert.equal(delRes.status, 200);

      // Verify deleted from DB
      const inDbAfter = await Document.findById(tempDocId);
      assert.equal(inDbAfter, null);

      // Verify deleted from private storage
      const existsAfter = await storageService.fileExists({ storageKey: tempDoc.storageKey });
      assert.equal(existsAfter, false);
    });
  });

  // =========================================================================
  // 5. Existing Case-Linked Compatibility
  // =========================================================================
  describe('5. Case-Linked Document Compatibility', () => {
    it('should allow case owner to upload document attached to case and create timeline event', async () => {
      const pdfBuffer = Buffer.from('%PDF-1.4\nArbitration Counter Statement\n%%EOF');
      const res = await fetch(`${BASE_URL}/documents/upload`, {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${lawyerToken}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          fileName: 'Arbitration_Statement_Defense.pdf',
          mimeType: 'application/pdf',
          documentCategory: 'COURT_ORDER',
          caseId: testCaseId,
          fileData: pdfBuffer.toString('base64'),
        }),
      });

      assert.equal(res.status, 201);
      const json = await res.json();
      assert.equal(json.data.document.caseId, testCaseId);

      // Check timeline event created for the case
      const events = await TimelineEvent.find({ caseId: testCaseId });
      assert.ok(events.length > 0);
      assert.ok(events.some((e) => e.title === 'Document Uploaded'));
    });
  });

  // =========================================================================
  // 6. Storage & Database Failure Cleanup Guardrails
  // =========================================================================
  describe('6. Storage & Database Failure Cleanup Guardrails', () => {
    it('should rollback stored file when database document persistence fails', async () => {
      const origCreate = Document.create;
      let recordedKey = null;

      // Intercept storageService.saveFile to capture the storageKey
      const origSave = storageService.saveFile;
      storageService.saveFile = async (args) => {
        recordedKey = args.storageKey;
        return await origSave.call(storageService, args);
      };

      // Force Document.create to fail
      Document.create = async () => {
        throw new Error('Simulated Database Connection Failure');
      };

      try {
        const pdf = Buffer.from('%PDF-1.4\nRollback failure test binary\n%%EOF');
        const res = await fetch(`${BASE_URL}/documents/upload`, {
          method: 'POST',
          headers: {
            Authorization: `Bearer ${citizenToken}`,
            'Content-Type': 'application/json',
          },
          body: JSON.stringify({
            fileName: 'Failing_Insert.pdf',
            mimeType: 'application/pdf',
            fileData: pdf.toString('base64'),
          }),
        });

        assert.equal(res.status, 500);
        // Verify file was removed from private storage after failure
        assert.ok(recordedKey);
        const exists = await storageService.fileExists({ storageKey: recordedKey });
        assert.equal(exists, false, 'File must be cleaned up from private storage when DB persistence fails');
      } finally {
        Document.create = origCreate;
        storageService.saveFile = origSave;
      }
    });

    it('should return 404 FILE_NOT_FOUND if storage file is missing on download', async () => {
      // Create a document record pointing to a non-existent storage key
      const orphanDoc = await Document.create({
        ownerId: citizenUser._id,
        fileName: 'Ghost_File.pdf',
        fileSizeBytes: 1024,
        mimeType: 'application/pdf',
        storageKey: 'user-documents/ghost_user/standalone/ghost_doc/ghost.pdf',
        sha256Hash: 'a'.repeat(64),
        status: 'uploaded',
      });

      const res = await fetch(`${BASE_URL}/documents/${orphanDoc._id}/download`, {
        headers: { Authorization: `Bearer ${citizenToken}` },
      });

      assert.equal(res.status, 404);
      const json = await res.json();
      assert.equal(json.error.code, 'FILE_NOT_FOUND');
    });
  });
});
