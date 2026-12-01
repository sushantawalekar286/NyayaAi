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

const TEST_PORT = 5094;
const AI_MOCK_PORT = 5095;
const BASE_URL = `http://localhost:${TEST_PORT}/api/v1`;
const TEST_DB_URI = 'mongodb://localhost:27017/nyaya_ai_doc_fir_test';
const TEST_STORAGE_DIR = path.resolve('storage/test_fir_storage');

let server;
let mockAiServer;
let citizenA;
let tokenA;
let citizenB;
let tokenB;

let nextAiResponse = null;
let aiRequestLog = [];

describe('Phase 8 Step 7: FIR Deep Analysis Engine', () => {
  before(async () => {
    process.env.NODE_ENV = 'test';
    process.env.JWT_SECRET = 'test-suite-super-secret-jwt-key-min-32-chars-long';
    process.env.COOKIE_SECRET = 'test-suite-cookie-secret-min-32-chars-long';
    process.env.PRIVATE_STORAGE_DIR = TEST_STORAGE_DIR;
    process.env.AI_SERVICE_URL = `http://localhost:${AI_MOCK_PORT}`;
    process.env.AI_SERVICE_SECRET = 'test-ai-internal-secret-fir';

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
            'test-ai-internal-secret-fir',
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

          // Route: POST /api/v1/internal/documents/fir-analysis
          if (req.url === '/api/v1/internal/documents/fir-analysis' && req.method === 'POST') {
            if (nextAiResponse) {
              const resp = nextAiResponse;
              nextAiResponse = null;
              res.writeHead(resp.httpStatus || 200, { 'Content-Type': 'application/json' });
              return res.end(JSON.stringify(resp.body));
            }

            const docId = parsedBody?.documentId || 'doc-1';
            const classification = parsedBody?.classification || {};
            const docType = (classification.documentType || 'FIR').toUpperCase();

            // Validate unsupported document type if explicitly contract
            if (['CONTRACT', 'LEASE_AGREEMENT', 'AGREEMENT'].includes(docType)) {
              res.writeHead(422, { 'Content-Type': 'application/json' });
              return res.end(
                JSON.stringify({
                  detail: 'DOCUMENT_TYPE_NOT_SUPPORTED: Only FIRs and Police Complaints are eligible for FIR Deep Analysis.',
                })
              );
            }

            res.writeHead(200, { 'Content-Type': 'application/json' });
            return res.end(
              JSON.stringify({
                success: true,
                documentId: docId,
                analysis: {
                  documentId: docId,
                  status: 'completed',
                  generationMode: 'DETERMINISTIC_FALLBACK',
                  modelUsed: 'deterministic-fir-pipeline-v1',
                  fallbackReason: 'SANDBOXED_TEST_MODE',
                  isLiveGenerated: false,
                  geminiSuccess: false,
                  firIdentification: {
                    firNumber: '102/2024',
                    registrationDate: '2024-05-10',
                    registrationTime: '14:30',
                    policeStation: 'Vasant Kunj North',
                    district: 'South West',
                    state: 'Delhi',
                    investigatingOfficer: 'SI Rajesh Kumar',
                    incidentDate: '2024-05-09',
                    incidentTime: '21:00',
                    incidentLocation: 'Near Vasant Kunj Sector C Market',
                    policeJurisdiction: 'Vasant Kunj PS',
                    documentLanguage: 'English',
                    sourceCoordinates: {
                      firNumber: {
                        pageNumber: 1,
                        paragraphIndex: 0,
                        evidence: 'FIR No. 102/2024',
                        validationStatus: 'SUPPORTED',
                      },
                    },
                  },
                  peopleInvolved: [
                    {
                      name: 'Amit Sharma',
                      role: 'COMPLAINANT',
                      identifyingInfo: 'Resident of Flat 42, Vasant Kunj',
                      relationshipToCase: 'Victim and Informant',
                      isAccusedProvenGuilty: false,
                      confidence: 0.95,
                      validationStatus: 'SUPPORTED',
                      source: {
                        pageNumber: 1,
                        paragraphIndex: 1,
                        evidence: 'Complainant: Amit Sharma, R/o Flat 42, Vasant Kunj',
                        validationStatus: 'SUPPORTED',
                      },
                    },
                    {
                      name: 'Vikram Singh',
                      role: 'ACCUSED',
                      identifyingInfo: 'Known associate of complainant',
                      relationshipToCase: 'Named Accused',
                      isAccusedProvenGuilty: false,
                      confidence: 0.92,
                      validationStatus: 'SUPPORTED',
                      source: {
                        pageNumber: 1,
                        paragraphIndex: 2,
                        evidence: 'Accused named Vikram Singh allegedly assaulted the complainant',
                        validationStatus: 'SUPPORTED',
                      },
                    },
                  ],
                  allegations: [
                    {
                      allegationId: 'alg-1',
                      description: 'Allegation of physical assault and theft of mobile phone.',
                      allegationType: 'THEFT_AND_ASSAULT',
                      accusedMentioned: ['Vikram Singh'],
                      injuriesReported: 'Laceration on right forehead',
                      propertyAffected: 'Apple iPhone 14 Pro',
                      motiveStated: 'Prior personal dispute',
                      isProvenFact: false,
                      confidence: 0.94,
                      validationStatus: 'SUPPORTED',
                      source: {
                        pageNumber: 1,
                        paragraphIndex: 2,
                        evidence: 'snatched mobile phone and caused injuries to forehead',
                        validationStatus: 'SUPPORTED',
                      },
                    },
                  ],
                  timeline: [
                    {
                      eventId: 'evt-1',
                      dateText: '09/05/2024',
                      normalizedDate: '2024-05-09',
                      timeText: '21:00 hours',
                      eventDescription: 'Complainant was intercepted near Sector C market',
                      eventCategory: 'INCIDENT',
                      source: {
                        pageNumber: 1,
                        paragraphIndex: 2,
                        evidence: 'On 09/05/2024 at around 21:00 hours complainant was intercepted',
                        validationStatus: 'SUPPORTED',
                      },
                      validationStatus: 'SUPPORTED',
                    },
                    {
                      eventId: 'evt-2',
                      dateText: '10/05/2024',
                      normalizedDate: '2024-05-10',
                      timeText: '14:30 hours',
                      eventDescription: 'FIR registered at Police Station Vasant Kunj',
                      eventCategory: 'FIR_REGISTRATION',
                      source: {
                        pageNumber: 1,
                        paragraphIndex: 0,
                        evidence: 'Registered on 10/05/2024 at 14:30 hours',
                        validationStatus: 'SUPPORTED',
                      },
                      validationStatus: 'SUPPORTED',
                    },
                  ],
                  witnesses: [
                    {
                      name: 'Sunil Verma',
                      witnessType: 'EYEWITNESS',
                      identifyingInfo: 'Security guard at Sector C market',
                      attributedStatement: 'Stated he saw altercation between two persons',
                      confidence: 0.88,
                      validationStatus: 'SUPPORTED',
                      source: {
                        pageNumber: 1,
                        paragraphIndex: 3,
                        evidence: 'Eyewitness Sunil Verma guard on duty noticed the brawl',
                        validationStatus: 'SUPPORTED',
                      },
                    },
                  ],
                  evidenceAndMaterials: [
                    {
                      evidenceType: 'CCTV_FOOTAGE',
                      description: 'CCTV footage of market gate camera 3',
                      statusAsStated: 'REPORTEDLY_COLLECTED',
                      associatedAuthority: 'Investigating Officer SI Rajesh Kumar',
                      source: {
                        pageNumber: 1,
                        paragraphIndex: 4,
                        evidence: 'CCTV footage of camera 3 collected by IO',
                        validationStatus: 'SUPPORTED',
                      },
                      validationStatus: 'SUPPORTED',
                    },
                  ],
                  legalProvisions: [
                    {
                      statute: 'Indian Penal Code',
                      statuteShortCode: 'IPC',
                      sectionNumber: '379',
                      sectionTitle: 'Punishment for theft',
                      bailableStatus: 'NON_BAILABLE',
                      cognizableStatus: 'COGNIZABLE',
                      compoundableStatus: 'NON_COMPOUNDABLE',
                      isHistorical: true,
                      modernSuccessor: 'Section 303(2) BNS',
                      source: {
                        pageNumber: 1,
                        paragraphIndex: 0,
                        evidence: 'U/s 379 IPC',
                        validationStatus: 'SUPPORTED',
                      },
                    },
                  ],
                  investigationDetails: [
                    {
                      detailId: 'inv-1',
                      actionTaken: 'Spot inspection conducted and rough site map prepared',
                      investigatingOfficer: 'SI Rajesh Kumar',
                      status: 'COMPLETED',
                      source: {
                        pageNumber: 1,
                        paragraphIndex: 4,
                        evidence: 'IO conducted spot inspection and prepared rough site plan',
                        validationStatus: 'SUPPORTED',
                      },
                    },
                  ],
                  completenessAnalysis: [
                    {
                      element: 'FIR_NUMBER',
                      status: 'PRESENT',
                      notes: 'FIR No. 102/2024 recorded.',
                      source: { pageNumber: 1, paragraphIndex: 0, evidence: 'FIR No. 102/2024', validationStatus: 'SUPPORTED' },
                    },
                    {
                      element: 'DATE_TIME_INCIDENT',
                      status: 'PRESENT',
                      notes: 'Incident date 09/05/2024 and time 21:00 stated.',
                      source: { pageNumber: 1, paragraphIndex: 2, evidence: 'On 09/05/2024 at around 21:00 hours', validationStatus: 'SUPPORTED' },
                    },
                  ],
                  potentialInconsistencies: [],
                  coverage: {
                    processedPages: 1,
                    totalPages: 1,
                    processedParagraphs: 5,
                    totalParagraphs: 5,
                    processedSegments: 1,
                    totalSegments: 1,
                    coveragePercentage: 100,
                  },
                },
              })
            );
          }

          res.writeHead(404, { 'Content-Type': 'application/json' });
          res.end(JSON.stringify({ error: 'Not found' }));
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
      fullName: 'Citizen Alice',
      email: 'alice.fir@nyaya.ai',
      passwordHash: passCitizen,
      role: 'Law Student',
      isEmailVerified: true,
    });

    citizenB = await User.create({
      fullName: 'Citizen Bob',
      email: 'bob.fir@nyaya.ai',
      passwordHash: passCitizen,
      role: 'Law Student',
      isEmailVerified: true,
    });

    const loginResA = await fetch(`${BASE_URL}/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: 'alice.fir@nyaya.ai', password: 'CitizenPass@123' }),
    });
    tokenA = (await loginResA.json()).data.accessToken;

    const loginResB = await fetch(`${BASE_URL}/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: 'bob.fir@nyaya.ai', password: 'CitizenPass@123' }),
    });
    tokenB = (await loginResB.json()).data.accessToken;
  });

  after(async () => {
    if (server) await new Promise((res) => server.close(res));
    if (mockAiServer) await new Promise((res) => mockAiServer.close(res));
    await mongoose.connection.close();
    await fs.promises.rm(TEST_STORAGE_DIR, { recursive: true, force: true }).catch(() => {});
  });

  // Helper to create a test document record
  const createTestDoc = async ({
    ownerId,
    fileName = 'sample-fir.pdf',
    category = 'OTHER',
    pageCount = 1,
    isScanned = false,
    ocrStatus = 'NOT_REQUIRED',
    paragraphs = [
      'FIR No. 102/2024 at Police Station Vasant Kunj North u/s 379 IPC.',
      'Complainant: Amit Sharma, R/o Flat 42, Vasant Kunj.',
      'Accused named Vikram Singh allegedly assaulted the complainant and snatched mobile phone.',
      'Eyewitness Sunil Verma guard on duty noticed the brawl.',
      'IO conducted spot inspection and CCTV footage of camera 3 collected by IO.',
    ],
  }) => {
    const rawBuffer = Buffer.from('FIR mock content payload');
    const storageKey = `test_fir_${Date.now()}_${Math.random().toString(36).substring(7)}.pdf`;
    await storageService.saveFile({ storageKey, buffer: rawBuffer });

    const doc = await Document.create({
      ownerId,
      fileName,
      originalName: fileName,
      fileSizeBytes: rawBuffer.length,
      mimeType: 'application/pdf',
      sha256Hash: crypto.randomBytes(32).toString('hex'),
      storageKey,
      documentCategory: category,
      pageCount,
      isScanned,
      ocrStatus,
      status: 'uploaded',
    });

    // Write extraction artifact
    const extractionKey = `${storageKey}.extraction.json`;
    const extractionPayload = {
      documentId: doc._id.toString(),
      fileName,
      format: 'PDF',
      totalPages: pageCount,
      totalParagraphs: paragraphs.length,
      paragraphs: paragraphs.map((text, idx) => ({
        paragraphIndex: idx,
        pageNumber: 1,
        text,
      })),
      pages: [{ pageNumber: 1, text: paragraphs.join('\n') }],
      segments: [{ segmentIndex: 0, text: paragraphs.join('\n'), pageNumber: 1 }],
      tables: [],
    };
    await storageService.saveFile({
      storageKey: extractionKey,
      buffer: Buffer.from(JSON.stringify(extractionPayload)),
    });

    return doc;
  };

  it('1. Rejects unauthenticated request with 401', async () => {
    const dummyId = new mongoose.Types.ObjectId();
    const res = await fetch(`${BASE_URL}/documents/${dummyId}/fir-analysis`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({}),
    });

    assert.equal(res.status, 401);
  });

  it('2. Enforces Anti-IDOR: Law Student B cannot trigger FIR analysis on Law Student A document', async () => {
    const docA = await createTestDoc({ ownerId: citizenA._id });

    const res = await fetch(`${BASE_URL}/documents/${docA._id}/fir-analysis`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${tokenB}`,
      },
      body: JSON.stringify({}),
    });

    assert.equal(res.status, 403);
    const body = await res.json();
    assert.equal(body.success, false);
    assert.equal(body.error.code, 'FORBIDDEN');
  });

  it('3. Rejects request if document has not been extracted first (400 DOCUMENT_NOT_EXTRACTED)', async () => {
    const doc = await createTestDoc({ ownerId: citizenA._id });

    // Delete the extraction artifact to test precondition check
    await storageService.deleteFile({ storageKey: `${doc.storageKey}.extraction.json` });

    const res = await fetch(`${BASE_URL}/documents/${doc._id}/fir-analysis`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${tokenA}`,
      },
      body: JSON.stringify({}),
    });

    assert.equal(res.status, 400);
    const body = await res.json();
    assert.equal(body.success, false);
    assert.equal(body.error.code, 'DOCUMENT_NOT_EXTRACTED');
  });

  it('4. Rejects scanned PDF without completed OCR with 422 SCANNED_DOCUMENT_REQUIRES_OCR', async () => {
    const doc = await createTestDoc({
      ownerId: citizenA._id,
      isScanned: true,
      ocrStatus: 'PENDING',
    });

    const res = await fetch(`${BASE_URL}/documents/${doc._id}/fir-analysis`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${tokenA}`,
      },
      body: JSON.stringify({}),
    });

    assert.equal(res.status, 422);
    const body = await res.json();
    assert.equal(body.success, false);
    assert.equal(body.error.code, 'SCANNED_DOCUMENT_REQUIRES_OCR');
  });

  it('5. Rejects unsupported document type (e.g. Lease Agreement) with 422 DOCUMENT_TYPE_NOT_SUPPORTED', async () => {
    const doc = await createTestDoc({
      ownerId: citizenA._id,
      fileName: 'commercial-lease.pdf',
      category: 'CONTRACT',
      paragraphs: [
        'LEASE AGREEMENT entered into between Landlord and Tenant.',
        'The tenant agrees to pay monthly rent of INR 50,000.',
        'Security deposit shall be refunded upon termination.',
      ],
    });

    // Write intelligence artifact marking it as CONTRACT
    const intelKey = `${doc.storageKey}.intelligence.json`;
    await storageService.saveFile({
      storageKey: intelKey,
      buffer: Buffer.from(
        JSON.stringify({
          classification: {
            documentType: 'LEASE_AGREEMENT',
            documentCategory: 'CONTRACT',
            confidence: 0.98,
          },
        })
      ),
    });

    const res = await fetch(`${BASE_URL}/documents/${doc._id}/fir-analysis`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${tokenA}`,
      },
      body: JSON.stringify({}),
    });

    assert.equal(res.status, 422);
    const body = await res.json();
    assert.equal(body.success, false);
    assert.equal(body.error.code, 'DOCUMENT_TYPE_NOT_SUPPORTED');
  });

  it('6. Rejects concurrent duplicate analysis with 409 FIR_ANALYSIS_ALREADY_IN_PROGRESS', async () => {
    const doc = await createTestDoc({ ownerId: citizenA._id });

    // Artificially put doc into processing state
    doc.firAnalysis = {
      status: 'processing',
      generatedAt: new Date(),
    };
    await doc.save();

    const res = await fetch(`${BASE_URL}/documents/${doc._id}/fir-analysis`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${tokenA}`,
      },
      body: JSON.stringify({}),
    });

    assert.equal(res.status, 409);
    const body = await res.json();
    assert.equal(body.success, false);
    assert.equal(body.error.code, 'FIR_ANALYSIS_ALREADY_IN_PROGRESS');
  });

  it('7. Successfully analyzes FIR, returns structured analysis, and updates Document record', async () => {
    const doc = await createTestDoc({ ownerId: citizenA._id });

    const res = await fetch(`${BASE_URL}/documents/${doc._id}/fir-analysis`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${tokenA}`,
      },
      body: JSON.stringify({}),
    });

    assert.equal(res.status, 200);
    const body = await res.json();
    assert.equal(body.success, true);
    assert.ok(body.data.firAnalysis);
    assert.equal(body.data.firAnalysis.status, 'completed');
    assert.equal(body.data.firAnalysis.firIdentification.firNumber, '102/2024');

    // Verify presumption of innocence
    const accused = body.data.firAnalysis.peopleInvolved.find((p) => p.role === 'ACCUSED');
    assert.ok(accused);
    assert.equal(accused.isAccusedProvenGuilty, false);

    // Verify allegation is marked as non-proven
    const allegation = body.data.firAnalysis.allegations[0];
    assert.ok(allegation);
    assert.equal(allegation.isProvenFact, false);

    // Verify statutory temporal rigor: IPC 379 is historical
    const prov = body.data.firAnalysis.legalProvisions[0];
    assert.ok(prov);
    assert.equal(prov.isHistorical, true);
    assert.equal(prov.modernSuccessor, 'Section 303(2) BNS');

    // Verify Document model updated in database
    const updatedDoc = await Document.findById(doc._id);
    assert.equal(updatedDoc.firAnalysis.status, 'completed');
    assert.equal(updatedDoc.firAnalysis.generationMode, 'DETERMINISTIC_FALLBACK');
    assert.equal(updatedDoc.firAnalysis.hasArtifact, true);
    assert.equal(updatedDoc.firAnalysis.coveragePercentage, 100);
    assert.equal(updatedDoc.status, 'analyzed');

    // Verify artifact saved in storage
    const artifactBuffer = await storageService.readFile({
      storageKey: `${doc.storageKey}.fir-analysis.json`,
    });
    assert.ok(artifactBuffer);
    const savedData = JSON.parse(artifactBuffer.toString('utf-8'));
    assert.equal(savedData.firIdentification.firNumber, '102/2024');
  });

  it('8. Retrieves persisted FIR analysis artifact via GET /:docId/fir-analysis', async () => {
    const doc = await createTestDoc({ ownerId: citizenA._id });

    // Trigger analysis
    await fetch(`${BASE_URL}/documents/${doc._id}/fir-analysis`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${tokenA}`,
      },
      body: JSON.stringify({}),
    });

    // Retrieve analysis
    const res = await fetch(`${BASE_URL}/documents/${doc._id}/fir-analysis`, {
      method: 'GET',
      headers: {
        Authorization: `Bearer ${tokenA}`,
      },
    });

    assert.equal(res.status, 200);
    const body = await res.json();
    assert.equal(body.success, true);
    assert.equal(body.data.firAnalysis.firIdentification.firNumber, '102/2024');
    assert.equal(body.data.firAnalysisStatus.status, 'completed');

    // Anti-IDOR check on GET
    const idorRes = await fetch(`${BASE_URL}/documents/${doc._id}/fir-analysis`, {
      method: 'GET',
      headers: {
        Authorization: `Bearer ${tokenB}`,
      },
    });
    assert.equal(idorRes.status, 403);
  });

  it('9. Returns 404 FIR_ANALYSIS_NOT_FOUND when analysis has not been generated', async () => {
    const doc = await createTestDoc({ ownerId: citizenA._id });

    const res = await fetch(`${BASE_URL}/documents/${doc._id}/fir-analysis`, {
      method: 'GET',
      headers: {
        Authorization: `Bearer ${tokenA}`,
      },
    });

    assert.equal(res.status, 404);
    const body = await res.json();
    assert.equal(body.success, false);
    assert.equal(body.error.code, 'FIR_ANALYSIS_NOT_FOUND');
  });

  it('10. Retrieves lightweight FIR analysis status via GET /:docId/fir-analysis/status', async () => {
    const doc = await createTestDoc({ ownerId: citizenA._id });

    const resBefore = await fetch(`${BASE_URL}/documents/${doc._id}/fir-analysis/status`, {
      method: 'GET',
      headers: {
        Authorization: `Bearer ${tokenA}`,
      },
    });

    assert.equal(resBefore.status, 200);
    const bodyBefore = await resBefore.json();
    assert.equal(bodyBefore.data.firAnalysisStatus.status, 'pending');

    // Run analysis
    await fetch(`${BASE_URL}/documents/${doc._id}/fir-analysis`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${tokenA}`,
      },
      body: JSON.stringify({}),
    });

    const resAfter = await fetch(`${BASE_URL}/documents/${doc._id}/fir-analysis/status`, {
      method: 'GET',
      headers: {
        Authorization: `Bearer ${tokenA}`,
      },
    });

    assert.equal(resAfter.status, 200);
    const bodyAfter = await resAfter.json();
    assert.equal(bodyAfter.data.firAnalysisStatus.status, 'completed');
    assert.equal(bodyAfter.data.firAnalysisStatus.coveragePercentage, 100);
  });

  it('11. Retries FIR analysis, incrementing analysisVersion', async () => {
    const doc = await createTestDoc({ ownerId: citizenA._id });

    // Initial analysis
    await fetch(`${BASE_URL}/documents/${doc._id}/fir-analysis`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${tokenA}`,
      },
      body: JSON.stringify({}),
    });

    const docBefore = await Document.findById(doc._id);
    assert.equal(docBefore.firAnalysis.analysisVersion, 1);

    // Trigger retry
    const retryRes = await fetch(`${BASE_URL}/documents/${doc._id}/fir-analysis/retry`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${tokenA}`,
      },
      body: JSON.stringify({}),
    });

    assert.equal(retryRes.status, 200);
    const retryBody = await retryRes.json();
    assert.equal(retryBody.success, true);
    assert.equal(retryBody.data.firAnalysisStatus.analysisVersion, 2);

    const docAfter = await Document.findById(doc._id);
    assert.equal(docAfter.firAnalysis.analysisVersion, 2);
  });

  it('12. Marks status as partial when coverage is incomplete', async () => {
    const doc = await createTestDoc({ ownerId: citizenA._id, pageCount: 3 });

    nextAiResponse = {
      httpStatus: 200,
      body: {
        success: true,
        documentId: doc._id.toString(),
        analysis: {
          documentId: doc._id.toString(),
          status: 'partial',
          generationMode: 'DETERMINISTIC_FALLBACK',
          modelUsed: 'deterministic-fir-pipeline-v1',
          firIdentification: {
            firNumber: '102/2024',
          },
          peopleInvolved: [],
          allegations: [],
          timeline: [],
          witnesses: [],
          evidenceAndMaterials: [],
          legalProvisions: [],
          investigationDetails: [],
          completenessAnalysis: [],
          potentialInconsistencies: [],
          coverage: {
            processedPages: 2,
            totalPages: 3,
            processedParagraphs: 2,
            totalParagraphs: 5,
            processedSegments: 1,
            totalSegments: 2,
            coveragePercentage: 66.6,
          },
        },
      },
    };

    const res = await fetch(`${BASE_URL}/documents/${doc._id}/fir-analysis`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${tokenA}`,
      },
      body: JSON.stringify({}),
    });

    assert.equal(res.status, 200);
    const body = await res.json();
    assert.equal(body.data.firAnalysis.status, 'partial');
    assert.equal(body.data.firAnalysisStatus.status, 'partial');
    assert.equal(body.data.firAnalysisStatus.processedPageCount, 2);
    assert.equal(body.data.firAnalysisStatus.totalPageCount, 3);
  });

  it('13. Cleans up FIR analysis artifact when document is deleted', async () => {
    const doc = await createTestDoc({ ownerId: citizenA._id });

    // Run analysis
    await fetch(`${BASE_URL}/documents/${doc._id}/fir-analysis`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${tokenA}`,
      },
      body: JSON.stringify({}),
    });

    const firKey = `${doc.storageKey}.fir-analysis.json`;
    const existsBefore = await storageService.fileExists({ storageKey: firKey });
    assert.equal(existsBefore, true);

    // Delete document
    const delRes = await fetch(`${BASE_URL}/documents/${doc._id}`, {
      method: 'DELETE',
      headers: {
        Authorization: `Bearer ${tokenA}`,
      },
    });

    assert.equal(delRes.status, 200);

    const existsAfter = await storageService.fileExists({ storageKey: firKey });
    assert.equal(existsAfter, false);
  });
});
