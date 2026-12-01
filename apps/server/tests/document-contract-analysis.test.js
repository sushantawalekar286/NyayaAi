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
import { CONTRACT_DISCLAIMER } from '../src/controllers/document.controller.js';

const TEST_PORT = 5098;
const AI_MOCK_PORT = 5099;
const BASE_URL = `http://localhost:${TEST_PORT}/api/v1`;
const TEST_DB_URI = 'mongodb://localhost:27017/nyaya_ai_doc_contract_test';
const TEST_STORAGE_DIR = path.resolve('storage/test_contract_storage');

let server;
let mockAiServer;
let citizenA;
let tokenA;
let citizenB;
let tokenB;

let nextAiResponse = null;
let aiRequestLog = [];

describe('Phase 8 Step 9: Contract Deep Analysis Engine', () => {
  before(async () => {
    process.env.NODE_ENV = 'test';
    process.env.JWT_SECRET = 'test-suite-super-secret-jwt-key-min-32-chars-long';
    process.env.COOKIE_SECRET = 'test-suite-cookie-secret-min-32-chars-long';
    process.env.PRIVATE_STORAGE_DIR = TEST_STORAGE_DIR;
    process.env.AI_SERVICE_URL = `http://localhost:${AI_MOCK_PORT}`;
    process.env.AI_SERVICE_SECRET = 'test-ai-internal-secret-contract';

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
            'test-ai-internal-secret-contract',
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

          // Route: POST /api/v1/internal/documents/contract-analysis
          if (req.url === '/api/v1/internal/documents/contract-analysis' && req.method === 'POST') {
            if (nextAiResponse) {
              const resp = nextAiResponse;
              nextAiResponse = null;
              res.writeHead(resp.httpStatus || 200, { 'Content-Type': 'application/json' });
              return res.end(JSON.stringify(resp.body));
            }

            const docId = parsedBody?.documentId || 'doc-contract-1';
            const classification = parsedBody?.classification || {};
            const docType = (classification.documentType || 'CONTRACT').toUpperCase();

            // Validate unsupported document type if explicitly FIR or legal notice
            if (['FIR', 'FIRST_INFORMATION_REPORT', 'CRIMINAL_COMPLAINT'].includes(docType)) {
              res.writeHead(422, { 'Content-Type': 'application/json' });
              return res.end(
                JSON.stringify({
                  detail: 'DOCUMENT_TYPE_NOT_SUPPORTED: Only Contracts and Agreements are eligible for Contract Deep Analysis.',
                })
              );
            }

            const mockResult = {
              success: true,
              documentId: docId,
              analysis: {
                documentId: docId,
                status: 'completed',
                generationMode: 'DETERMINISTIC_FALLBACK',
                modelUsed: 'mock-contract-extractor-v1',
                fallbackReason: 'MOCK_TEST_MODE',
                isLiveGenerated: false,
                geminiSuccess: false,
                contractIdentification: {
                  title: 'COMMERCIAL LEASE AGREEMENT',
                  contractType: 'LEASE_AGREEMENT',
                  referenceNumber: 'CLA/2024/DEL/042',
                  executionDate: '2024-10-01',
                  effectiveDate: '2024-11-01',
                  duration: '9 years',
                  renewalConditions: 'Mutual consent with 15% escalation',
                  governingLanguage: 'English',
                },
                parties: [
                  {
                    name: 'CyberEdge Real Estate LLP',
                    role: 'LESSOR',
                    address: 'Sector 62, Noida',
                  },
                  {
                    name: 'Quantico Analytics India Pvt Ltd',
                    role: 'LESSEE',
                    address: 'Connaught Place, New Delhi',
                  },
                ],
                purposeAndBackground: {
                  recitals: ['WHEREAS the Lessor is owner of office premises...'],
                  objectives: 'Lease of 14,500 sq. ft. office space',
                },
                clausesAndObligations: [
                  {
                    clauseNumber: 'Clause 3',
                    title: 'Rent and Security Deposit',
                    originalExcerpt: 'The Lessee shall pay monthly rent of Rs. 5,00,000/-',
                    responsibleParty: 'Quantico Analytics India Pvt Ltd',
                    obligationDescription: 'Pay monthly rent on or before 7th of each month',
                  },
                ],
                financialAndPaymentTerms: [
                  {
                    termType: 'RENT',
                    amount: 500000,
                    formattedAmount: '₹5,00,000',
                    currency: 'INR',
                    frequency: 'MONTHLY',
                    is_established_debt: false,
                  },
                  {
                    termType: 'SECURITY_DEPOSIT',
                    amount: 3000000,
                    formattedAmount: '₹30,00,000',
                    currency: 'INR',
                    is_established_debt: false,
                  },
                ],
                importantProvisions: [
                  {
                    provisionType: 'CONFIDENTIALITY',
                    status: 'EXPLICITLY_FOUND',
                    heading: 'Clause 8. Confidentiality',
                    summary: 'Parties agree to maintain strict confidentiality',
                  },
                  {
                    provisionType: 'INDEMNIFICATION',
                    status: 'EXPLICITLY_FOUND',
                    heading: 'Clause 14.2. Indemnity',
                    summary: 'Lessee indemnifies Lessor for damages',
                  },
                  {
                    provisionType: 'DISPUTE_RESOLUTION_ARBITRATION',
                    status: 'EXPLICITLY_FOUND',
                    heading: 'Clause 18. Arbitration',
                    summary: 'Arbitration at New Delhi under Arbitration and Conciliation Act 1996',
                  },
                ],
                signaturesAndSupportingMaterial: {
                  signatureBlocksFound: true,
                  signatories: ['Anil Singhania (Partner)', 'Priya Rao (Director)'],
                  witnesses: ['Ramesh Verma'],
                  schedulesFound: ['Schedule A - Floor Plan', 'Schedule B - Standard Maintenance'],
                  missingAttachments: [],
                },
                crossReferences: [
                  {
                    referencingClause: 'Clause 22',
                    referencedTarget: 'Schedule A',
                    relationship: 'ANNEXURE',
                    targetPresentInDocument: true,
                  },
                ],
                reviewFlags: [
                  {
                    flagType: 'JURISDICTION_CONFLICT',
                    severity: 'OBSERVATION',
                    observation: 'Arbitration seat is New Delhi, while court jurisdiction is Gautam Buddha Nagar.',
                  },
                ],
                legalReferences: [
                  {
                    statuteName: 'Indian Contract Act, 1872',
                    is_historical: false,
                    verification_status: 'VERIFIED',
                  },
                  {
                    statuteName: 'Arbitration and Conciliation Act, 1996',
                    is_historical: false,
                    verification_status: 'VERIFIED',
                  },
                ],
                coverage: {
                  totalPages: 4,
                  processedPages: 4,
                  totalSegments: 11,
                  processedSegments: 11,
                  coveragePercentage: 100,
                },
                disclaimer: CONTRACT_DISCLAIMER,
              },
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
      email: 'citizen.alpha.contract@testnyaya.com',
      passwordHash: passCitizen,
      role: 'Law Student',
      isEmailVerified: true,
    });

    citizenB = await User.create({
      fullName: 'Citizen Beta',
      email: 'citizen.beta.contract@testnyaya.com',
      passwordHash: passCitizen,
      role: 'Law Student',
      isEmailVerified: true,
    });

    const loginResA = await fetch(`${BASE_URL}/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        email: 'citizen.alpha.contract@testnyaya.com',
        password: 'CitizenPass@123',
      }),
    });
    const dataA = await loginResA.json();
    tokenA = dataA.data?.accessToken;

    const loginResB = await fetch(`${BASE_URL}/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        email: 'citizen.beta.contract@testnyaya.com',
        password: 'CitizenPass@123',
      }),
    });
    const dataB = await loginResB.json();
    tokenB = dataB.data?.accessToken;
  });

  after(async () => {
    if (server) {
      await new Promise((resolve) => server.close(resolve));
    }
    if (mockAiServer) {
      await new Promise((resolve) => mockAiServer.close(resolve));
    }
    if (mongoose.connection.readyState !== 0) {
      await mongoose.connection.close();
    }
    await fs.promises.rm(TEST_STORAGE_DIR, { recursive: true, force: true }).catch(() => {});
  });

  const createTestContractDocument = async (owner, customProps = {}) => {
    const docId = new mongoose.Types.ObjectId();
    const storageKey = `contracts/${owner._id}/${docId}/lease_agreement.pdf`;
    const doc = await Document.create({
      _id: docId,
      ownerId: owner._id,
      fileName: 'Commercial_Lease_Agreement.pdf',
      fileSizeBytes: 1024 * 25,
      mimeType: 'application/pdf',
      storageKey,
      storageService: 'local',
      sha256Hash: crypto.randomBytes(32).toString('hex'),
      status: 'uploaded',
      pageCount: 4,
      paragraphCount: 11,
      extractedTextLength: 3500,
      isScanned: false,
      ocrStatus: 'NOT_REQUIRED',
      documentIntelligence: {
        documentType: 'CONTRACT',
        documentCategory: 'CONTRACT',
        isClassified: true,
      },
      ...customProps,
    });

    const extractionPayload = {
      documentId: docId.toString(),
      fileName: doc.fileName,
      format: 'PDF',
      pageCount: 4,
      paragraphCount: 11,
      tableCount: 0,
      extractedTextLength: 3500,
      pages: [{ pageNumber: 1 }, { pageNumber: 2 }, { pageNumber: 3 }, { pageNumber: 4 }],
      paragraphs: [
        {
          paragraphIndex: 0,
          pageNumber: 1,
          text: 'COMMERCIAL LEASE AGREEMENT. Reference No: CLA/2024/DEL/042. Dated: 01/10/2024.',
        },
        {
          paragraphIndex: 1,
          pageNumber: 1,
          text: 'This Commercial Lease Agreement is executed on 01st October 2024 with effective date of 01st November 2024.',
        },
        {
          paragraphIndex: 2,
          pageNumber: 1,
          text: 'Between CyberEdge Real Estate LLP (Lessor) and Quantico Analytics India Pvt Ltd (Lessee).',
        },
      ],
      segments: [{ segmentIndex: 0, text: 'Sample segment' }],
      tables: [],
    };

    await storageService.saveFile({
      storageKey: `${storageKey}.extraction.json`,
      buffer: Buffer.from(JSON.stringify(extractionPayload)),
    });

    return doc;
  };

  it('1. Rejects unauthenticated request to contract analysis with 401', async () => {
    const doc = await createTestContractDocument(citizenA);
    const res = await fetch(`${BASE_URL}/documents/${doc._id}/contract-analysis`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
    });
    assert.equal(res.status, 401);
  });

  it('2. Anti-IDOR: Law Student B cannot trigger contract analysis on Law Student A document (403 FORBIDDEN)', async () => {
    const doc = await createTestContractDocument(citizenA);
    const res = await fetch(`${BASE_URL}/documents/${doc._id}/contract-analysis`, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${tokenB}`,
        'Content-Type': 'application/json',
      },
    });
    assert.equal(res.status, 403);
    const data = await res.json();
    assert.equal(data.error?.code, 'FORBIDDEN');
  });

  it('3. Anti-IDOR: Law Student B cannot view analysis or status of Law Student A document (403 FORBIDDEN)', async () => {
    const doc = await createTestContractDocument(citizenA);
    const resGet = await fetch(`${BASE_URL}/documents/${doc._id}/contract-analysis`, {
      headers: { Authorization: `Bearer ${tokenB}` },
    });
    assert.equal(resGet.status, 403);

    const resStatus = await fetch(`${BASE_URL}/documents/${doc._id}/contract-analysis/status`, {
      headers: { Authorization: `Bearer ${tokenB}` },
    });
    assert.equal(resStatus.status, 403);
  });

  it('4. Anti-IDOR: Law Student B cannot retry analysis of Law Student A document (403 FORBIDDEN)', async () => {
    const doc = await createTestContractDocument(citizenA);
    const resRetry = await fetch(`${BASE_URL}/documents/${doc._id}/contract-analysis/retry`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${tokenB}` },
    });
    assert.equal(resRetry.status, 403);
  });

  it('5. Precondition: Rejects if document extraction has not been performed (400 DOCUMENT_NOT_EXTRACTED)', async () => {
    const doc = await Document.create({
      ownerId: citizenA._id,
      fileName: 'unextracted.pdf',
      fileSizeBytes: 5000,
      mimeType: 'application/pdf',
      storageKey: `contracts/${citizenA._id}/unextracted.pdf`,
      storageService: 'local',
      sha256Hash: crypto.randomBytes(32).toString('hex'),
      status: 'uploaded',
    });

    const res = await fetch(`${BASE_URL}/documents/${doc._id}/contract-analysis`, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${tokenA}`,
        'Content-Type': 'application/json',
      },
    });
    assert.equal(res.status, 400);
    const body = await res.json();
    assert.equal(body.error?.code, 'DOCUMENT_NOT_EXTRACTED');
  });

  it('6. Precondition: Rejects scanned PDF without completed OCR (422 SCANNED_DOCUMENT_REQUIRES_OCR)', async () => {
    const doc = await createTestContractDocument(citizenA, {
      isScanned: true,
      ocrStatus: 'PENDING',
    });

    const res = await fetch(`${BASE_URL}/documents/${doc._id}/contract-analysis`, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${tokenA}`,
        'Content-Type': 'application/json',
      },
    });
    assert.equal(res.status, 422);
    const body = await res.json();
    assert.equal(body.error?.code, 'SCANNED_DOCUMENT_REQUIRES_OCR');
  });

  it('7. Precondition: Rejects incompatible document categories like FIRs (422 DOCUMENT_TYPE_NOT_SUPPORTED)', async () => {
    const doc = await createTestContractDocument(citizenA, {
      fileName: 'police_fir_123.pdf',
      documentIntelligence: {
        documentType: 'FIR',
        documentCategory: 'FIR',
        isClassified: true,
      },
    });

    // Ensure extraction paragraphs don't match contract candidate
    const extractionPayload = {
      documentId: doc._id.toString(),
      fileName: doc.fileName,
      format: 'PDF',
      paragraphs: [{ paragraphIndex: 0, pageNumber: 1, text: 'FIRST INFORMATION REPORT u/s 154 CrPC' }],
    };
    await storageService.saveFile({
      storageKey: `${doc.storageKey}.extraction.json`,
      buffer: Buffer.from(JSON.stringify(extractionPayload)),
    });

    const res = await fetch(`${BASE_URL}/documents/${doc._id}/contract-analysis`, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${tokenA}`,
        'Content-Type': 'application/json',
      },
    });
    assert.equal(res.status, 422);
    const body = await res.json();
    assert.equal(body.error?.code, 'DOCUMENT_TYPE_NOT_SUPPORTED');
  });

  it('8. Concurrency guard: Rejects concurrent analysis if already processing (409 CONTRACT_ANALYSIS_ALREADY_IN_PROGRESS)', async () => {
    const doc = await createTestContractDocument(citizenA, {
      contractAnalysis: {
        status: 'processing',
        generatedAt: new Date(),
      },
    });

    const res = await fetch(`${BASE_URL}/documents/${doc._id}/contract-analysis`, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${tokenA}`,
        'Content-Type': 'application/json',
      },
    });
    assert.equal(res.status, 409);
    const body = await res.json();
    assert.equal(body.error?.code, 'CONTRACT_ANALYSIS_ALREADY_IN_PROGRESS');
  });

  it('9. Successful contract analysis: passes payload to AI service, returns 200, persists artifact, updates MongoDB', async () => {
    const doc = await createTestContractDocument(citizenA);

    const res = await fetch(`${BASE_URL}/documents/${doc._id}/contract-analysis`, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${tokenA}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ options: { priority: 'normal' } }),
    });

    assert.equal(res.status, 200);
    const body = await res.json();
    assert.equal(body.success, true);
    assert.equal(body.data?.documentId, doc._id.toString());
    assert.equal(body.data?.contractAnalysis?.status, 'completed');
    assert.equal(body.data?.contractAnalysis?.contractIdentification?.title, 'COMMERCIAL LEASE AGREEMENT');
    assert.equal(body.data?.contractAnalysis?.contractIdentification?.executionDate, '2024-10-01');
    assert.equal(body.data?.contractAnalysis?.contractIdentification?.effectiveDate, '2024-11-01');
    assert.equal(body.data?.contractAnalysis?.financialAndPaymentTerms?.[0]?.is_established_debt, false);

    // Verify MongoDB document update
    const updatedDoc = await Document.findById(doc._id);
    assert.equal(updatedDoc.contractAnalysis?.status, 'completed');
    assert.equal(updatedDoc.contractAnalysis?.hasArtifact, true);
    assert.equal(updatedDoc.contractAnalysis?.coveragePercentage, 100);
    assert.equal(updatedDoc.status, 'analyzed');

    // Verify artifact saved in storage
    const contractKey = `${doc.storageKey}.contract-analysis.json`;
    const buffer = await storageService.readFile({ storageKey: contractKey });
    assert.ok(buffer);
    const savedArtifact = JSON.parse(buffer.toString('utf-8'));
    assert.equal(savedArtifact.contractIdentification?.referenceNumber, 'CLA/2024/DEL/042');
  });

  it('10. Validates mandatory disclaimer returned in response', async () => {
    const doc = await createTestContractDocument(citizenA);
    const res = await fetch(`${BASE_URL}/documents/${doc._id}/contract-analysis`, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${tokenA}`,
        'Content-Type': 'application/json',
      },
    });

    assert.equal(res.status, 200);
    const body = await res.json();
    assert.ok(body.data?.disclaimer);
    assert.match(body.data.disclaimer, /NyayaAI provides document-based legal information and analysis/);
    assert.match(body.data.disclaimer, /Consult a qualified legal professional/);
  });

  it('11. Retrieves full persisted analysis artifact via GET /:docId/contract-analysis', async () => {
    const doc = await createTestContractDocument(citizenA);
    // First trigger analysis
    await fetch(`${BASE_URL}/documents/${doc._id}/contract-analysis`, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${tokenA}`,
        'Content-Type': 'application/json',
      },
    });

    // Retrieve full analysis
    const res = await fetch(`${BASE_URL}/documents/${doc._id}/contract-analysis`, {
      headers: { Authorization: `Bearer ${tokenA}` },
    });
    assert.equal(res.status, 200);
    const body = await res.json();
    assert.equal(body.success, true);
    assert.equal(body.data?.fileName, 'Commercial_Lease_Agreement.pdf');
    assert.equal(body.data?.contractAnalysis?.parties?.length, 2);
    assert.equal(body.data?.contractAnalysis?.importantProvisions?.length, 3);
    assert.ok(body.data?.disclaimer);
  });

  it('12. Returns 404 CONTRACT_ANALYSIS_NOT_FOUND when analysis artifact is missing', async () => {
    const doc = await createTestContractDocument(citizenA);
    const res = await fetch(`${BASE_URL}/documents/${doc._id}/contract-analysis`, {
      headers: { Authorization: `Bearer ${tokenA}` },
    });
    assert.equal(res.status, 404);
    const body = await res.json();
    assert.equal(body.error?.code, 'CONTRACT_ANALYSIS_NOT_FOUND');
  });

  it('13. Retrieves lightweight status via GET /:docId/contract-analysis/status', async () => {
    const doc = await createTestContractDocument(citizenA, {
      contractAnalysis: {
        status: 'completed',
        coveragePercentage: 100,
        processedPageCount: 4,
        totalPageCount: 4,
        analysisVersion: 1,
      },
    });

    const res = await fetch(`${BASE_URL}/documents/${doc._id}/contract-analysis/status`, {
      headers: { Authorization: `Bearer ${tokenA}` },
    });
    assert.equal(res.status, 200);
    const body = await res.json();
    assert.equal(body.success, true);
    assert.equal(body.data?.contractAnalysisStatus?.status, 'completed');
    assert.equal(body.data?.contractAnalysisStatus?.coveragePercentage, 100);
  });

  it('14. Handles partial coverage correctly (status partial when coverage < 100%)', async () => {
    const doc = await createTestContractDocument(citizenA);

    nextAiResponse = {
      httpStatus: 200,
      body: {
        success: true,
        documentId: doc._id.toString(),
        analysis: {
          documentId: doc._id.toString(),
          status: 'partial',
          generationMode: 'DETERMINISTIC_FALLBACK',
          modelUsed: 'mock-partial-contract-v1',
          coverage: {
            totalPages: 4,
            processedPages: 2,
            totalSegments: 10,
            processedSegments: 5,
            coveragePercentage: 50,
          },
          contractIdentification: {
            title: 'PARTIAL CONTRACT',
            contractType: 'CONTRACT',
          },
          parties: [],
          purposeAndBackground: { recitals: [], objectives: null },
          clausesAndObligations: [],
          financialAndPaymentTerms: [],
          importantProvisions: [],
          signaturesAndSupportingMaterial: {},
          crossReferences: [],
          reviewFlags: [],
          legalReferences: [],
          disclaimer: CONTRACT_DISCLAIMER,
        },
      },
    };

    const res = await fetch(`${BASE_URL}/documents/${doc._id}/contract-analysis`, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${tokenA}`,
        'Content-Type': 'application/json',
      },
    });

    assert.equal(res.status, 200);
    const body = await res.json();
    assert.equal(body.data?.contractAnalysis?.status, 'partial');
    assert.equal(body.data?.contractAnalysisStatus?.status, 'partial');
    assert.equal(body.data?.contractAnalysisStatus?.coveragePercentage, 50);

    const updatedDoc = await Document.findById(doc._id);
    assert.equal(updatedDoc.contractAnalysis?.status, 'partial');
  });

  it('15. Handles AI service failure gracefully (status failed, records errorCode and lastError)', async () => {
    const doc = await createTestContractDocument(citizenA);

    nextAiResponse = {
      httpStatus: 500,
      body: {
        detail: 'Simulated AI engine contract analysis crash',
      },
    };

    const res = await fetch(`${BASE_URL}/documents/${doc._id}/contract-analysis`, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${tokenA}`,
        'Content-Type': 'application/json',
      },
    });

    assert.equal(res.status, 500);

    const updatedDoc = await Document.findById(doc._id);
    assert.equal(updatedDoc.contractAnalysis?.status, 'failed');
    assert.ok(updatedDoc.contractAnalysis?.lastError);
  });

  it('16. Retries contract analysis via POST /:docId/contract-analysis/retry, increments analysisVersion to 2', async () => {
    const doc = await createTestContractDocument(citizenA, {
      contractAnalysis: {
        status: 'failed',
        analysisVersion: 1,
        lastError: 'Earlier network failure',
      },
    });

    const res = await fetch(`${BASE_URL}/documents/${doc._id}/contract-analysis/retry`, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${tokenA}`,
        'Content-Type': 'application/json',
      },
    });

    assert.equal(res.status, 200);
    const body = await res.json();
    assert.equal(body.success, true);
    assert.equal(body.data?.contractAnalysisStatus?.analysisVersion, 2);
    assert.equal(body.data?.contractAnalysisStatus?.status, 'completed');

    const updatedDoc = await Document.findById(doc._id);
    assert.equal(updatedDoc.contractAnalysis?.analysisVersion, 2);
  });

  it('17. Document deletion cleans up .contract-analysis.json artifact from private storage', async () => {
    const doc = await createTestContractDocument(citizenA);

    // Run analysis to generate artifact
    await fetch(`${BASE_URL}/documents/${doc._id}/contract-analysis`, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${tokenA}`,
        'Content-Type': 'application/json',
      },
    });

    const contractKey = `${doc.storageKey}.contract-analysis.json`;
    const existsBefore = await storageService.fileExists({ storageKey: contractKey });
    assert.equal(existsBefore, true);

    // Delete document
    const resDel = await fetch(`${BASE_URL}/documents/${doc._id}`, {
      method: 'DELETE',
      headers: { Authorization: `Bearer ${tokenA}` },
    });
    assert.equal(resDel.status, 200);

    // Verify artifact is cleaned up
    const existsAfter = await storageService.fileExists({ storageKey: contractKey });
    assert.equal(existsAfter, false);
  });
});
