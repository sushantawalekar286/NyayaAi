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
import DocumentComparison from '../src/models/DocumentComparison.js';
import storageService from '../src/services/storage.service.js';
import { MANDATORY_COMPARISON_DISCLAIMER } from '../src/controllers/documentComparison.controller.js';

const TEST_PORT = 5128;
const AI_MOCK_PORT = 5129;
const BASE_URL = `http://localhost:${TEST_PORT}/api/v1`;
const TEST_DB_URI = 'mongodb://localhost:27017/nyaya_ai_doc_comp_test';
const TEST_STORAGE_DIR = path.resolve('storage/test_doc_comp_storage');

let server;
let mockAiServer;
let citizenA;
let tokenA;
let citizenB;
let tokenB;

let nextAiResponse = null;
let aiRequestLog = [];

describe('Phase 8 Step 11: Multi-Document Comparison Engine', () => {
  before(async () => {
    process.env.NODE_ENV = 'test';
    process.env.JWT_SECRET = 'test-suite-super-secret-jwt-key-min-32-chars-long';
    process.env.COOKIE_SECRET = 'test-suite-cookie-secret-min-32-chars-long';
    process.env.PRIVATE_STORAGE_DIR = TEST_STORAGE_DIR;
    process.env.AI_SERVICE_URL = `http://localhost:${AI_MOCK_PORT}`;
    process.env.AI_SERVICE_SECRET = 'test-ai-internal-secret-comparison';

    if (mongoose.connection.readyState === 0) {
      await mongoose.connect(TEST_DB_URI, { serverSelectionTimeoutMS: 5000 });
    }

    await User.deleteMany({});
    await Document.deleteMany({});
    await DocumentComparison.deleteMany({});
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
            'test-ai-internal-secret-comparison',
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

          // Route: POST /api/v1/internal/documents/compare
          if (req.url === '/api/v1/internal/documents/compare' && req.method === 'POST') {
            if (nextAiResponse) {
              const resp = nextAiResponse;
              nextAiResponse = null;
              res.writeHead(resp.httpStatus || 200, { 'Content-Type': 'application/json' });
              return res.end(JSON.stringify(resp.body));
            }

            const docs = parsedBody?.documents || [];
            const compType = parsedBody?.comparisonType || 'GENERAL';

            const mockResult = {
              success: true,
              comparisonType: compType,
              status: 'completed',
              generationMode: 'DETERMINISTIC_FALLBACK',
              model: 'deterministic-comparator-v1',
              documents: docs.map((d) => ({
                documentId: d.documentId,
                fileName: d.fileName,
                category: d.documentCategory || 'CONTRACT',
                pageCount: d.pages?.length || 2,
              })),
              summary: `Structured legal comparison conducted across ${docs.length} uploaded files under ${compType} framework.`,
              similarities: [
                {
                  dimension: 'Parties',
                  description: 'Shared primary party: CyberEdge Real Estate LLP',
                  significance: 'IDENTITY_MATCH',
                },
              ],
              differences: [
                {
                  category: 'MODIFIED',
                  dimension: 'Financial Terms',
                  explanation: 'Monthly rent varies: Rs. 5,00,000/- vs Rs. 5,50,000/-.',
                  documentExcerpts: [
                    {
                      documentId: docs[0]?.documentId || 'doc-1',
                      fileName: docs[0]?.fileName || 'Doc1.pdf',
                      pageNumber: 2,
                      clauseNumber: 'Clause 3',
                      verbatimExcerpt: 'Clause 3. Rent: The Lessee shall pay monthly rent of Rs. 5,00,000/-.',
                      validationStatus: 'VERIFIED',
                    },
                    {
                      documentId: docs[1]?.documentId || 'doc-2',
                      fileName: docs[1]?.fileName || 'Doc2.pdf',
                      pageNumber: 2,
                      clauseNumber: 'Clause 3',
                      verbatimExcerpt: 'Clause 3. Rent: The Lessee shall pay monthly rent of Rs. 5,50,000/-.',
                      validationStatus: 'VERIFIED',
                    },
                  ],
                  significance: 'KEY_CHANGE',
                },
              ],
              partyComparison: [
                {
                  partyRole: 'Lessor',
                  documentValues: { [docs[0]?.documentId]: 'CyberEdge LLP', [docs[1]?.documentId]: 'CyberEdge LLP' },
                  matchType: 'EXACT_MATCH',
                  excerpts: [],
                },
              ],
              dateTimelineComparison: [
                {
                  eventType: 'Execution Date',
                  documentDates: { [docs[0]?.documentId]: '01/10/2023', [docs[1]?.documentId]: '01/10/2024' },
                  comparisonStatus: 'DIFFERENT_DATES',
                  excerpts: [],
                },
              ],
              financialComparison: [
                {
                  termType: 'Monthly Rent',
                  documentAmounts: { [docs[0]?.documentId]: 'Rs. 5,00,000', [docs[1]?.documentId]: 'Rs. 5,50,000' },
                  comparisonStatus: 'MODIFIED_AMOUNT',
                  isEstablishedDebt: false,
                  excerpts: [],
                },
              ],
              clauseComparison: [],
              legalReferenceComparison: [],
              missingInformation: [
                {
                  topic: 'Force Majeure',
                  status: 'NOT_LOCATED_IN_UPLOADED_DOCUMENT',
                  note: 'Force Majeure clause is present in revised agreement but not located in original upload. Absence does not establish legal omission.',
                },
              ],
              reviewObservations: [],
              coverage: {
                totalDocuments: docs.length,
                totalPages: 4,
                processedPages: 4,
                coveragePercentage: 100,
                hasArtifact: true,
              },
              disclaimer: MANDATORY_COMPARISON_DISCLAIMER,
            };

            res.writeHead(200, { 'Content-Type': 'application/json' });
            return res.end(JSON.stringify(mockResult));
          }

          res.writeHead(404, { 'Content-Type': 'application/json' });
          res.end(JSON.stringify({ detail: 'Not Found' }));
        });
      });

      mockAiServer.listen(AI_MOCK_PORT, () => {
        resolve();
      });
    });

    // 2. Start Express app on TEST_PORT
    await new Promise((resolve) => {
      server = app.listen(TEST_PORT, () => {
        resolve();
      });
    });

    // 3. Create test users & auth tokens
    const passCitizen = await User.hashPassword('CitizenPass@123');
    citizenA = await User.create({
      fullName: 'Citizen Alpha',
      email: 'citizen.alpha.comp@testnyaya.com',
      passwordHash: passCitizen,
      role: 'Law Student',
      isEmailVerified: true,
    });

    citizenB = await User.create({
      fullName: 'Citizen Beta',
      email: 'citizen.beta.comp@testnyaya.com',
      passwordHash: passCitizen,
      role: 'Law Student',
      isEmailVerified: true,
    });

    const loginResA = await fetch(`${BASE_URL}/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        email: 'citizen.alpha.comp@testnyaya.com',
        password: 'CitizenPass@123',
      }),
    });
    const dataA = await loginResA.json();
    tokenA = dataA.data?.accessToken;

    const loginResB = await fetch(`${BASE_URL}/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        email: 'citizen.beta.comp@testnyaya.com',
        password: 'CitizenPass@123',
      }),
    });
    const dataB = await loginResB.json();
    tokenB = dataB.data?.accessToken;
  });

  after(async () => {
    if (server) await new Promise((r) => server.close(r));
    if (mockAiServer) await new Promise((r) => mockAiServer.close(r));
    if (mongoose.connection.readyState !== 0) {
      await mongoose.connection.close();
    }
    await fs.promises.rm(TEST_STORAGE_DIR, { recursive: true, force: true }).catch(() => {});
  });

  // Helper to create test document
  const createTestDoc = async ({ ownerId, fileName, category = 'CONTRACT', isExtracted = true }) => {
    const storageKey = `test_comp_${Date.now()}_${Math.random().toString(36).substring(7)}.pdf`;
    await storageService.saveFile({
      storageKey,
      buffer: Buffer.from('%PDF-1.4 Mock legal document content for comparison testing'),
    });

    if (isExtracted) {
      const extractionKey = `${storageKey}.extraction.json`;
      const extractionData = {
        documentId: 'temp',
        fileName,
        pages: [{ pageNumber: 1, text: 'Sample page 1' }, { pageNumber: 2, text: 'Sample page 2' }],
        paragraphs: [
          { pageNumber: 1, text: `Agreement between Lessor and Lessee in ${fileName}.` },
          { pageNumber: 2, text: 'Clause 3. Rent: The Lessee shall pay monthly rent.' },
        ],
        segments: [],
      };
      await storageService.saveFile({
        storageKey: extractionKey,
        buffer: Buffer.from(JSON.stringify(extractionData)),
      });
    }

    const doc = await Document.create({
      ownerId,
      fileName,
      fileSizeBytes: 1024,
      mimeType: 'application/pdf',
      documentCategory: category,
      storageKey,
      pageCount: 2,
      paragraphCount: 2,
      sha256Hash: crypto.createHash('sha256').update(storageKey).digest('hex'),
      extraction: isExtracted
        ? {
            status: 'completed',
            extractedAt: new Date(),
            hasArtifact: true,
          }
        : {
            status: 'pending',
            hasArtifact: false,
          },
    });

    return doc;
  };

  it('1. Rejects unauthenticated request to create comparison with 401', async () => {
    const res = await fetch(`${BASE_URL}/documents/comparisons`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ documentIds: [] }),
    });
    assert.equal(res.status, 401);
  });

  it('2. Rejects request with fewer than 2 documents with 400 INSUFFICIENT_DOCUMENTS', async () => {
    const docA = await createTestDoc({ ownerId: citizenA._id, fileName: 'SingleDoc.pdf' });
    const res = await fetch(`${BASE_URL}/documents/comparisons`, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${tokenA}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ documentIds: [docA._id.toString()] }),
    });
    assert.equal(res.status, 400);
    const data = await res.json();
    assert.equal(data.error.code, 'INSUFFICIENT_DOCUMENTS');
  });

  it('3. Rejects request with more than 5 documents with 400 MAX_DOCUMENTS_EXCEEDED', async () => {
    const docs = [];
    for (let i = 0; i < 6; i++) {
      docs.push(await createTestDoc({ ownerId: citizenA._id, fileName: `Doc_${i}.pdf` }));
    }
    const res = await fetch(`${BASE_URL}/documents/comparisons`, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${tokenA}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ documentIds: docs.map((d) => d._id.toString()) }),
    });
    assert.equal(res.status, 400);
    const data = await res.json();
    assert.equal(data.error.code, 'MAX_DOCUMENTS_EXCEEDED');
  });

  it('4. Rejects invalid document ID format with 400 INVALID_ID', async () => {
    const docA = await createTestDoc({ ownerId: citizenA._id, fileName: 'ValidDoc.pdf' });
    const res = await fetch(`${BASE_URL}/documents/comparisons`, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${tokenA}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ documentIds: [docA._id.toString(), 'invalid-id'] }),
    });
    assert.equal(res.status, 400);
    const data = await res.json();
    assert.equal(data.error.code, 'INVALID_ID');
  });

  it('5. Rejects non-existent document ID with 404 DOCUMENT_NOT_FOUND', async () => {
    const docA = await createTestDoc({ ownerId: citizenA._id, fileName: 'DocA.pdf' });
    const fakeId = new mongoose.Types.ObjectId();
    const res = await fetch(`${BASE_URL}/documents/comparisons`, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${tokenA}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ documentIds: [docA._id.toString(), fakeId.toString()] }),
    });
    assert.equal(res.status, 404);
    const data = await res.json();
    assert.equal(data.error.code, 'DOCUMENT_NOT_FOUND');
  });

  it('6. Anti-IDOR: Rejects comparison containing another user document with 403 FORBIDDEN', async () => {
    const docA = await createTestDoc({ ownerId: citizenA._id, fileName: 'DocA_UserA.pdf' });
    const docB = await createTestDoc({ ownerId: citizenB._id, fileName: 'DocB_UserB.pdf' });

    const res = await fetch(`${BASE_URL}/documents/comparisons`, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${tokenA}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ documentIds: [docA._id.toString(), docB._id.toString()] }),
    });
    assert.equal(res.status, 403);
    const data = await res.json();
    assert.equal(data.error.code, 'FORBIDDEN');
  });

  it('7. Rejects comparison if any document is unextracted with 400 DOCUMENT_NOT_EXTRACTED', async () => {
    const docA = await createTestDoc({ ownerId: citizenA._id, fileName: 'ExtractedDoc.pdf', isExtracted: true });
    const docUnext = await createTestDoc({ ownerId: citizenA._id, fileName: 'UnextDoc.pdf', isExtracted: false });

    const res = await fetch(`${BASE_URL}/documents/comparisons`, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${tokenA}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ documentIds: [docA._id.toString(), docUnext._id.toString()] }),
    });
    assert.equal(res.status, 400);
    const data = await res.json();
    assert.equal(data.error.code, 'DOCUMENT_NOT_EXTRACTED');
  });

  it('8. Rejects incompatible comparison type with 422 DOCUMENT_TYPE_NOT_SUPPORTED', async () => {
    const firDoc1 = await createTestDoc({ ownerId: citizenA._id, fileName: 'FIR_1.pdf', category: 'FIR' });
    const firDoc2 = await createTestDoc({ ownerId: citizenA._id, fileName: 'FIR_2.pdf', category: 'FIR' });

    // Requesting CONTRACT comparison on FIR documents
    const res = await fetch(`${BASE_URL}/documents/comparisons`, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${tokenA}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        comparisonType: 'CONTRACT',
        documentIds: [firDoc1._id.toString(), firDoc2._id.toString()],
      }),
    });
    assert.equal(res.status, 422);
    const data = await res.json();
    assert.equal(data.error.code, 'DOCUMENT_TYPE_NOT_SUPPORTED');
  });

  let createdComparisonId = null;

  it('9. Successfully creates multi-document comparison, saves private artifact, returns 201', async () => {
    const doc1 = await createTestDoc({ ownerId: citizenA._id, fileName: 'Lease_2023.pdf', category: 'CONTRACT' });
    const doc2 = await createTestDoc({ ownerId: citizenA._id, fileName: 'Lease_2024.pdf', category: 'CONTRACT' });

    const res = await fetch(`${BASE_URL}/documents/comparisons`, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${tokenA}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        comparisonType: 'CONTRACT',
        documentIds: [doc1._id.toString(), doc2._id.toString()],
        title: 'Lease 2023 vs Lease 2024 Comparison',
      }),
    });
    assert.equal(res.status, 201);
    const data = await res.json();
    assert.equal(data.success, true);
    assert.equal(data.data.comparison.status, 'completed');
    assert.equal(data.data.comparison.comparisonType, 'CONTRACT');
    assert.ok(data.data.result);
    assert.equal(data.data.disclaimer, MANDATORY_COMPARISON_DISCLAIMER);

    createdComparisonId = data.data.comparison._id;

    // Verify artifact saved in storage
    const storageKey = data.data.comparison.storageKey;
    const artifactBuffer = await storageService.readFile({ storageKey: `${storageKey}.comparison.json` });
    assert.ok(artifactBuffer && artifactBuffer.length > 0);
  });

  it('10. Lists active comparisons for authenticated user with 200', async () => {
    const res = await fetch(`${BASE_URL}/documents/comparisons`, {
      method: 'GET',
      headers: {
        Authorization: `Bearer ${tokenA}`,
      },
    });
    assert.equal(res.status, 200);
    const data = await res.json();
    assert.equal(data.success, true);
    assert.ok(data.count >= 1);
  });

  it('11. Anti-IDOR: Law Student B cannot retrieve Law Student A comparison with 403 FORBIDDEN', async () => {
    const res = await fetch(`${BASE_URL}/documents/comparisons/${createdComparisonId}`, {
      method: 'GET',
      headers: {
        Authorization: `Bearer ${tokenB}`,
      },
    });
    assert.equal(res.status, 403);
    const data = await res.json();
    assert.equal(data.error.code, 'FORBIDDEN');
  });

  it('12. Retrieves full comparison and artifact for owner with 200', async () => {
    const res = await fetch(`${BASE_URL}/documents/comparisons/${createdComparisonId}`, {
      method: 'GET',
      headers: {
        Authorization: `Bearer ${tokenA}`,
      },
    });
    assert.equal(res.status, 200);
    const data = await res.json();
    assert.equal(data.success, true);
    assert.equal(data.data.comparison._id, createdComparisonId);
    assert.ok(data.data.result.differences.length > 0);
  });

  it('13. Retrieves comparison status and coverage via GET /status with 200', async () => {
    const res = await fetch(`${BASE_URL}/documents/comparisons/${createdComparisonId}/status`, {
      method: 'GET',
      headers: {
        Authorization: `Bearer ${tokenA}`,
      },
    });
    assert.equal(res.status, 200);
    const data = await res.json();
    assert.equal(data.success, true);
    assert.equal(data.data.status, 'completed');
    assert.equal(data.data.coverage.totalDocuments, 2);
  });

  it('14. Retries comparison and increments comparisonVersion with 200', async () => {
    const res = await fetch(`${BASE_URL}/documents/comparisons/${createdComparisonId}/retry`, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${tokenA}`,
      },
    });
    assert.equal(res.status, 200);
    const data = await res.json();
    assert.equal(data.success, true);
    assert.equal(data.data.comparison.comparisonVersion, 2);
  });

  it('15. Concurrency guard rejects retry if already processing with 409', async () => {
    const comp = await DocumentComparison.findById(createdComparisonId);
    comp.status = 'processing';
    await comp.save();

    const res = await fetch(`${BASE_URL}/documents/comparisons/${createdComparisonId}/retry`, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${tokenA}`,
      },
    });
    assert.equal(res.status, 409);
    const data = await res.json();
    assert.equal(data.error.code, 'COMPARISON_ALREADY_IN_PROGRESS');

    // Restore status
    comp.status = 'completed';
    await comp.save();
  });

  it('16. Anti-IDOR: Law Student B cannot delete Law Student A comparison with 403', async () => {
    const res = await fetch(`${BASE_URL}/documents/comparisons/${createdComparisonId}`, {
      method: 'DELETE',
      headers: {
        Authorization: `Bearer ${tokenB}`,
      },
    });
    assert.equal(res.status, 403);
  });

  it('17. Deletes comparison and cleans up storage artifact with 200', async () => {
    const comp = await DocumentComparison.findById(createdComparisonId);
    const storageKey = comp.storageKey;

    const res = await fetch(`${BASE_URL}/documents/comparisons/${createdComparisonId}`, {
      method: 'DELETE',
      headers: {
        Authorization: `Bearer ${tokenA}`,
      },
    });
    assert.equal(res.status, 200);
    const data = await res.json();
    assert.equal(data.success, true);

    // Verify DB deleted
    const checkDb = await DocumentComparison.findById(createdComparisonId);
    assert.equal(checkDb, null);

    // Verify storage file deleted
    let fileStillExists = false;
    try {
      await storageService.readFile({ storageKey: `${storageKey}.comparison.json` });
      fileStillExists = true;
    } catch {
      fileStillExists = false;
    }
    assert.equal(fileStillExists, false);
  });
});
