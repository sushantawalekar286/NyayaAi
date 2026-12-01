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

const TEST_PORT = 5088;
const AI_MOCK_PORT = 5089;
const BASE_URL = `http://localhost:${TEST_PORT}/api/v1`;
const TEST_DB_URI = 'mongodb://localhost:27017/nyaya_ai_doc_intelligence_test';
const TEST_STORAGE_DIR = path.resolve('storage/test_intelligence_storage');

let server;
let mockAiServer;
let citizenA;
let tokenA;
let citizenB;
let tokenB;

let nextAiResponse = null;
let aiRequestLog = [];

describe('Phase 8 Step 5: Document Classification & Metadata Extraction Engine', () => {
  before(async () => {
    process.env.NODE_ENV = 'test';
    process.env.JWT_SECRET = 'test-suite-super-secret-jwt-key-min-32-chars-long';
    process.env.COOKIE_SECRET = 'test-suite-cookie-secret-min-32-chars-long';
    process.env.PRIVATE_STORAGE_DIR = TEST_STORAGE_DIR;
    process.env.AI_SERVICE_URL = `http://localhost:${AI_MOCK_PORT}`;
    process.env.AI_SERVICE_SECRET = 'test-ai-internal-secret-intelligence';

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
            'test-ai-internal-secret-intelligence',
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

          // Route: POST /api/v1/internal/documents/analyze-structure
          if (req.url === '/api/v1/internal/documents/analyze-structure' && req.method === 'POST') {
            if (nextAiResponse) {
              const resp = nextAiResponse;
              nextAiResponse = null;
              res.writeHead(resp.httpStatus || 200, { 'Content-Type': 'application/json' });
              return res.end(JSON.stringify(resp.body));
            }

            const fileName = parsedBody?.fileName || 'document.pdf';
            const docId = parsedBody?.documentId || 'doc-1';
            const fLower = fileName.toLowerCase();

            // Simulate intelligent classification based on file / paragraphs
            if (fLower.includes('fir')) {
              res.writeHead(200, { 'Content-Type': 'application/json' });
              return res.end(
                JSON.stringify({
                  success: true,
                  documentId: docId,
                  classification: {
                    documentType: 'FIR',
                    documentCategory: 'CRIMINAL',
                    subcategory: 'POLICE_RECORD',
                    confidence: 0.95,
                    classificationMethod: 'RULE_BASED',
                    alternativeTypes: [],
                    reasoning: ['Document header contains First Information Report declaration', 'Contains Police Station identification'],
                    status: 'CLASSIFIED',
                  },
                  commonMetadata: {
                    documentTitle: {
                      value: 'FIRST INFORMATION REPORT',
                      confidence: 0.95,
                      source: { pageNumber: 1, paragraphIndex: 0, evidence: 'FIRST INFORMATION REPORT' },
                      extractionMethod: 'RULE_BASED',
                    },
                    caseNumber: {
                      value: '0124/2024',
                      confidence: 0.96,
                      source: { pageNumber: 1, paragraphIndex: 1, evidence: 'FIR No. 0124/2024' },
                      extractionMethod: 'RULE_BASED',
                    },
                    courtOrAuthority: {
                      value: 'Police Station Vasant Kunj',
                      confidence: 0.92,
                      source: { pageNumber: 1, paragraphIndex: 1, evidence: 'Police Station Vasant Kunj' },
                      extractionMethod: 'RULE_BASED',
                    },
                  },
                  categoryMetadata: {
                    firNumber: {
                      value: '0124/2024',
                      confidence: 0.96,
                      source: { pageNumber: 1, paragraphIndex: 1, evidence: 'FIR No. 0124/2024' },
                      extractionMethod: 'RULE_BASED',
                    },
                    policeStation: {
                      value: 'Vasant Kunj',
                      confidence: 0.93,
                      source: { pageNumber: 1, paragraphIndex: 1, evidence: 'Police Station Vasant Kunj' },
                      extractionMethod: 'RULE_BASED',
                    },
                    complainant: {
                      value: 'Ramesh Kumar',
                      confidence: 0.90,
                      source: { pageNumber: 1, paragraphIndex: 2, evidence: 'Complainant: Ramesh Kumar' },
                      extractionMethod: 'RULE_BASED',
                    },
                    accused: {
                      value: 'Suresh Verma',
                      confidence: 0.88,
                      source: { pageNumber: 1, paragraphIndex: 3, evidence: 'Accused: Suresh Verma' },
                      extractionMethod: 'RULE_BASED',
                    },
                    sectionsMentioned: {
                      value: ['Section 379 of IPC', 'Section 411 of IPC'],
                      confidence: 0.95,
                      source: { pageNumber: 1, paragraphIndex: 4, evidence: 'Section 379 of IPC, Section 411 of IPC' },
                      extractionMethod: 'RULE_BASED',
                    },
                  },
                  legalReferences: [
                    {
                      referenceText: 'Section 379 of IPC',
                      actName: 'Indian Penal Code, 1860',
                      actShortCode: 'IPC',
                      sectionNumber: '379',
                      subSection: null,
                      isHistorical: true,
                      pageNumber: 1,
                      paragraphIndex: 4,
                      confidence: 0.96,
                    },
                    {
                      referenceText: 'Section 411 of IPC',
                      actName: 'Indian Penal Code, 1860',
                      actShortCode: 'IPC',
                      sectionNumber: '411',
                      subSection: null,
                      isHistorical: true,
                      pageNumber: 1,
                      paragraphIndex: 4,
                      confidence: 0.96,
                    },
                  ],
                  processedAt: new Date().toISOString(),
                  processingDurationMs: 85,
                })
              );
            }

            if (fLower.includes('notice')) {
              res.writeHead(200, { 'Content-Type': 'application/json' });
              return res.end(
                JSON.stringify({
                  success: true,
                  documentId: docId,
                  classification: {
                    documentType: 'LEGAL_NOTICE',
                    documentCategory: 'LEGAL_NOTICE',
                    subcategory: 'PRE_LITIGATION_DEMAND',
                    confidence: 0.94,
                    classificationMethod: 'RULE_BASED',
                    alternativeTypes: [],
                    reasoning: ['Document contains Legal Notice heading', 'Contains formal pre-litigation demand'],
                    status: 'CLASSIFIED',
                  },
                  commonMetadata: {
                    documentTitle: {
                      value: 'LEGAL NOTICE FOR RECOVERY',
                      confidence: 0.94,
                      source: { pageNumber: 1, paragraphIndex: 0, evidence: 'LEGAL NOTICE FOR RECOVERY' },
                      extractionMethod: 'RULE_BASED',
                    },
                  },
                  categoryMetadata: {
                    senderName: {
                      value: 'Mr. Vikas Gupta',
                      confidence: 0.92,
                      source: { pageNumber: 1, paragraphIndex: 1, evidence: 'on behalf of our client Mr. Vikas Gupta' },
                      extractionMethod: 'RULE_BASED',
                    },
                    recipientName: {
                      value: 'Global Tech Solutions Pvt Ltd',
                      confidence: 0.90,
                      source: { pageNumber: 1, paragraphIndex: 2, evidence: 'To, Global Tech Solutions Pvt Ltd' },
                      extractionMethod: 'RULE_BASED',
                    },
                    claimedAmount: {
                      value: { amount: 450000.0, formatted: 'Rs. 4,50,000/-' },
                      confidence: 0.91,
                      source: { pageNumber: 1, paragraphIndex: 3, evidence: 'outstanding amount of Rs. 4,50,000/-' },
                      extractionMethod: 'RULE_BASED',
                    },
                    responseDeadline: {
                      value: { days: 15, text: '15 days' },
                      confidence: 0.95,
                      source: { pageNumber: 1, paragraphIndex: 4, evidence: 'within 15 days of the receipt' },
                      extractionMethod: 'RULE_BASED',
                    },
                  },
                  legalReferences: [
                    {
                      referenceText: 'Section 138 of NI Act',
                      actName: 'Negotiable Instruments Act, 1881',
                      actShortCode: 'NI_ACT',
                      sectionNumber: '138',
                      subSection: null,
                      isHistorical: false,
                      pageNumber: 1,
                      paragraphIndex: 4,
                      confidence: 0.95,
                    },
                  ],
                  processedAt: new Date().toISOString(),
                  processingDurationMs: 65,
                })
              );
            }

            // Default unknown response
            res.writeHead(200, { 'Content-Type': 'application/json' });
            return res.end(
              JSON.stringify({
                success: true,
                documentId: docId,
                classification: {
                  documentType: 'UNKNOWN',
                  documentCategory: 'UNKNOWN',
                  subcategory: 'UNIDENTIFIED',
                  confidence: 0.1,
                  classificationMethod: 'RULE_BASED',
                  alternativeTypes: [],
                  reasoning: ['Insufficient characteristic indicators'],
                  status: 'UNKNOWN',
                },
                commonMetadata: {},
                categoryMetadata: {},
                legalReferences: [],
                processedAt: new Date().toISOString(),
                processingDurationMs: 30,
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
      fullName: 'Vikram Mehta Intel',
      email: 'vikram.mehta.intel@nyaya-ai.in',
      passwordHash: passCitizen,
      role: 'Law Student',
    });

    citizenB = await User.create({
      fullName: 'Ananya Deshmukh Intel',
      email: 'ananya.deshmukh.intel@nyaya-ai.in',
      passwordHash: passCitizen,
      role: 'Law Student',
    });

    const loginResA = await fetch(`${BASE_URL}/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: 'vikram.mehta.intel@nyaya-ai.in', password: 'CitizenPass@123' }),
    });
    tokenA = (await loginResA.json()).data.accessToken;

    const loginResB = await fetch(`${BASE_URL}/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: 'ananya.deshmukh.intel@nyaya-ai.in', password: 'CitizenPass@123' }),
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
  async function seedExtractedDocument({ fileName, storageKey, format = 'PDF' }) {
    const rawBuffer = Buffer.from('PDF_SAMPLE_BINARY_CONTENT');
    await storageService.saveFile({ storageKey, buffer: rawBuffer });

    const extractionPayload = {
      format,
      fileName,
      pageCount: 1,
      paragraphCount: 5,
      extractedTextLength: 350,
      pages: [{ pageNumber: 1, text: 'Sample legal content' }],
      paragraphs: [
        { pageNumber: 1, paragraphIndex: 0, text: 'Header paragraph' },
        { pageNumber: 1, paragraphIndex: 1, text: 'Body paragraph' },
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
      documentCategory: 'OTHER',
      storageKey,
      sha256Hash: crypto.randomBytes(32).toString('hex'),
      status: 'analyzed',
      pageCount: 1,
      paragraphCount: 5,
      extractedTextLength: 350,
      processingProgress: 100,
    });

    return doc;
  }

  it('1. Rejects unauthenticated requests (401 Unauthorized)', async () => {
    const fakeId = new mongoose.Types.ObjectId().toString();

    const classifyRes = await fetch(`${BASE_URL}/documents/${fakeId}/classify`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
    });
    assert.equal(classifyRes.status, 401);

    const getClassificationRes = await fetch(`${BASE_URL}/documents/${fakeId}/classification`);
    assert.equal(getClassificationRes.status, 401);

    const getMetadataRes = await fetch(`${BASE_URL}/documents/${fakeId}/metadata`);
    assert.equal(getMetadataRes.status, 401);
  });

  it('2. Anti-IDOR Authorization Check: User B cannot classify or access User A document (403 Forbidden)', async () => {
    const docA = await seedExtractedDocument({
      fileName: 'confidential_fir_record.pdf',
      storageKey: 'userA/confidential_fir_record.pdf',
    });

    // User B attempts to classify User A's document
    const resClassify = await fetch(`${BASE_URL}/documents/${docA._id}/classify`, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${tokenB}`,
        'Content-Type': 'application/json',
      },
    });
    assert.equal(resClassify.status, 403);
    const dataClassify = await resClassify.json();
    assert.equal(dataClassify.error.code, 'FORBIDDEN');

    // User B attempts to retrieve User A's classification
    const resGetCls = await fetch(`${BASE_URL}/documents/${docA._id}/classification`, {
      headers: { Authorization: `Bearer ${tokenB}` },
    });
    assert.equal(resGetCls.status, 403);

    // User B attempts to retrieve User A's metadata
    const resGetMeta = await fetch(`${BASE_URL}/documents/${docA._id}/metadata`, {
      headers: { Authorization: `Bearer ${tokenB}` },
    });
    assert.equal(resGetMeta.status, 403);
  });

  it('3. Precondition enforcement: Reject classification if document is not yet extracted (400 DOCUMENT_NOT_EXTRACTED)', async () => {
    // Create uploaded document without .extraction.json
    const unextractedKey = 'userA/raw_unextracted_file.pdf';
    await storageService.saveFile({ storageKey: unextractedKey, buffer: Buffer.from('RAW_FILE') });

    const unextractedDoc = await Document.create({
      ownerId: citizenA._id,
      fileName: 'raw_unextracted_file.pdf',
      fileSizeBytes: 8,
      mimeType: 'application/pdf',
      documentCategory: 'OTHER',
      storageKey: unextractedKey,
      sha256Hash: 'b'.repeat(64),
      status: 'uploaded',
    });

    const res = await fetch(`${BASE_URL}/documents/${unextractedDoc._id}/classify`, {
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

  it('4. Classifies FIR document and extracts structured legal metadata with field provenance', async () => {
    const doc = await seedExtractedDocument({
      fileName: 'police_station_fir_0124.pdf',
      storageKey: 'userA/police_station_fir_0124.pdf',
    });

    const res = await fetch(`${BASE_URL}/documents/${doc._id}/classify`, {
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

    // Verify classification attributes
    const cls = result.data.classification;
    assert.equal(cls.documentType, 'FIR');
    assert.equal(cls.documentCategory, 'CRIMINAL');
    assert.equal(cls.subcategory, 'POLICE_RECORD');
    assert.equal(cls.status, 'CLASSIFIED');
    assert.ok(cls.confidence >= 0.90);

    // Verify category metadata & field-level provenance
    const catMeta = result.data.categoryMetadata;
    assert.ok(catMeta.firNumber);
    assert.equal(catMeta.firNumber.value, '0124/2024');
    assert.equal(catMeta.firNumber.source.pageNumber, 1);
    assert.equal(catMeta.firNumber.source.evidence, 'FIR No. 0124/2024');
    assert.equal(catMeta.firNumber.extractionMethod, 'RULE_BASED');

    assert.ok(catMeta.policeStation);
    assert.equal(catMeta.policeStation.value, 'Vasant Kunj');

    // Verify legal statutory references
    assert.ok(result.data.legalReferences);
    assert.equal(result.data.legalReferences.length, 2);
    assert.equal(result.data.legalReferences[0].actShortCode, 'IPC');
    assert.equal(result.data.legalReferences[0].isHistorical, true);

    // Verify MongoDB document was updated
    const updatedDoc = await Document.findById(doc._id);
    assert.equal(updatedDoc.documentIntelligence.status, 'COMPLETED');
    assert.equal(updatedDoc.documentIntelligence.documentType, 'FIR');
    assert.equal(updatedDoc.documentIntelligence.documentCategory, 'CRIMINAL');
    assert.equal(updatedDoc.documentCategory, 'FIR'); // Auto-categorized
    assert.equal(updatedDoc.documentIntelligence.hasMetadata, true);
    assert.equal(updatedDoc.documentIntelligence.hasLegalReferences, true);

    // Verify private object storage intelligence artifact exists
    const intelBuffer = await storageService.readFile({ storageKey: `${doc.storageKey}.intelligence.json` });
    assert.ok(intelBuffer && intelBuffer.length > 0);
    const intelJson = JSON.parse(intelBuffer.toString('utf-8'));
    assert.equal(intelJson.classification.documentType, 'FIR');
  });

  it('5. GET /api/v1/documents/:docId/classification retrieves persisted classification', async () => {
    const doc = await seedExtractedDocument({
      fileName: 'fir_record_to_get.pdf',
      storageKey: 'userA/fir_record_to_get.pdf',
    });

    // 1. Before classification, returns 404 CLASSIFICATION_NOT_FOUND
    const resPre = await fetch(`${BASE_URL}/documents/${doc._id}/classification`, {
      headers: { Authorization: `Bearer ${tokenA}` },
    });
    assert.equal(resPre.status, 404);
    const dataPre = await resPre.json();
    assert.equal(dataPre.error.code, 'CLASSIFICATION_NOT_FOUND');

    // 2. Classify document
    await fetch(`${BASE_URL}/documents/${doc._id}/classify`, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${tokenA}`,
        'Content-Type': 'application/json',
      },
    });

    // 3. Retrieve classification
    const resPost = await fetch(`${BASE_URL}/documents/${doc._id}/classification`, {
      headers: { Authorization: `Bearer ${tokenA}` },
    });
    assert.equal(resPost.status, 200);
    const dataPost = await resPost.json();
    assert.equal(dataPost.success, true);
    assert.equal(dataPost.data.classification.status, 'COMPLETED');
    assert.equal(dataPost.data.classification.documentType, 'FIR');
    assert.equal(dataPost.data.classification.documentCategory, 'CRIMINAL');
  });

  it('6. GET /api/v1/documents/:docId/metadata retrieves full metadata and provenance artifact', async () => {
    const doc = await seedExtractedDocument({
      fileName: 'demand_notice_recovery.pdf',
      storageKey: 'userA/demand_notice_recovery.pdf',
    });

    // Classify as Legal Notice
    await fetch(`${BASE_URL}/documents/${doc._id}/classify`, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${tokenA}`,
        'Content-Type': 'application/json',
      },
    });

    const res = await fetch(`${BASE_URL}/documents/${doc._id}/metadata`, {
      headers: { Authorization: `Bearer ${tokenA}` },
    });
    assert.equal(res.status, 200);
    const result = await res.json();
    assert.equal(result.success, true);
    assert.equal(result.data.classification.documentType, 'LEGAL_NOTICE');
    assert.equal(result.data.documentCategory, 'LEGAL_NOTICE');

    // Verify detailed notice metadata
    const cat = result.data.categoryMetadata;
    assert.equal(cat.senderName.value, 'Mr. Vikas Gupta');
    assert.equal(cat.recipientName.value, 'Global Tech Solutions Pvt Ltd');
    assert.equal(cat.claimedAmount.value.amount, 450000);
    assert.equal(cat.responseDeadline.value.days, 15);

    // Verify provenance
    assert.ok(cat.claimedAmount.source.evidence);
    assert.equal(cat.claimedAmount.source.pageNumber, 1);
  });

  it('7. Deletion of document cleans up the .intelligence.json artifact along with extraction and raw file', async () => {
    const doc = await seedExtractedDocument({
      fileName: 'doc_to_delete_with_intel.pdf',
      storageKey: 'userA/doc_to_delete_with_intel.pdf',
    });

    // Classify it first
    await fetch(`${BASE_URL}/documents/${doc._id}/classify`, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${tokenA}`,
        'Content-Type': 'application/json',
      },
    });

    const rawKey = doc.storageKey;
    const extKey = `${doc.storageKey}.extraction.json`;
    const intelKey = `${doc.storageKey}.intelligence.json`;

    // Ensure all 3 files exist in private storage
    assert.equal(await storageService.fileExists({ storageKey: rawKey }), true);
    assert.equal(await storageService.fileExists({ storageKey: extKey }), true);
    assert.equal(await storageService.fileExists({ storageKey: intelKey }), true);

    // Delete the document
    const delRes = await fetch(`${BASE_URL}/documents/${doc._id}`, {
      method: 'DELETE',
      headers: { Authorization: `Bearer ${tokenA}` },
    });
    assert.equal(delRes.status, 200);

    // Verify all 3 files deleted
    assert.equal(await storageService.fileExists({ storageKey: rawKey }), false);
    assert.equal(await storageService.fileExists({ storageKey: extKey }), false);
    assert.equal(await storageService.fileExists({ storageKey: intelKey }), false);

    // Verify Document removed from MongoDB
    const checkDb = await Document.findById(doc._id);
    assert.equal(checkDb, null);
  });

  it('8. Handles invalid document ID formats safely', async () => {
    const invalidId = 'not-a-valid-oid';

    const resClassify = await fetch(`${BASE_URL}/documents/${invalidId}/classify`, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${tokenA}`,
        'Content-Type': 'application/json',
      },
    });
    assert.equal(resClassify.status, 400);
    const dataClassify = await resClassify.json();
    assert.equal(dataClassify.error.code, 'INVALID_ID');

    const resCls = await fetch(`${BASE_URL}/documents/${invalidId}/classification`, {
      headers: { Authorization: `Bearer ${tokenA}` },
    });
    assert.equal(resCls.status, 400);

    const resMeta = await fetch(`${BASE_URL}/documents/${invalidId}/metadata`, {
      headers: { Authorization: `Bearer ${tokenA}` },
    });
    assert.equal(resMeta.status, 400);
  });
});
