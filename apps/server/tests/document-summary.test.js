import { describe, it, before, after } from 'node:test';
import assert from 'node:assert/strict';
import mongoose from 'mongoose';
import http from 'node:http';
import path from 'node:path';
import fs from 'node:fs';
import crypto from 'node:crypto';
import app from '../src/app.js';
import User from '../src/models/User.js';
import Document from '../src/models/Document.js';
import storageService from '../src/services/storage.service.js';

const TEST_PORT = 5092;
const AI_MOCK_PORT = 5093;
const BASE_URL = `http://localhost:${TEST_PORT}/api/v1`;
const TEST_DB_URI = 'mongodb://localhost:27017/nyaya_ai_doc_summary_test';
const TEST_STORAGE_DIR = path.resolve('storage/test_summary_storage');

let server;
let mockAiServer;
let citizenA;
let tokenA;
let citizenB;
let tokenB;

let nextAiResponse = null;
let aiRequestLog = [];

describe('Phase 8 Step 6: AI-Powered Legal Document Summarization & Understanding Engine', () => {
  before(async () => {
    process.env.NODE_ENV = 'test';
    process.env.JWT_SECRET = 'test-suite-super-secret-jwt-key-min-32-chars-long';
    process.env.COOKIE_SECRET = 'test-suite-cookie-secret-min-32-chars-long';
    process.env.PRIVATE_STORAGE_DIR = TEST_STORAGE_DIR;
    process.env.AI_SERVICE_URL = `http://localhost:${AI_MOCK_PORT}`;
    process.env.AI_SERVICE_SECRET = 'test-ai-internal-secret-summary';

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
          const allowedSecrets = [
            'test-ai-internal-secret-summary',
            'nyaya-ai-local-dev-secret',
            process.env.AI_SERVICE_SECRET,
          ];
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

          // Route: POST /api/v1/internal/documents/summarize
          if (req.url === '/api/v1/internal/documents/summarize' && req.method === 'POST') {
            if (nextAiResponse) {
              const resp = nextAiResponse;
              nextAiResponse = null;
              res.writeHead(resp.httpStatus || 200, { 'Content-Type': 'application/json' });
              return res.end(JSON.stringify(resp.body));
            }

            const docId = parsedBody?.documentId || 'doc-1';
            const fileName = parsedBody?.fileName || 'document.pdf';
            const docType = (parsedBody?.classification?.documentType && parsedBody.classification.documentType !== 'UNKNOWN')
              ? parsedBody.classification.documentType
              : 'FIR';

            res.writeHead(200, { 'Content-Type': 'application/json' });
            return res.end(
              JSON.stringify({
                success: true,
                documentId: docId,
                summary: {
                  documentId: docId,
                  documentTitle: 'FIRST INFORMATION REPORT',
                  documentType: docType,
                  documentCategory: 'CRIMINAL',
                  executiveSummary: 'This document is a First Information Report (FIR No. 0124/2024) registered at Police Station Vasant Kunj. The complainant Ramesh Kumar reported the theft of a motorcycle. Offence alleged under Section 379 IPC.',
                  detailedSummary: [
                    {
                      heading: 'Procedural Overview',
                      content: 'FIR registered under Section 154 CrPC at Police Station Vasant Kunj.',
                      sourcePages: [1],
                    },
                    {
                      heading: 'Allegations & Offence Details',
                      content: 'Complainant reported alleged theft of vehicle outside premises by accused Suresh Verma.',
                      sourcePages: [1],
                    },
                  ],
                  importantFacts: [
                    {
                      fact: 'Complainant reported theft of motorcycle on 09/05/2024.',
                      factType: 'ALLEGATION',
                      source: { pageNumber: 1, paragraphIndex: 5, evidence: 'stole a motorcycle parked outside' },
                      confidence: 0.94,
                      validationStatus: 'SUPPORTED',
                    },
                  ],
                  partiesInvolved: [
                    {
                      name: 'Ramesh Kumar',
                      role: 'Complainant / Informant',
                      source: { pageNumber: 1, evidence: 'Complainant: Ramesh Kumar' },
                      confidence: 0.95,
                    },
                    {
                      name: 'Suresh Verma',
                      role: 'Accused (Named in FIR)',
                      source: { pageNumber: 1, evidence: 'Accused: Suresh Verma' },
                      confidence: 0.92,
                    },
                  ],
                  importantDates: [
                    {
                      date: '10/05/2024',
                      normalizedDate: '2024-05-10',
                      event: 'Registration of FIR',
                      eventType: 'FILING',
                      source: { pageNumber: 1, evidence: 'Date: 10/05/2024' },
                    },
                  ],
                  legalProvisions: [
                    {
                      referenceText: 'Section 379 of IPC',
                      actName: 'Indian Penal Code, 1860',
                      sectionNumber: '379',
                      isHistorical: true,
                      contextSummary: 'Punishment for theft',
                      source: { pageNumber: 1, evidence: 'Section 379 IPC' },
                    },
                  ],
                  keyObligationsOrDemands: [],
                  unclearOrMissingInformation: ['Identity of additional accomplices remains unstated in initial report.'],
                  status: 'completed',
                  generationMode: 'GEMINI',
                  coverage: {
                    processedPages: 1,
                    totalPages: 1,
                    processedSegments: 5,
                    totalSegments: 5,
                    coveragePercentage: 100.0,
                    unprocessedPages: [],
                  },
                  modelUsed: 'gemini-3.8-flash',
                  isLiveGenerated: true,
                  geminiSuccess: true,
                  fallbackReason: null,
                  disclaimer: 'This is an AI-generated summary of the uploaded document for informational purposes.',
                  generatedAt: new Date().toISOString(),
                  processingDurationMs: 120,
                },
              })
            );
          }

          res.writeHead(404, { 'Content-Type': 'application/json' });
          res.end(JSON.stringify({ error: 'Endpoint not found in mock AI service' }));
        });
      });

      mockAiServer.listen(AI_MOCK_PORT, () => {
        resolve();
      });
    });

    // 2. Start Express Application
    await new Promise((resolve) => {
      server = app.listen(TEST_PORT, () => {
        resolve();
      });
    });

    // 3. Create Test Users
    const passCitizen = await User.hashPassword('CitizenPass@123');
    citizenA = await User.create({
      fullName: 'Aarav Sharma Summary',
      email: 'aarav.summary@nyaya-ai.in',
      passwordHash: passCitizen,
      role: 'Law Student',
    });

    citizenB = await User.create({
      fullName: 'Meera Sen Summary',
      email: 'meera.summary@nyaya-ai.in',
      passwordHash: passCitizen,
      role: 'Law Student',
    });

    const loginResA = await fetch(`${BASE_URL}/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: 'aarav.summary@nyaya-ai.in', password: 'CitizenPass@123' }),
    });
    tokenA = (await loginResA.json()).data.accessToken;

    const loginResB = await fetch(`${BASE_URL}/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: 'meera.summary@nyaya-ai.in', password: 'CitizenPass@123' }),
    });
    tokenB = (await loginResB.json()).data.accessToken;
  });

  after(async () => {
    if (server) await new Promise((resolve) => server.close(resolve));
    if (mockAiServer) await new Promise((resolve) => mockAiServer.close(resolve));
    await User.deleteMany({});
    await Document.deleteMany({});
    await mongoose.connection.close();
    await fs.promises.rm(TEST_STORAGE_DIR, { recursive: true, force: true }).catch(() => {});
  });

  // Helper to create and seed an extracted document for Citizen A
  async function seedExtractedDocument({ fileName, storageKey, isScanned = false, ocrStatus = 'NOT_REQUIRED' }) {
    const rawBuffer = Buffer.from('PDF_SAMPLE_BINARY_CONTENT');
    await storageService.saveFile({ storageKey, buffer: rawBuffer });

    const extractionPayload = {
      format: 'PDF',
      fileName,
      pageCount: 1,
      paragraphCount: 5,
      extractedTextLength: 350,
      pages: [{ pageNumber: 1, text: 'FIRST INFORMATION REPORT FIR No. 0124/2024 Vasant Kunj' }],
      paragraphs: [
        { pageNumber: 1, paragraphIndex: 0, text: 'FIRST INFORMATION REPORT' },
        { pageNumber: 1, paragraphIndex: 1, text: 'Police Station Vasant Kunj FIR No. 0124/2024' },
      ],
      tables: [],
      segments: [],
    };

    await storageService.saveFile({
      storageKey: `${storageKey}.extraction.json`,
      buffer: Buffer.from(JSON.stringify(extractionPayload)),
    });

    const doc = await Document.create({
      ownerId: citizenA._id,
      fileName,
      fileSizeBytes: rawBuffer.length,
      mimeType: 'application/pdf',
      documentCategory: 'FIR',
      storageKey,
      sha256Hash: crypto.randomBytes(32).toString('hex'),
      status: 'analyzed',
      pageCount: 1,
      paragraphCount: 5,
      extractedTextLength: 350,
      processingProgress: 100,
      isScanned,
      ocrStatus,
    });

    return doc;
  }

  it('1. Rejects unauthenticated requests (401 Unauthorized)', async () => {
    const fakeId = new mongoose.Types.ObjectId().toString();

    const sumRes = await fetch(`${BASE_URL}/documents/${fakeId}/summarize`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
    });
    assert.equal(sumRes.status, 401);

    const getSumRes = await fetch(`${BASE_URL}/documents/${fakeId}/summary`);
    assert.equal(getSumRes.status, 401);

    const getStatusRes = await fetch(`${BASE_URL}/documents/${fakeId}/summary/status`);
    assert.equal(getStatusRes.status, 401);

    const retryRes = await fetch(`${BASE_URL}/documents/${fakeId}/summary/retry`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
    });
    assert.equal(retryRes.status, 401);
  });

  it('2. Anti-IDOR Authorization Check: User B cannot summarize or view User A summary (403 Forbidden)', async () => {
    const docA = await seedExtractedDocument({
      fileName: 'confidential_fir_aarav.pdf',
      storageKey: 'userA/confidential_fir_aarav.pdf',
    });

    // User B attempts to summarize User A's document
    const resSum = await fetch(`${BASE_URL}/documents/${docA._id}/summarize`, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${tokenB}`,
        'Content-Type': 'application/json',
      },
    });
    assert.equal(resSum.status, 403);
    const dataSum = await resSum.json();
    assert.equal(dataSum.error.code, 'FORBIDDEN');

    // User B attempts to get User A's summary
    const resGet = await fetch(`${BASE_URL}/documents/${docA._id}/summary`, {
      headers: { Authorization: `Bearer ${tokenB}` },
    });
    assert.equal(resGet.status, 403);

    // User B attempts to get User A's summary status
    const resStatus = await fetch(`${BASE_URL}/documents/${docA._id}/summary/status`, {
      headers: { Authorization: `Bearer ${tokenB}` },
    });
    assert.equal(resStatus.status, 403);
  });

  it('3. Precondition enforcement: Reject summarization if document extraction is incomplete (400)', async () => {
    const unextractedKey = 'userA/unextracted_raw_doc.pdf';
    await storageService.saveFile({ storageKey: unextractedKey, buffer: Buffer.from('RAW_FILE') });

    const unextractedDoc = await Document.create({
      ownerId: citizenA._id,
      fileName: 'unextracted_raw_doc.pdf',
      fileSizeBytes: 8,
      mimeType: 'application/pdf',
      documentCategory: 'OTHER',
      storageKey: unextractedKey,
      sha256Hash: crypto.randomBytes(32).toString('hex'),
      status: 'uploaded',
    });

    const res = await fetch(`${BASE_URL}/documents/${unextractedDoc._id}/summarize`, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${tokenA}`,
        'Content-Type': 'application/json',
      },
    });
    assert.equal(res.status, 400);
    const data = await res.json();
    assert.equal(data.error.code, 'DOCUMENT_NOT_EXTRACTED');
  });

  it('4. Precondition enforcement: Reject summarization if document is scanned and OCR is unavailable (422)', async () => {
    const docScanned = await seedExtractedDocument({
      fileName: 'scanned_image_only.pdf',
      storageKey: 'userA/scanned_image_only.pdf',
      isScanned: true,
      ocrStatus: 'OCR_ENGINE_NOT_CONFIGURED',
    });

    const res = await fetch(`${BASE_URL}/documents/${docScanned._id}/summarize`, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${tokenA}`,
        'Content-Type': 'application/json',
      },
    });
    assert.equal(res.status, 422);
    const data = await res.json();
    assert.equal(data.error.code, 'OCR_REQUIRED_FOR_SUMMARY');
  });

  it('5. Generates AI document summary and persists private storage artifact (.summary.json)', async () => {
    const doc = await seedExtractedDocument({
      fileName: 'police_fir_0124.pdf',
      storageKey: 'userA/police_fir_0124.pdf',
    });

    const res = await fetch(`${BASE_URL}/documents/${doc._id}/summarize`, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${tokenA}`,
        'Content-Type': 'application/json',
      },
    });

    assert.equal(res.status, 200);
    const result = await res.json();
    assert.equal(result.success, true);
    assert.equal(result.data.documentId, doc._id.toString());

    // Verify summary structure
    const sum = result.data.summary;
    assert.equal(sum.documentType, 'FIR');
    assert.ok(sum.executiveSummary.includes('FIR No. 0124/2024'));
    assert.equal(sum.importantFacts[0].factType, 'ALLEGATION');
    assert.equal(sum.importantFacts[0].validationStatus, 'SUPPORTED');
    assert.equal(sum.legalProvisions[0].isHistorical, true);

    // Verify MongoDB update
    const updatedDoc = await Document.findById(doc._id);
    assert.equal(updatedDoc.documentSummary.status, 'completed');
    assert.equal(updatedDoc.documentSummary.generationMode, 'GEMINI');
    assert.equal(updatedDoc.documentSummary.model, 'gemini-3.8-flash');
    assert.equal(updatedDoc.documentSummary.hasArtifact, true);
    assert.equal(updatedDoc.documentSummary.coveragePercentage, 100);

    // Verify private storage artifact exists
    const summaryArtifact = await storageService.readFile({ storageKey: `${doc.storageKey}.summary.json` });
    assert.ok(summaryArtifact && summaryArtifact.length > 0);
    const parsedArtifact = JSON.parse(summaryArtifact.toString('utf-8'));
    assert.equal(parsedArtifact.documentType, 'FIR');
    assert.equal(parsedArtifact.status, 'completed');
    assert.equal(parsedArtifact.generationMode, 'GEMINI');
  });

  it('6. GET /api/v1/documents/:docId/summary retrieves persisted summary artifact', async () => {
    const doc = await seedExtractedDocument({
      fileName: 'notice_for_summary_get.pdf',
      storageKey: 'userA/notice_for_summary_get.pdf',
    });

    // 1. Before summarization, returns 404 SUMMARY_NOT_FOUND
    const resPre = await fetch(`${BASE_URL}/documents/${doc._id}/summary`, {
      headers: { Authorization: `Bearer ${tokenA}` },
    });
    assert.equal(resPre.status, 404);
    const dataPre = await resPre.json();
    assert.equal(dataPre.error.code, 'SUMMARY_NOT_FOUND');

    // 2. Summarize document
    await fetch(`${BASE_URL}/documents/${doc._id}/summarize`, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${tokenA}`,
        'Content-Type': 'application/json',
      },
    });

    // 3. Retrieve summary
    const resPost = await fetch(`${BASE_URL}/documents/${doc._id}/summary`, {
      headers: { Authorization: `Bearer ${tokenA}` },
    });
    assert.equal(resPost.status, 200);
    const dataPost = await resPost.json();
    assert.equal(dataPost.success, true);
    assert.ok(dataPost.data.summary.executiveSummary);
    assert.equal(dataPost.data.summaryStatus.status, 'completed');
    assert.equal(dataPost.data.summaryStatus.generationMode, 'GEMINI');
  });

  it('7. GET /api/v1/documents/:docId/summary/status returns lightweight tracking status', async () => {
    const doc = await seedExtractedDocument({
      fileName: 'status_check_doc.pdf',
      storageKey: 'userA/status_check_doc.pdf',
    });

    const resPre = await fetch(`${BASE_URL}/documents/${doc._id}/summary/status`, {
      headers: { Authorization: `Bearer ${tokenA}` },
    });
    assert.equal(resPre.status, 200);
    const dataPre = await resPre.json();
    assert.equal(dataPre.data.summaryStatus.status, 'pending');

    // Summarize
    await fetch(`${BASE_URL}/documents/${doc._id}/summarize`, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${tokenA}`,
        'Content-Type': 'application/json',
      },
    });

    const resPost = await fetch(`${BASE_URL}/documents/${doc._id}/summary/status`, {
      headers: { Authorization: `Bearer ${tokenA}` },
    });
    assert.equal(resPost.status, 200);
    const dataPost = await resPost.json();
    assert.equal(dataPost.data.summaryStatus.status, 'completed');
    assert.equal(dataPost.data.summaryStatus.coveragePercentage, 100);
  });

  it('8. POST /api/v1/documents/:docId/summary/retry re-executes and increments summaryVersion', async () => {
    const doc = await seedExtractedDocument({
      fileName: 'retry_test_doc.pdf',
      storageKey: 'userA/retry_test_doc.pdf',
    });

    // Summarize first time (version 1)
    await fetch(`${BASE_URL}/documents/${doc._id}/summarize`, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${tokenA}`,
        'Content-Type': 'application/json',
      },
    });

    const docV1 = await Document.findById(doc._id);
    assert.equal(docV1.documentSummary.summaryVersion, 1);

    // Call retry
    const retryRes = await fetch(`${BASE_URL}/documents/${doc._id}/summary/retry`, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${tokenA}`,
        'Content-Type': 'application/json',
      },
    });
    assert.equal(retryRes.status, 200);

    const docV2 = await Document.findById(doc._id);
    assert.equal(docV2.documentSummary.summaryVersion, 2);
    assert.equal(docV2.documentSummary.status, 'completed');
  });

  it('9. Deletion of document purges the .summary.json artifact from private storage', async () => {
    const doc = await seedExtractedDocument({
      fileName: 'purge_summary_doc.pdf',
      storageKey: 'userA/purge_summary_doc.pdf',
    });

    // Summarize
    await fetch(`${BASE_URL}/documents/${doc._id}/summarize`, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${tokenA}`,
        'Content-Type': 'application/json',
      },
    });

    const summaryKey = `${doc.storageKey}.summary.json`;
    assert.equal(await storageService.fileExists({ storageKey: summaryKey }), true);

    // Delete
    const delRes = await fetch(`${BASE_URL}/documents/${doc._id}`, {
      method: 'DELETE',
      headers: { Authorization: `Bearer ${tokenA}` },
    });
    assert.equal(delRes.status, 200);

    // Verify .summary.json is purged
    assert.equal(await storageService.fileExists({ storageKey: summaryKey }), false);
  });

  it('10. Distinguishes deterministic fallback with generationMode and fallbackReason in response & storage', async () => {
    const doc = await seedExtractedDocument({
      fileName: 'fallback_audit_doc.pdf',
      storageKey: 'userA/fallback_audit_doc.pdf',
    });

    // Mock AI service returning deterministic fallback
    nextAiResponse = {
      httpStatus: 200,
      body: {
        success: true,
        documentId: doc._id.toString(),
        summary: {
          documentId: doc._id.toString(),
          documentTitle: 'FIRST INFORMATION REPORT',
          documentType: 'FIR',
          documentCategory: 'CRIMINAL',
          executiveSummary: 'Deterministic synthesis: FIR No. 0124/2024 registered at Vasant Kunj.',
          detailedSummary: [],
          importantFacts: [],
          partiesInvolved: [],
          importantDates: [],
          legalProvisions: [],
          keyObligationsOrDemands: [],
          unclearOrMissingInformation: [],
          status: 'completed',
          generationMode: 'DETERMINISTIC_FALLBACK',
          coverage: {
            processedPages: 1,
            totalPages: 1,
            processedSegments: 5,
            totalSegments: 5,
            coveragePercentage: 100.0,
            unprocessedPages: [],
          },
          modelUsed: null,
          isLiveGenerated: false,
          geminiSuccess: false,
          fallbackReason: 'GEMINI_ACCESS_RESTRICTED',
          disclaimer: 'Informational legal document summary.',
          generatedAt: new Date().toISOString(),
          processingDurationMs: 45,
        },
      },
    };

    const res = await fetch(`${BASE_URL}/documents/${doc._id}/summarize`, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${tokenA}`,
        'Content-Type': 'application/json',
      },
    });

    assert.equal(res.status, 200);
    const body = await res.json();
    assert.equal(body.data.summary.generationMode, 'DETERMINISTIC_FALLBACK');
    assert.equal(body.data.summary.modelUsed, null);
    assert.equal(body.data.summary.fallbackReason, 'GEMINI_ACCESS_RESTRICTED');
    assert.equal(body.data.summaryStatus.generationMode, 'DETERMINISTIC_FALLBACK');
    assert.equal(body.data.summaryStatus.model, null);
    assert.equal(body.data.summaryStatus.fallbackReason, 'GEMINI_ACCESS_RESTRICTED');

    const updatedDoc = await Document.findById(doc._id);
    assert.equal(updatedDoc.documentSummary.generationMode, 'DETERMINISTIC_FALLBACK');
    assert.equal(updatedDoc.documentSummary.model, null);
    assert.equal(updatedDoc.documentSummary.fallbackReason, 'GEMINI_ACCESS_RESTRICTED');
  });

  it('11. Incomplete coverage results in partial summary status (never completed)', async () => {
    const doc = await seedExtractedDocument({
      fileName: 'partial_coverage_doc.pdf',
      storageKey: 'userA/partial_coverage_doc.pdf',
      pageCount: 4,
      paragraphCount: 20,
    });

    // Mock AI service returning partial summary (only 2 of 4 pages processed)
    nextAiResponse = {
      httpStatus: 200,
      body: {
        success: true,
        documentId: doc._id.toString(),
        summary: {
          documentId: doc._id.toString(),
          documentTitle: 'COMMERCIAL CONTRACT',
          documentType: 'GENERAL_CONTRACT',
          documentCategory: 'CONTRACT',
          executiveSummary: 'Partial summary of first 2 pages of contract.',
          detailedSummary: [],
          importantFacts: [],
          partiesInvolved: [],
          importantDates: [],
          legalProvisions: [],
          keyObligationsOrDemands: [],
          unclearOrMissingInformation: [],
          status: 'partial',
          generationMode: 'GEMINI',
          coverage: {
            processedPages: 2,
            totalPages: 4,
            processedSegments: 10,
            totalSegments: 20,
            coveragePercentage: 50.0,
            unprocessedPages: [3, 4],
          },
          modelUsed: 'gemini-3.8-flash',
          isLiveGenerated: true,
          geminiSuccess: true,
          fallbackReason: null,
          disclaimer: 'Informational legal document summary.',
          generatedAt: new Date().toISOString(),
          processingDurationMs: 90,
        },
      },
    };

    const res = await fetch(`${BASE_URL}/documents/${doc._id}/summarize`, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${tokenA}`,
        'Content-Type': 'application/json',
      },
    });

    assert.equal(res.status, 200);
    const body = await res.json();
    assert.equal(body.data.summary.status, 'partial');
    assert.equal(body.data.summaryStatus.status, 'partial');
    assert.equal(body.data.summaryStatus.coveragePercentage, 50.0);

    const updatedDoc = await Document.findById(doc._id);
    assert.equal(updatedDoc.documentSummary.status, 'partial');
    assert.equal(updatedDoc.documentSummary.coveragePercentage, 50.0);
  });

  it('12. Concurrency guard rejects duplicate requests while status is processing (409 Conflict)', async () => {
    const doc = await seedExtractedDocument({
      fileName: 'concurrency_doc.pdf',
      storageKey: 'userA/concurrency_doc.pdf',
    });

    doc.documentSummary = {
      status: 'processing',
      summaryVersion: 1,
    };
    await doc.save();

    const res = await fetch(`${BASE_URL}/documents/${doc._id}/summarize`, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${tokenA}`,
        'Content-Type': 'application/json',
      },
    });

    assert.equal(res.status, 409);
    const data = await res.json();
    assert.equal(data.error.code, 'SUMMARY_ALREADY_PROCESSING');
  });

  it('13. Failed AI service execution marks documentSummary status as failed (500)', async () => {
    const doc = await seedExtractedDocument({
      fileName: 'failure_doc.pdf',
      storageKey: 'userA/failure_doc.pdf',
    });

    // Mock AI service failure
    nextAiResponse = {
      httpStatus: 500,
      body: {
        detail: 'Simulated internal AI service fatal crash',
      },
    };

    const res = await fetch(`${BASE_URL}/documents/${doc._id}/summarize`, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${tokenA}`,
        'Content-Type': 'application/json',
      },
    });

    assert.equal(res.status, 500);
    const updatedDoc = await Document.findById(doc._id);
    assert.equal(updatedDoc.documentSummary.status, 'failed');
  });
});
