import { describe, it, before, after } from 'node:test';
import assert from 'node:assert/strict';
import mongoose from 'mongoose';
import http from 'node:http';
import path from 'node:path';
import fs from 'node:fs';
import app from '../src/app.js';
import User from '../src/models/User.js';
import Document from '../src/models/Document.js';
import storageService from '../src/services/storage.service.js';

const TEST_PORT = 5066;
const AI_MOCK_PORT = 5067;
const BASE_URL = `http://localhost:${TEST_PORT}/api/v1`;
const TEST_DB_URI = 'mongodb://localhost:27017/nyaya_ai_doc_processing_test';
const TEST_STORAGE_DIR = path.resolve('storage/test_processing_storage');

let server;
let mockAiServer;
let citizenA;
let tokenA;
let citizenB;
let tokenB;

// In-memory mock response config for testing AI service behavior
let nextAiResponse = null;
let aiRequestLog = [];

describe('Phase 8 Step 4: Multi-Format Document Extraction & Processing Pipeline', () => {
  before(async () => {
    process.env.NODE_ENV = 'test';
    process.env.JWT_SECRET = 'test-suite-super-secret-jwt-key-min-32-chars-long';
    process.env.COOKIE_SECRET = 'test-suite-cookie-secret-min-32-chars-long';
    process.env.PRIVATE_STORAGE_DIR = TEST_STORAGE_DIR;
    process.env.AI_SERVICE_URL = `http://localhost:${AI_MOCK_PORT}`;
    process.env.AI_SERVICE_SECRET = 'test-ai-internal-secret-xyz';

    if (mongoose.connection.readyState === 0) {
      await mongoose.connect(TEST_DB_URI, { serverSelectionTimeoutMS: 5000 });
    }

    await User.deleteMany({});
    await Document.deleteMany({});
    await Document.syncIndexes();

    await fs.promises.rm(TEST_STORAGE_DIR, { recursive: true, force: true }).catch(() => {});
    await fs.promises.mkdir(TEST_STORAGE_DIR, { recursive: true });

    // 1. Start Mock AI Service on AI_MOCK_PORT
    await new Promise((resolve) => {
      mockAiServer = http.createServer(async (req, res) => {
        let body = '';
        req.on('data', (chunk) => {
          body += chunk;
        });

        req.on('end', () => {
          const secret = req.headers['x-ai-service-secret'];
          const allowedSecrets = ['test-ai-internal-secret-xyz', 'nyaya-ai-local-dev-secret', process.env.AI_SERVICE_SECRET];
          if (!allowedSecrets.includes(secret)) {
            res.writeHead(403, { 'Content-Type': 'application/json' });
            return res.end(JSON.stringify({ detail: 'Invalid internal AI service secret' }));
          }

          let parsedBody = null;
          try {
            if (body) parsedBody = JSON.parse(body);
          } catch {}

          aiRequestLog.push({
            url: req.url,
            method: req.method,
            body: parsedBody,
          });

          // Route: GET /api/v1/internal/documents/ocr-status
          if (req.url === '/api/v1/internal/documents/ocr-status' && req.method === 'GET') {
            res.writeHead(200, { 'Content-Type': 'application/json' });
            return res.end(
              JSON.stringify({
                available: false,
                status: 'NOT_CONFIGURED',
                ocrStatus: 'NOT_CONFIGURED',
                engine: null,
                pytesseract_installed: false,
                supported_languages: [],
                message: 'OCR engine (Tesseract) is not detected in environment.',
              })
            );
          }

          // Route: POST /api/v1/internal/documents/extract
          if (req.url === '/api/v1/internal/documents/extract' && req.method === 'POST') {
            if (nextAiResponse) {
              const resp = nextAiResponse;
              nextAiResponse = null;
              res.writeHead(resp.httpStatus || 200, { 'Content-Type': 'application/json' });
              return res.end(JSON.stringify(resp.body));
            }

            // Default extraction simulation based on file format
            const fileName = parsedBody?.fileName || 'doc.pdf';
            const docId = parsedBody?.documentId || 'doc-1';

            if (fileName.endsWith('.txt')) {
              const textContent = parsedBody?.contentBase64
                ? Buffer.from(parsedBody.contentBase64, 'base64').toString('utf-8')
                : 'Sample legal text';

              res.writeHead(200, { 'Content-Type': 'application/json' });
              return res.end(
                JSON.stringify({
                  success: true,
                  documentId: docId,
                  status: 'COMPLETED',
                  extraction: {
                    format: 'TXT',
                    fileName,
                    encoding: 'utf-8',
                    pageCount: 1,
                    pagesProcessed: 1,
                    paragraphCount: 3,
                    tableCount: 0,
                    extractedTextLength: textContent.length,
                    documentType: 'TEXT_BASED',
                    ocrStatus: 'NOT_REQUIRED',
                    processingDurationMs: 45,
                    paragraphs: [
                      { paragraphIndex: 0, pageNumber: 1, type: 'paragraph', text: 'Paragraph 1', charCount: 11 },
                      { paragraphIndex: 1, pageNumber: 1, type: 'paragraph', text: 'Paragraph 2', charCount: 11 },
                      { paragraphIndex: 2, pageNumber: 1, type: 'paragraph', text: 'Paragraph 3', charCount: 11 },
                    ],
                    segments: [
                      { chunkIndex: 0, pageNumber: 1, startParagraph: 0, endParagraph: 2, charCount: 33, text: 'Sample' },
                    ],
                    segmentCount: 1,
                  },
                })
              );
            }

            if (fileName.endsWith('.docx')) {
              res.writeHead(200, { 'Content-Type': 'application/json' });
              return res.end(
                JSON.stringify({
                  success: true,
                  documentId: docId,
                  status: 'COMPLETED',
                  extraction: {
                    format: 'DOCX',
                    fileName,
                    pageCount: 2,
                    pagesProcessed: 2,
                    paragraphCount: 8,
                    tableCount: 1,
                    extractedTextLength: 620,
                    documentType: 'TEXT_BASED',
                    ocrStatus: 'NOT_REQUIRED',
                    processingDurationMs: 82,
                    tables: [{ tableIndex: 0, rowCount: 2, columnCount: 2, preview: 'Table data' }],
                    segments: [{ chunkIndex: 0, pageNumber: 1, startParagraph: 0, endParagraph: 7, charCount: 620 }],
                    segmentCount: 1,
                  },
                })
              );
            }

            // Default PDF
            res.writeHead(200, { 'Content-Type': 'application/json' });
            return res.end(
              JSON.stringify({
                success: true,
                documentId: docId,
                status: 'COMPLETED',
                extraction: {
                  format: 'PDF',
                  fileName,
                  pageCount: 3,
                  pagesProcessed: 3,
                  paragraphCount: 12,
                  tableCount: 0,
                  extractedTextLength: 1450,
                  documentType: 'TEXT_BASED',
                  ocrStatus: 'NOT_REQUIRED',
                  processingDurationMs: 110,
                  pages: [
                    { pageNumber: 1, charCount: 500, hasImages: false },
                    { pageNumber: 2, charCount: 500, hasImages: false },
                    { pageNumber: 3, charCount: 450, hasImages: false },
                  ],
                  segments: [
                    { chunkIndex: 0, pageNumber: 1, startParagraph: 0, endParagraph: 3, charCount: 500 },
                    { chunkIndex: 1, pageNumber: 2, startParagraph: 4, endParagraph: 7, charCount: 500 },
                    { chunkIndex: 2, pageNumber: 3, startParagraph: 8, endParagraph: 11, charCount: 450 },
                  ],
                  segmentCount: 3,
                },
              })
            );
          }

          res.writeHead(404, { 'Content-Type': 'application/json' });
          res.end(JSON.stringify({ error: 'Not Found' }));
        });
      }).listen(AI_MOCK_PORT, resolve);
    });

    // 2. Start Main Backend Server
    await new Promise((resolve) => {
      server = http.createServer(app).listen(TEST_PORT, resolve);
    });

    // 3. Create Test Users
    const passCitizen = await User.hashPassword('CitizenPass@123');
    citizenA = await User.create({
      fullName: 'Vikram Mehta',
      email: 'vikram.mehta@nyaya-ai.in',
      passwordHash: passCitizen,
      role: 'Law Student',
    });

    citizenB = await User.create({
      fullName: 'Ananya Deshmukh',
      email: 'ananya.deshmukh@nyaya-ai.in',
      passwordHash: passCitizen,
      role: 'Law Student',
    });

    const loginResA = await fetch(`${BASE_URL}/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: 'vikram.mehta@nyaya-ai.in', password: 'CitizenPass@123' }),
    });
    tokenA = (await loginResA.json()).data.accessToken;

    const loginResB = await fetch(`${BASE_URL}/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: 'ananya.deshmukh@nyaya-ai.in', password: 'CitizenPass@123' }),
    });
    tokenB = (await loginResB.json()).data.accessToken;
  });

  after(async () => {
    if (server) await new Promise((r) => server.close(r));
    if (mockAiServer) await new Promise((r) => mockAiServer.close(r));
    await Document.deleteMany({});
    await User.deleteMany({});
    if (mongoose.connection.readyState !== 0) {
      await mongoose.disconnect();
    }
    await fs.promises.rm(TEST_STORAGE_DIR, { recursive: true, force: true }).catch(() => {});
  });

  // Helper to create and save a document directly
  const createTestDocument = async (user, fileName, mimeType, buffer) => {
    const crypto = await import('node:crypto');
    const hash = crypto.createHash('sha256').update(buffer).digest('hex');
    const docId = new mongoose.Types.ObjectId();
    const storageKey = storageService.buildStorageKey({
      userId: user._id,
      caseId: null,
      documentId: docId,
      fileName,
    });

    await storageService.saveFile({ storageKey, buffer });

    const doc = await Document.create({
      _id: docId,
      ownerId: user._id,
      fileName,
      fileSizeBytes: buffer.length,
      mimeType,
      storageKey,
      sha256Hash: hash,
      status: 'uploaded',
    });

    return doc;
  };

  // =========================================================================
  // 1. Authentication & Anti-IDOR Tests
  // =========================================================================
  describe('1. Authentication & Anti-IDOR Enforcement', () => {
    it('should reject unauthenticated POST /api/v1/documents/:docId/process with 401', async () => {
      const res = await fetch(`${BASE_URL}/documents/6735a123f1a2b3c4d5e6f707/process`, {
        method: 'POST',
      });
      assert.strictEqual(res.status, 401);
    });

    it('should reject unauthenticated GET /api/v1/documents/:docId/processing-status with 401', async () => {
      const res = await fetch(`${BASE_URL}/documents/6735a123f1a2b3c4d5e6f707/processing-status`);
      assert.strictEqual(res.status, 401);
    });

    it('should reject unauthenticated GET /api/v1/documents/:docId/extraction with 401', async () => {
      const res = await fetch(`${BASE_URL}/documents/6735a123f1a2b3c4d5e6f707/extraction`);
      assert.strictEqual(res.status, 401);
    });

    it('should return 400 INVALID_ID for malformed document ID', async () => {
      const res = await fetch(`${BASE_URL}/documents/not-a-valid-id/process`, {
        method: 'POST',
        headers: { Authorization: `Bearer ${tokenA}` },
      });
      assert.strictEqual(res.status, 400);
      const json = await res.json();
      assert.strictEqual(json.error.code, 'INVALID_ID');
    });

    it('should return 404 DOCUMENT_NOT_FOUND when document does not exist', async () => {
      const nonExistentId = new mongoose.Types.ObjectId();
      const res = await fetch(`${BASE_URL}/documents/${nonExistentId}/process`, {
        method: 'POST',
        headers: { Authorization: `Bearer ${tokenA}` },
      });
      assert.strictEqual(res.status, 404);
      const json = await res.json();
      assert.strictEqual(json.error.code, 'DOCUMENT_NOT_FOUND');
    });

    it('should prevent User B from processing User A document (403 FORBIDDEN)', async () => {
      const docA = await createTestDocument(
        citizenA,
        'private_notice.txt',
        'text/plain',
        Buffer.from('Confidential legal notice.')
      );

      const res = await fetch(`${BASE_URL}/documents/${docA._id}/process`, {
        method: 'POST',
        headers: { Authorization: `Bearer ${tokenB}` },
      });

      assert.strictEqual(res.status, 403);
      const json = await res.json();
      assert.strictEqual(json.error.code, 'FORBIDDEN');
    });

    it('should prevent User B from viewing User A processing status (403 FORBIDDEN)', async () => {
      const docA = await createTestDocument(
        citizenA,
        'status_doc.txt',
        'text/plain',
        Buffer.from('Status test doc.')
      );

      const res = await fetch(`${BASE_URL}/documents/${docA._id}/processing-status`, {
        headers: { Authorization: `Bearer ${tokenB}` },
      });

      assert.strictEqual(res.status, 403);
      const json = await res.json();
      assert.strictEqual(json.error.code, 'FORBIDDEN');
    });

    it('should prevent User B from viewing User A extraction data (403 FORBIDDEN)', async () => {
      const docA = await createTestDocument(
        citizenA,
        'extract_doc.txt',
        'text/plain',
        Buffer.from('Extraction test doc.')
      );

      const res = await fetch(`${BASE_URL}/documents/${docA._id}/extraction`, {
        headers: { Authorization: `Bearer ${tokenB}` },
      });

      assert.strictEqual(res.status, 403);
      const json = await res.json();
      assert.strictEqual(json.error.code, 'FORBIDDEN');
    });
  });

  // =========================================================================
  // 2. Successful Multi-Format Extraction
  // =========================================================================
  describe('2. Multi-Format Extraction Processing', () => {
    it('should process TXT legal document, record metrics, and persist extraction', async () => {
      const docText = await createTestDocument(
        citizenA,
        'legal_notice.txt',
        'text/plain',
        Buffer.from('LEGAL NOTICE UNDER SECTION 138 NI ACT.\n\nCheque bounced on presentation.\n\nPay within 15 days.')
      );

      const processRes = await fetch(`${BASE_URL}/documents/${docText._id}/process`, {
        method: 'POST',
        headers: { Authorization: `Bearer ${tokenA}` },
      });
      assert.strictEqual(processRes.status, 200);
      const pData = await processRes.json();
      assert.strictEqual(pData.success, true);
      assert.strictEqual(pData.data.status, 'analyzed');
      assert.strictEqual(pData.data.format, 'TXT');
      assert.strictEqual(pData.data.pageCount, 1);
      assert.strictEqual(pData.data.paragraphCount, 3);
      assert.strictEqual(pData.data.isScanned, false);
      assert.strictEqual(pData.data.ocrStatus, 'NOT_REQUIRED');

      // Check MongoDB update
      const updated = await Document.findById(docText._id);
      assert.strictEqual(updated.status, 'analyzed');
      assert.strictEqual(updated.pageCount, 1);
      assert.strictEqual(updated.paragraphCount, 3);
      assert.strictEqual(updated.processingProgress, 100);

      // Check Processing Status endpoint
      const statusRes = await fetch(`${BASE_URL}/documents/${docText._id}/processing-status`, {
        headers: { Authorization: `Bearer ${tokenA}` },
      });
      assert.strictEqual(statusRes.status, 200);
      const sData = await statusRes.json();
      assert.strictEqual(sData.data.status, 'analyzed');
      assert.strictEqual(sData.data.processingProgress, 100);
      assert.strictEqual(sData.data.paragraphCount, 3);

      // Check Extraction Details endpoint
      const extRes = await fetch(`${BASE_URL}/documents/${docText._id}/extraction`, {
        headers: { Authorization: `Bearer ${tokenA}` },
      });
      assert.strictEqual(extRes.status, 200);
      const eData = await extRes.json();
      assert.strictEqual(eData.data.format, 'TXT');
      assert.strictEqual(eData.data.paragraphs.length, 3);
      assert.strictEqual(eData.data.segments.length, 1);
    });

    it('should process PDF legal document and persist structured page metrics', async () => {
      const docPdf = await createTestDocument(
        citizenA,
        'bail_petition.pdf',
        'application/pdf',
        Buffer.from('%PDF-1.4\n1 0 obj\n<< /Type /Catalog >>\nendobj\n%%EOF')
      );

      const processRes = await fetch(`${BASE_URL}/documents/${docPdf._id}/process`, {
        method: 'POST',
        headers: { Authorization: `Bearer ${tokenA}` },
      });

      assert.strictEqual(processRes.status, 200);
      const pData = await processRes.json();
      assert.strictEqual(pData.data.format, 'PDF');
      assert.strictEqual(pData.data.pageCount, 3);
      assert.strictEqual(pData.data.paragraphCount, 12);
      assert.strictEqual(pData.data.segmentCount, 3);

      // Check extraction details
      const extRes = await fetch(`${BASE_URL}/documents/${docPdf._id}/extraction`, {
        headers: { Authorization: `Bearer ${tokenA}` },
      });
      assert.strictEqual(extRes.status, 200);
      const eData = await extRes.json();
      assert.strictEqual(eData.data.pages.length, 3);
      assert.strictEqual(eData.data.segments.length, 3);
    });

    it('should process DOCX document and return paragraph and table counts', async () => {
      const docxBuffer = Buffer.concat([
        Buffer.from('PK\x03\x04'),
        Buffer.from('fake valid docx zip structure for mock'),
      ]);
      const docDocx = await createTestDocument(
        citizenA,
        'commercial_agreement.docx',
        'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
        docxBuffer
      );

      const processRes = await fetch(`${BASE_URL}/documents/${docDocx._id}/process`, {
        method: 'POST',
        headers: { Authorization: `Bearer ${tokenA}` },
      });

      assert.strictEqual(processRes.status, 200);
      const pData = await processRes.json();
      assert.strictEqual(pData.data.format, 'DOCX');
      assert.strictEqual(pData.data.tableCount, 1);
      assert.strictEqual(pData.data.paragraphCount, 8);

      const extRes = await fetch(`${BASE_URL}/documents/${docDocx._id}/extraction`, {
        headers: { Authorization: `Bearer ${tokenA}` },
      });
      assert.strictEqual(extRes.status, 200);
      const eData = await extRes.json();
      assert.strictEqual(eData.data.tables.length, 1);
    });
  });

  // =========================================================================
  // 3. Concurrency & Idempotency Guards
  // =========================================================================
  describe('3. Concurrency & Idempotency Controls', () => {
    it('should return 409 DOCUMENT_ALREADY_PROCESSING when document is currently processing', async () => {
      const doc = await createTestDocument(
        citizenA,
        'concurrent_doc.txt',
        'text/plain',
        Buffer.from('Sample concurrent file')
      );

      // Simulate document currently in processing state
      doc.status = 'processing';
      doc.processingProgress = 25;
      await doc.save();

      const res = await fetch(`${BASE_URL}/documents/${doc._id}/process`, {
        method: 'POST',
        headers: { Authorization: `Bearer ${tokenA}` },
      });

      assert.strictEqual(res.status, 409);
      const json = await res.json();
      assert.strictEqual(json.error.code, 'DOCUMENT_ALREADY_PROCESSING');
    });

    it('should return 409 DOCUMENT_PROCESSING when querying extraction while processing', async () => {
      const doc = await createTestDocument(
        citizenA,
        'in_flight.txt',
        'text/plain',
        Buffer.from('Processing in flight')
      );
      doc.status = 'processing';
      await doc.save();

      const res = await fetch(`${BASE_URL}/documents/${doc._id}/extraction`, {
        headers: { Authorization: `Bearer ${tokenA}` },
      });

      assert.strictEqual(res.status, 409);
      const json = await res.json();
      assert.strictEqual(json.error.code, 'DOCUMENT_PROCESSING');
    });
  });

  // =========================================================================
  // 4. Scanned PDF & Honest OCR Handling
  // =========================================================================
  describe('4. Scanned PDF Handling & Honest OCR Engine Disclosure', () => {
    it('should set ocrStatus to OCR_ENGINE_NOT_CONFIGURED when PDF is scanned and Tesseract is absent', async () => {
      const docScanned = await createTestDocument(
        citizenA,
        'scanned_fir.pdf',
        'application/pdf',
        Buffer.from('%PDF-1.4\nscanned image only PDF\n%%EOF')
      );

      // Configure mock to return OCR_ENGINE_NOT_CONFIGURED error
      nextAiResponse = {
        httpStatus: 200,
        body: {
          success: false,
          documentId: String(docScanned._id),
          status: 'FAILED',
          error: {
            code: 'OCR_ENGINE_NOT_CONFIGURED',
            message:
              'Document appears to be a scanned PDF or image, but OCR engine (Tesseract) is not configured in this environment.',
          },
          extraction: {
            format: 'PDF',
            fileName: 'scanned_fir.pdf',
            pageCount: 2,
            pagesProcessed: 2,
            paragraphCount: 0,
            tableCount: 0,
            extractedTextLength: 0,
            documentType: 'SCANNED',
            ocrStatus: 'OCR_ENGINE_NOT_CONFIGURED',
            processingDurationMs: 15,
            errorCode: 'OCR_ENGINE_NOT_CONFIGURED',
            errorMessage: 'OCR engine is not configured in this environment.',
          },
        },
      };

      const res = await fetch(`${BASE_URL}/documents/${docScanned._id}/process`, {
        method: 'POST',
        headers: { Authorization: `Bearer ${tokenA}` },
      });

      assert.strictEqual(res.status, 422);
      const json = await res.json();
      assert.strictEqual(json.success, false);
      assert.strictEqual(json.error.code, 'OCR_ENGINE_NOT_CONFIGURED');
      assert.strictEqual(json.data.ocrStatus, 'OCR_ENGINE_NOT_CONFIGURED');
      assert.strictEqual(json.data.isScanned, true);

      // Verify MongoDB document record reflects honest failure
      const updated = await Document.findById(docScanned._id);
      assert.strictEqual(updated.status, 'failed');
      assert.strictEqual(updated.ocrStatus, 'OCR_ENGINE_NOT_CONFIGURED');
      assert.strictEqual(updated.isScanned, true);

      // Verify status endpoint
      const statusRes = await fetch(`${BASE_URL}/documents/${docScanned._id}/processing-status`, {
        headers: { Authorization: `Bearer ${tokenA}` },
      });
      assert.strictEqual(statusRes.status, 200);
      const sData = await statusRes.json();
      assert.strictEqual(sData.data.ocrStatus, 'OCR_ENGINE_NOT_CONFIGURED');
      assert.strictEqual(sData.data.isScanned, true);
      assert.strictEqual(sData.data.status, 'failed');
    });

    it('should query /api/v1/documents/ocr-status and report honest availability', async () => {
      const res = await fetch(`${BASE_URL}/documents/ocr-status`, {
        headers: { Authorization: `Bearer ${tokenA}` },
      });

      assert.strictEqual(res.status, 200);
      const json = await res.json();
      assert.strictEqual(json.success, true);
      assert.strictEqual(json.data.available, false);
      assert.strictEqual(json.data.status, 'NOT_CONFIGURED');
      assert.strictEqual(json.data.ocrStatus, 'NOT_CONFIGURED');
    });
  });

  // =========================================================================
  // 5. Legacy DOC Format Rejection
  // =========================================================================
  describe('5. Legacy Word (.doc) Rejection', () => {
    it('should reject legacy .doc format with UNSUPPORTED_EXTRACTION_FORMAT', async () => {
      const docLegacy = await createTestDocument(
        citizenA,
        'old_written_statement.doc',
        'application/msword',
        Buffer.concat([Buffer.from([0xd0, 0xcf, 0x11, 0xe0, 0xa1, 0xb1, 0x1a, 0xe1]), Buffer.from('legacy word content')])
      );

      nextAiResponse = {
        httpStatus: 200,
        body: {
          success: false,
          documentId: String(docLegacy._id),
          status: 'FAILED',
          error: {
            code: 'UNSUPPORTED_EXTRACTION_FORMAT',
            message:
              'Legacy Microsoft Word (.doc) binary format does not support direct text extraction. Please convert this document to modern .docx or .pdf format for AI analysis.',
          },
          extraction: {
            format: 'DOC_LEGACY',
            fileName: 'old_written_statement.doc',
            pageCount: 0,
            pagesProcessed: 0,
            paragraphCount: 0,
            tableCount: 0,
            extractedTextLength: 0,
            documentType: 'UNKNOWN',
            ocrStatus: 'UNSUPPORTED_EXTRACTION_FORMAT',
            processingDurationMs: 5,
            errorCode: 'UNSUPPORTED_EXTRACTION_FORMAT',
            errorMessage: 'Legacy Microsoft Word (.doc) binary format does not support direct text extraction.',
          },
        },
      };

      const res = await fetch(`${BASE_URL}/documents/${docLegacy._id}/process`, {
        method: 'POST',
        headers: { Authorization: `Bearer ${tokenA}` },
      });

      assert.strictEqual(res.status, 422);
      const json = await res.json();
      assert.strictEqual(json.error.code, 'UNSUPPORTED_EXTRACTION_FORMAT');
      assert.strictEqual(json.data.ocrStatus, 'UNSUPPORTED_EXTRACTION_FORMAT');

      // Verify MongoDB document state
      const updated = await Document.findById(docLegacy._id);
      assert.strictEqual(updated.status, 'failed');
      assert.strictEqual(updated.ocrStatus, 'UNSUPPORTED_EXTRACTION_FORMAT');
    });
  });

  // =========================================================================
  // 6. Safe Retry & Cleanup
  // =========================================================================
  describe('6. Safe Retry & Storage Cleanup', () => {
    it('should allow retry after extraction failure by resetting document status', async () => {
      const doc = await createTestDocument(
        citizenA,
        'retry_doc.txt',
        'text/plain',
        Buffer.from('First attempt will fail, second will succeed.')
      );

      // Force failure on attempt 1
      nextAiResponse = {
        httpStatus: 503,
        body: { detail: 'Temporary extraction queue overload' },
      };

      const attempt1 = await fetch(`${BASE_URL}/documents/${doc._id}/process`, {
        method: 'POST',
        headers: { Authorization: `Bearer ${tokenA}` },
      });
      assert.strictEqual(attempt1.status, 503);

      const failedDoc = await Document.findById(doc._id);
      assert.strictEqual(failedDoc.status, 'failed');

      // Attempt 2: Default success (nextAiResponse is null, so it falls back to TXT success)
      const attempt2 = await fetch(`${BASE_URL}/documents/${doc._id}/process`, {
        method: 'POST',
        headers: { Authorization: `Bearer ${tokenA}` },
      });
      assert.strictEqual(attempt2.status, 200);

      const recoveredDoc = await Document.findById(doc._id);
      assert.strictEqual(recoveredDoc.status, 'analyzed');
      assert.strictEqual(recoveredDoc.processingProgress, 100);
    });

    it('should purge extraction artifact when document is deleted', async () => {
      const doc = await createTestDocument(
        citizenA,
        'doc_to_delete.txt',
        'text/plain',
        Buffer.from('Document will be processed and then deleted.')
      );

      // Process document to generate extraction artifact
      await fetch(`${BASE_URL}/documents/${doc._id}/process`, {
        method: 'POST',
        headers: { Authorization: `Bearer ${tokenA}` },
      });

      // Verify extraction artifact exists in storage
      const extractionKey = `${doc.storageKey}.extraction.json`;
      const existsBefore = await storageService.fileExists({ storageKey: extractionKey });
      assert.strictEqual(existsBefore, true);

      // Delete document
      const delRes = await fetch(`${BASE_URL}/documents/${doc._id}`, {
        method: 'DELETE',
        headers: { Authorization: `Bearer ${tokenA}` },
      });
      assert.strictEqual(delRes.status, 200);

      // Verify extraction artifact was purged
      const existsAfter = await storageService.fileExists({ storageKey: extractionKey });
      assert.strictEqual(existsAfter, false);

      // Verify document record was deleted from MongoDB
      const docInDb = await Document.findById(doc._id);
      assert.strictEqual(docInDb, null);
    });
  });
});
