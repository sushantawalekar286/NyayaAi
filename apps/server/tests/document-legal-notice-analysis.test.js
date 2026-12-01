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

const TEST_PORT = 5096;
const AI_MOCK_PORT = 5097;
const BASE_URL = `http://localhost:${TEST_PORT}/api/v1`;
const TEST_DB_URI = 'mongodb://localhost:27017/nyaya_ai_doc_notice_test';
const TEST_STORAGE_DIR = path.resolve('storage/test_notice_storage');

let server;
let mockAiServer;
let citizenA;
let tokenA;
let citizenB;
let tokenB;

let nextAiResponse = null;
let aiRequestLog = [];

describe('Phase 8 Step 8: Legal Notice Deep Analysis Engine', () => {
  before(async () => {
    process.env.NODE_ENV = 'test';
    process.env.JWT_SECRET = 'test-suite-super-secret-jwt-key-min-32-chars-long';
    process.env.COOKIE_SECRET = 'test-suite-cookie-secret-min-32-chars-long';
    process.env.PRIVATE_STORAGE_DIR = TEST_STORAGE_DIR;
    process.env.AI_SERVICE_URL = `http://localhost:${AI_MOCK_PORT}`;
    process.env.AI_SERVICE_SECRET = 'test-ai-internal-secret-notice';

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
            'test-ai-internal-secret-notice',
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

          // Route: POST /api/v1/internal/documents/legal-notice-analysis
          if (req.url === '/api/v1/internal/documents/legal-notice-analysis' && req.method === 'POST') {
            if (nextAiResponse) {
              const resp = nextAiResponse;
              nextAiResponse = null;
              res.writeHead(resp.httpStatus || 200, { 'Content-Type': 'application/json' });
              return res.end(JSON.stringify(resp.body));
            }

            const docId = parsedBody?.documentId || 'doc-notice-1';
            const classification = parsedBody?.classification || {};
            const docType = (classification.documentType || 'LEGAL_NOTICE').toUpperCase();

            // Validate unsupported document type if explicitly contract or FIR
            if (['CONTRACT', 'LEASE_AGREEMENT', 'AGREEMENT', 'FIR'].includes(docType)) {
              res.writeHead(422, { 'Content-Type': 'application/json' });
              return res.end(
                JSON.stringify({
                  detail: 'DOCUMENT_TYPE_NOT_SUPPORTED: Only Legal Notices and Legal Notice Replies are eligible for Legal Notice Deep Analysis.',
                })
              );
            }

            const isReply = Boolean(parsedBody?.isReply || parsedBody?.originalNoticeDocument || parsedBody?.options?.isReply);
            const originalNoticeParagraphs = parsedBody?.originalNoticeDocument?.paragraphs || parsedBody?.originalNoticeParagraphs || [];

            res.writeHead(200, { 'Content-Type': 'application/json' });
            return res.end(
              JSON.stringify({
                success: true,
                documentId: docId,
                analysis: {
                  documentId: docId,
                  status: 'completed',
                  generationMode: 'DETERMINISTIC_FALLBACK',
                  modelUsed: 'deterministic-notice-pipeline-v1',
                  fallbackReason: 'SANDBOXED_TEST_MODE',
                  isLiveGenerated: false,
                  geminiSuccess: false,
                  noticeIdentification: {
                    title: isReply ? 'REPLY TO LEGAL NOTICE' : 'LEGAL NOTICE FOR RECOVERY OF DUES',
                    noticeDate: '2024-03-15',
                    sender: isReply ? 'XYZ Logistics Ltd' : 'ABC Enterprises Pvt Ltd',
                    recipient: isReply ? 'ABC Enterprises Pvt Ltd' : 'XYZ Logistics Ltd',
                    advocateName: 'Advocate R. K. Sharma',
                    advocateEnrollment: 'D/1234/2010',
                    referenceNumber: 'LN/2024/089',
                    modeOfService: 'SPEED_POST',
                    deliveryDate: null,
                    documentLanguage: 'English',
                    noticeType: isReply ? 'LEGAL_NOTICE_REPLY' : 'DEMAND_NOTICE',
                    sourceCoordinates: {
                      title: { pageNumber: 1, paragraphIndex: 0, evidence: 'LEGAL NOTICE', validationStatus: 'SUPPORTED' },
                      date: { pageNumber: 1, paragraphIndex: 0, evidence: 'Dated: 15/03/2024', validationStatus: 'SUPPORTED' },
                    },
                  },
                  parties: [
                    {
                      name: 'ABC Enterprises Pvt Ltd',
                      role: isReply ? 'RECIPIENT' : 'SENDER',
                      address: 'Connaught Place, New Delhi',
                      contactDetails: 'legal@abcenterprises.com',
                      advocateName: isReply ? null : 'Advocate R. K. Sharma',
                      advocateEnrollment: isReply ? null : 'D/1234/2010',
                      relationshipToClaim: 'Claimant creditor',
                      confidence: 0.95,
                      validationStatus: 'SUPPORTED',
                      source: { pageNumber: 1, paragraphIndex: 0, evidence: 'ABC Enterprises Pvt Ltd', validationStatus: 'SUPPORTED' },
                    },
                    {
                      name: 'XYZ Logistics Ltd',
                      role: isReply ? 'SENDER' : 'RECIPIENT',
                      address: 'Sector 18, Gurugram, Haryana',
                      contactDetails: null,
                      advocateName: isReply ? 'Advocate S. N. Roy' : null,
                      advocateEnrollment: isReply ? 'D/5678/2012' : null,
                      relationshipToClaim: 'Alleged debtor',
                      confidence: 0.92,
                      validationStatus: 'SUPPORTED',
                      source: { pageNumber: 1, paragraphIndex: 1, evidence: 'To, XYZ Logistics Ltd', validationStatus: 'SUPPORTED' },
                    },
                  ],
                  subjectAndBackground: {
                    disputeOverview: 'Dispute concerning unpaid invoices for logistics software services.',
                    backgroundEvents: 'Services were rendered from Jan 2023 to Nov 2023 under Master Service Agreement.',
                    priorCommunications: 'Emails sent on 10/12/2023 and 15/01/2024 requesting settlement.',
                    transactionDetails: 'Invoices totaling Rs. 5,00,000/- remained unpaid.',
                    sourceCoordinates: {
                      pageNumber: 1,
                      paragraphIndex: 2,
                      evidence: 'Under Master Service Agreement dated 01/01/2023, invoices amounting to Rs. 5,00,000/- remain unpaid.',
                      validationStatus: 'SUPPORTED',
                    },
                  },
                  claimsAndAllegations: [
                    {
                      claimId: 'claim-1',
                      description: 'Allegation of default in payment of Rs. 5,00,000/- for rendered services.',
                      category: 'MONETARY_DEFAULT',
                      claimantName: 'ABC Enterprises Pvt Ltd',
                      targetName: 'XYZ Logistics Ltd',
                      relevantEventOrDate: '2023-11-30',
                      claimedLoss: 'Rs. 5,00,000/- principal plus interest',
                      isProvenFact: false,
                      confidence: 0.94,
                      validationStatus: 'SUPPORTED',
                      source: { pageNumber: 1, paragraphIndex: 2, evidence: 'failed and neglected to make payment of Rs. 5,00,000/-', validationStatus: 'SUPPORTED' },
                    },
                  ],
                  demands: [
                    {
                      demandId: 'dem-1',
                      description: 'Demand to clear outstanding principal of Rs. 5,00,000/- with 18% p.a. interest.',
                      demandingParty: 'ABC Enterprises Pvt Ltd',
                      obligatedParty: 'XYZ Logistics Ltd',
                      requestedAction: 'PAYMENT',
                      monetaryAmount: 500000,
                      currency: 'INR',
                      formattedAmount: '₹5,00,000',
                      deadlineDurationDays: 15,
                      conditions: 'Payment via RTGS/NEFT to designated bank account',
                      statedConsequences: 'Civil suit for recovery and criminal proceedings u/s 420 IPC',
                      confidence: 0.95,
                      validationStatus: 'SUPPORTED',
                      source: { pageNumber: 1, paragraphIndex: 3, evidence: 'pay the sum of Rs. 5,00,000/- within 15 days', validationStatus: 'SUPPORTED' },
                    },
                  ],
                  deadlines: [
                    {
                      deadlineId: 'dl-1',
                      originalWording: 'within 15 days from the receipt of this notice',
                      durationDays: 15,
                      startTriggerEvent: 'RECEIPT_OF_NOTICE',
                      exactCalendarDate: null,
                      actionRequired: 'Pay Rs. 5,00,000/- or send appropriate response',
                      confidence: 0.96,
                      validationStatus: 'SUPPORTED',
                      source: { pageNumber: 1, paragraphIndex: 3, evidence: 'within 15 days from the receipt of this notice', validationStatus: 'SUPPORTED' },
                    },
                  ],
                  financialClaims: [
                    {
                      claimId: 'fin-1',
                      category: 'OUTSTANDING_PAYMENT',
                      amount: 500000,
                      currency: 'INR',
                      formattedAmount: '₹5,00,000',
                      interestRatePercent: 18,
                      interestType: 'SIMPLE',
                      interestPeriod: 'from due date till realization',
                      calculationExplanation: 'Principal outstanding Rs. 5,00,000/- with interest @ 18% p.a.',
                      confidence: 0.95,
                      validationStatus: 'SUPPORTED',
                      source: { pageNumber: 1, paragraphIndex: 3, evidence: 'Rs. 5,00,000/- along with interest @ 18% p.a.', validationStatus: 'SUPPORTED' },
                    },
                  ],
                  legalProvisions: [
                    {
                      statute: 'Indian Contract Act, 1872',
                      statuteShortCode: 'ICA',
                      sectionNumber: '73',
                      sectionTitle: 'Compensation for loss or damage caused by breach of contract',
                      relevance: 'Claim for damages arising from breach of Master Service Agreement',
                      isHistorical: false,
                      modernSuccessor: null,
                      confidence: 0.92,
                      validationStatus: 'SUPPORTED',
                      source: { pageNumber: 1, paragraphIndex: 4, evidence: 'under Section 73 of the Indian Contract Act, 1872', validationStatus: 'SUPPORTED' },
                    },
                  ],
                  threatenedConsequences: [
                    {
                      consequenceId: 'tc-1',
                      description: 'Initiation of civil proceedings for recovery of debt and commercial suit.',
                      threateningParty: 'ABC Enterprises Pvt Ltd',
                      condition: 'Failure to comply within 15 days',
                      deadlineDays: 15,
                      forumOrRemedy: 'Commercial Court, New Delhi',
                      confidence: 0.91,
                      validationStatus: 'SUPPORTED',
                      source: { pageNumber: 1, paragraphIndex: 4, evidence: 'failing which my client shall initiate appropriate legal proceedings in the competent court', validationStatus: 'SUPPORTED' },
                    },
                  ],
                  supportingEvidence: [
                    {
                      evidenceId: 'ev-1',
                      documentType: 'INVOICE',
                      description: 'Invoice No. INV-2023-104 dated 15/10/2023',
                      statusInNotice: 'MENTIONED',
                      mentionContext: 'Stated as issued for milestone deliverables',
                      isAttachedInDocument: false,
                      confidence: 0.88,
                      validationStatus: 'SUPPORTED',
                      source: { pageNumber: 1, paragraphIndex: 2, evidence: 'Invoice No. INV-2023-104', validationStatus: 'SUPPORTED' },
                    },
                  ],
                  timeline: [
                    {
                      eventId: 'tl-1',
                      eventDate: '2023-01-01',
                      rawDateText: '01/01/2023',
                      eventDescription: 'Execution of Master Service Agreement',
                      eventCategory: 'AGREEMENT_EXECUTION',
                      confidence: 0.9,
                      validationStatus: 'SUPPORTED',
                      source: { pageNumber: 1, paragraphIndex: 2, evidence: 'Master Service Agreement dated 01/01/2023', validationStatus: 'SUPPORTED' },
                    },
                    {
                      eventId: 'tl-2',
                      eventDate: '2024-03-15',
                      rawDateText: '15/03/2024',
                      eventDescription: 'Issuance of Legal Notice',
                      eventCategory: 'NOTICE_ISSUANCE',
                      confidence: 0.95,
                      validationStatus: 'SUPPORTED',
                      source: { pageNumber: 1, paragraphIndex: 0, evidence: 'Dated: 15/03/2024', validationStatus: 'SUPPORTED' },
                    },
                  ],
                  replyDetails: isReply
                    ? {
                        replySender: 'XYZ Logistics Ltd',
                        originalNoticeSender: 'ABC Enterprises Pvt Ltd',
                        replyRecipient: 'Advocate R. K. Sharma',
                        originalNoticeReference: 'LN/2024/089 dated 15/03/2024',
                        replyDate: '2024-03-25',
                        claimsAcknowledged: [],
                        claimsDenied: ['Total denial of Rs. 5,00,000/- liability due to deficient services.'],
                        claimsDisputed: ['Dispute regarding completion of milestone 3.'],
                        counterAllegations: ['Deficiency of service and delay causing operational loss of Rs. 2,00,000/-.'],
                        counterDemands: ['Withdraw notice immediately.'],
                        isOriginalNoticeAvailableForComparison: originalNoticeParagraphs.length > 0,
                      }
                    : null,
                  replyComparisons: isReply && originalNoticeParagraphs.length > 0
                    ? [
                        {
                          comparisonId: 'cmp-1',
                          topic: 'Outstanding Payment Demand',
                          originalClaimDescription: 'Demand for Rs. 5,00,000/-',
                          originalSource: { pageNumber: 1, paragraphIndex: 3, evidence: 'pay the sum of Rs. 5,00,000/-', validationStatus: 'SUPPORTED' },
                          replyResponseType: 'DENIED',
                          replyStatement: 'Services were incomplete and no dues are payable.',
                          replySource: { pageNumber: 1, paragraphIndex: 2, evidence: 'vehemently deny all allegations', validationStatus: 'SUPPORTED' },
                          notes: 'Direct contradiction on payment liability.',
                        },
                      ]
                    : [],
                  completenessAnalysis: [
                    {
                      element: 'SENDER_DETAILS',
                      status: 'PRESENT',
                      notes: 'Sender name ABC Enterprises Pvt Ltd provided.',
                      source: { pageNumber: 1, paragraphIndex: 0, evidence: 'ABC Enterprises Pvt Ltd', validationStatus: 'SUPPORTED' },
                    },
                    {
                      element: 'RESPONSE_DEADLINE',
                      status: 'PRESENT',
                      notes: 'Response period of 15 days specified.',
                      source: { pageNumber: 1, paragraphIndex: 3, evidence: 'within 15 days', validationStatus: 'SUPPORTED' },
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
      email: 'alice.notice@nyaya.ai',
      passwordHash: passCitizen,
      role: 'Law Student',
      isEmailVerified: true,
    });

    citizenB = await User.create({
      fullName: 'Citizen Bob',
      email: 'bob.notice@nyaya.ai',
      passwordHash: passCitizen,
      role: 'Law Student',
      isEmailVerified: true,
    });

    const loginResA = await fetch(`${BASE_URL}/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: 'alice.notice@nyaya.ai', password: 'CitizenPass@123' }),
    });
    tokenA = (await loginResA.json()).data.accessToken;

    const loginResB = await fetch(`${BASE_URL}/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: 'bob.notice@nyaya.ai', password: 'CitizenPass@123' }),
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
    fileName = 'sample-legal-notice.pdf',
    category = 'LEGAL_NOTICE',
    pageCount = 1,
    isScanned = false,
    ocrStatus = 'NOT_REQUIRED',
    paragraphs = [
      'LEGAL NOTICE FOR RECOVERY OF DUES. Dated: 15/03/2024. Reference: LN/2024/089.',
      'From Advocate R. K. Sharma on behalf of ABC Enterprises Pvt Ltd. To, XYZ Logistics Ltd.',
      'Under Master Service Agreement dated 01/01/2023, invoices amounting to Rs. 5,00,000/- remain unpaid.',
      'You are hereby called upon to pay the sum of Rs. 5,00,000/- along with interest @ 18% p.a. within 15 days.',
      'Failing which my client shall initiate appropriate legal proceedings under Section 73 of the Indian Contract Act, 1872.',
    ],
  }) => {
    const rawBuffer = Buffer.from('Legal notice mock content payload');
    const storageKey = `test_notice_${Date.now()}_${Math.random().toString(36).substring(7)}.pdf`;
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
    const res = await fetch(`${BASE_URL}/documents/${dummyId}/legal-notice-analysis`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({}),
    });

    assert.equal(res.status, 401);
  });

  it('2. Anti-IDOR: Rejects unauthorized access when user B calls analysis on user A document', async () => {
    const docA = await createTestDoc({ ownerId: citizenA._id });

    const res = await fetch(`${BASE_URL}/documents/${docA._id}/legal-notice-analysis`, {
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

  it('3. Precondition: Rejects if document extraction has not been performed', async () => {
    const doc = await createTestDoc({ ownerId: citizenA._id });

    // Delete extraction artifact
    await storageService.deleteFile({ storageKey: `${doc.storageKey}.extraction.json` });

    const res = await fetch(`${BASE_URL}/documents/${doc._id}/legal-notice-analysis`, {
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

  it('4. Precondition: Rejects scanned document without completed OCR', async () => {
    const scannedDoc = await createTestDoc({
      ownerId: citizenA._id,
      fileName: 'scanned-notice.pdf',
      isScanned: true,
      ocrStatus: 'PENDING',
    });

    const res = await fetch(`${BASE_URL}/documents/${scannedDoc._id}/legal-notice-analysis`, {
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

  it('5. Precondition: Rejects unsupported document categories like contracts, leases, FIRs', async () => {
    const contractDoc = await createTestDoc({
      ownerId: citizenA._id,
      fileName: 'commercial-lease.pdf',
      category: 'CONTRACT',
      paragraphs: [
        'COMMERCIAL LEASE AGREEMENT between Landlord and Tenant.',
        'Premises leased for monthly rent of Rs. 50,000.',
      ],
    });

    // Write intelligence artifact marking it as CONTRACT
    const intelKey = `${contractDoc.storageKey}.intelligence.json`;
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

    const res = await fetch(`${BASE_URL}/documents/${contractDoc._id}/legal-notice-analysis`, {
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

  it('6. Concurrency guard: Rejects concurrent analysis if already processing', async () => {
    const doc = await createTestDoc({ ownerId: citizenA._id });

    // Set status to processing
    await Document.updateOne(
      { _id: doc._id },
      { $set: { 'legalNoticeAnalysis.status': 'processing' } }
    );

    const res = await fetch(`${BASE_URL}/documents/${doc._id}/legal-notice-analysis`, {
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
    assert.equal(body.error.code, 'LEGAL_NOTICE_ANALYSIS_ALREADY_IN_PROGRESS');
  });

  it('7. Successful analysis: triggers Python AI mock, persists artifact, updates MongoDB', async () => {
    const doc = await createTestDoc({ ownerId: citizenA._id });

    aiRequestLog = [];
    const res = await fetch(`${BASE_URL}/documents/${doc._id}/legal-notice-analysis`, {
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
    assert.ok(body.data);
    assert.ok(body.data.legalNoticeAnalysis);
    assert.equal(body.data.legalNoticeAnalysis.status, 'completed');
    assert.ok(body.data.disclaimer);

    // Verify AI request was sent with proper headers and payload
    assert.equal(aiRequestLog.length, 1);
    assert.equal(aiRequestLog[0].url, '/api/v1/internal/documents/legal-notice-analysis');
    assert.equal(aiRequestLog[0].body.documentId, doc._id.toString());

    // Verify MongoDB document was updated
    const updated = await Document.findById(doc._id);
    assert.equal(updated.legalNoticeAnalysis.status, 'completed');
    assert.equal(updated.legalNoticeAnalysis.hasArtifact, true);
    assert.equal(updated.legalNoticeAnalysis.generationMode, 'DETERMINISTIC_FALLBACK');
    assert.equal(updated.legalNoticeAnalysis.coveragePercentage, 100);

    // Verify private storage artifact was written
    const artifactKey = `${doc.storageKey}.legal-notice-analysis.json`;
    const artifactExists = await storageService.fileExists({ storageKey: artifactKey });
    assert.equal(artifactExists, true);

    const artifactBuffer = await storageService.readFile({ storageKey: artifactKey });
    const storedArtifact = JSON.parse(artifactBuffer.toString('utf-8'));
    assert.equal(storedArtifact.documentId, doc._id.toString());
    assert.equal(storedArtifact.noticeIdentification.referenceNumber, 'LN/2024/089');
    assert.equal(storedArtifact.demands[0].formattedAmount, '₹5,00,000');
  });

  it('8. Anti-IDOR: Rejects cross-tenant original notice document ID when analyzing reply', async () => {
    // docA owned by citizenA (original notice)
    const docA = await createTestDoc({ ownerId: citizenA._id, fileName: 'original-notice.pdf' });
    // replyDoc owned by citizenB
    const replyDoc = await createTestDoc({
      ownerId: citizenB._id,
      fileName: 'reply-notice.pdf',
      category: 'LEGAL_NOTICE',
      paragraphs: [
        'REPLY TO LEGAL NOTICE dated 15/03/2024. Reference: LN/2024/089.',
        'From XYZ Logistics Ltd to Advocate R. K. Sharma for ABC Enterprises.',
        'We vehemently deny all allegations of payment default.',
      ],
    });

    // User B attempts to pass docA (owned by user A) as originalNoticeDocumentId
    const res = await fetch(`${BASE_URL}/documents/${replyDoc._id}/legal-notice-analysis`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${tokenB}`,
      },
      body: JSON.stringify({
        isReply: true,
        originalNoticeDocumentId: docA._id.toString(),
      }),
    });

    assert.equal(res.status, 403);
    const body = await res.json();
    assert.equal(body.success, false);
    assert.equal(body.error.code, 'FORBIDDEN');
  });

  it('9. Successful reply analysis with valid originalNoticeDocumentId', async () => {
    // Both owned by citizenA
    const originalDoc = await createTestDoc({
      ownerId: citizenA._id,
      fileName: 'original-notice.pdf',
    });
    const replyDoc = await createTestDoc({
      ownerId: citizenA._id,
      fileName: 'reply-notice.pdf',
      category: 'LEGAL_NOTICE',
      paragraphs: [
        'REPLY TO LEGAL NOTICE dated 15/03/2024. Reference: LN/2024/089.',
        'From XYZ Logistics Ltd to Advocate R. K. Sharma for ABC Enterprises.',
        'We vehemently deny all allegations of payment default of Rs. 5,00,000/-.',
      ],
    });

    aiRequestLog = [];
    const res = await fetch(`${BASE_URL}/documents/${replyDoc._id}/legal-notice-analysis`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${tokenA}`,
      },
      body: JSON.stringify({
        isReply: true,
        originalNoticeDocumentId: originalDoc._id.toString(),
      }),
    });

    assert.equal(res.status, 200);
    const body = await res.json();
    assert.equal(body.success, true);
    assert.ok(body.data.legalNoticeAnalysis.replyDetails);
    assert.equal(body.data.legalNoticeAnalysis.replyDetails.replySender, 'XYZ Logistics Ltd');
    assert.equal(body.data.legalNoticeAnalysis.replyDetails.isOriginalNoticeAvailableForComparison, true);
    assert.ok(body.data.legalNoticeAnalysis.replyComparisons.length > 0);

    // Verify AI service received the original notice document payload
    assert.equal(aiRequestLog.length, 1);
    assert.ok(aiRequestLog[0].body.originalNoticeDocument);
    assert.ok(aiRequestLog[0].body.originalNoticeDocument.paragraphs.length > 0);
  });

  it('10. Retrieves persisted analysis artifact via GET /:docId/legal-notice-analysis', async () => {
    const doc = await createTestDoc({ ownerId: citizenA._id });

    // Run analysis first
    await fetch(`${BASE_URL}/documents/${doc._id}/legal-notice-analysis`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${tokenA}`,
      },
      body: JSON.stringify({}),
    });

    // Retrieve full analysis
    const res = await fetch(`${BASE_URL}/documents/${doc._id}/legal-notice-analysis`, {
      method: 'GET',
      headers: {
        Authorization: `Bearer ${tokenA}`,
      },
    });

    assert.equal(res.status, 200);
    const body = await res.json();
    assert.equal(body.success, true);
    assert.ok(body.data.legalNoticeAnalysis);
    assert.equal(body.data.legalNoticeAnalysis.documentId, doc._id.toString());
    assert.ok(body.data.disclaimer);
  });

  it('11. Returns 404 when legal notice analysis artifact is not yet generated', async () => {
    const doc = await createTestDoc({ ownerId: citizenA._id });

    const res = await fetch(`${BASE_URL}/documents/${doc._id}/legal-notice-analysis`, {
      method: 'GET',
      headers: {
        Authorization: `Bearer ${tokenA}`,
      },
    });

    assert.equal(res.status, 404);
    const body = await res.json();
    assert.equal(body.success, false);
    assert.equal(body.error.code, 'LEGAL_NOTICE_ANALYSIS_NOT_FOUND');
  });

  it('12. Retrieves lightweight status via GET /:docId/legal-notice-analysis/status', async () => {
    const doc = await createTestDoc({ ownerId: citizenA._id });

    // Initial status before analysis
    const res1 = await fetch(`${BASE_URL}/documents/${doc._id}/legal-notice-analysis/status`, {
      method: 'GET',
      headers: {
        Authorization: `Bearer ${tokenA}`,
      },
    });
    assert.equal(res1.status, 200);
    const body1 = await res1.json();
    assert.equal(body1.data.legalNoticeAnalysisStatus.status, 'pending');

    // Run analysis
    await fetch(`${BASE_URL}/documents/${doc._id}/legal-notice-analysis`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${tokenA}`,
      },
      body: JSON.stringify({}),
    });

    // Status after analysis
    const res2 = await fetch(`${BASE_URL}/documents/${doc._id}/legal-notice-analysis/status`, {
      method: 'GET',
      headers: {
        Authorization: `Bearer ${tokenA}`,
      },
    });
    assert.equal(res2.status, 200);
    const body2 = await res2.json();
    assert.equal(body2.data.legalNoticeAnalysisStatus.status, 'completed');
    assert.equal(body2.data.legalNoticeAnalysisStatus.coveragePercentage, 100);
    assert.equal(body2.data.legalNoticeAnalysisStatus.hasArtifact, true);
  });

  it('13. Retries analysis via POST /:docId/legal-notice-analysis/retry, increments analysisVersion', async () => {
    const doc = await createTestDoc({ ownerId: citizenA._id });

    // Run analysis initial version (v1)
    await fetch(`${BASE_URL}/documents/${doc._id}/legal-notice-analysis`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${tokenA}`,
      },
      body: JSON.stringify({}),
    });

    let docRecord = await Document.findById(doc._id);
    assert.equal(docRecord.legalNoticeAnalysis.analysisVersion, 1);

    // Call retry
    const res = await fetch(`${BASE_URL}/documents/${doc._id}/legal-notice-analysis/retry`, {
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
    assert.equal(body.data.legalNoticeAnalysisStatus.analysisVersion, 2);

    docRecord = await Document.findById(doc._id);
    assert.equal(docRecord.legalNoticeAnalysis.analysisVersion, 2);
  });

  it('14. Handles partial coverage correctly (status partial when coverage < 100)', async () => {
    const doc = await createTestDoc({ ownerId: citizenA._id });

    // Configure mock AI response with partial coverage
    nextAiResponse = {
      httpStatus: 200,
      body: {
        success: true,
        documentId: doc._id.toString(),
        analysis: {
          documentId: doc._id.toString(),
          status: 'partial',
          generationMode: 'DETERMINISTIC_FALLBACK',
          modelUsed: 'deterministic-notice-pipeline-v1',
          fallbackReason: 'TIMEOUT_FALLBACK',
          isLiveGenerated: false,
          geminiSuccess: false,
          noticeIdentification: {
            title: 'PARTIAL LEGAL NOTICE',
            noticeDate: '2024-03-15',
            sender: 'ABC Corp',
            recipient: 'XYZ Corp',
            advocateName: null,
            advocateEnrollment: null,
            referenceNumber: null,
            modeOfService: null,
            deliveryDate: null,
            documentLanguage: 'English',
            noticeType: 'OTHER',
            sourceCoordinates: {},
          },
          parties: [],
          subjectAndBackground: { disputeOverview: 'Partial overview' },
          claimsAndAllegations: [],
          demands: [],
          deadlines: [],
          financialClaims: [],
          legalProvisions: [],
          threatenedConsequences: [],
          supportingEvidence: [],
          timeline: [],
          replyDetails: null,
          completenessAnalysis: [],
          potentialInconsistencies: [],
          coverage: {
            processedPages: 1,
            totalPages: 3,
            processedParagraphs: 2,
            totalParagraphs: 10,
            processedSegments: 1,
            totalSegments: 3,
            coveragePercentage: 33.3,
          },
        },
      },
    };

    const res = await fetch(`${BASE_URL}/documents/${doc._id}/legal-notice-analysis`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${tokenA}`,
      },
      body: JSON.stringify({}),
    });

    assert.equal(res.status, 200);
    const body = await res.json();
    assert.equal(body.data.legalNoticeAnalysis.status, 'partial');
    assert.equal(body.data.legalNoticeAnalysisStatus.status, 'partial');

    const updated = await Document.findById(doc._id);
    assert.equal(updated.legalNoticeAnalysis.status, 'partial');
    assert.equal(updated.legalNoticeAnalysis.processedPageCount, 1);
    assert.equal(updated.legalNoticeAnalysis.totalPageCount, 3);
  });

  it('15. Handles AI service error gracefully (status failed, records errorCode and lastError)', async () => {
    const doc = await createTestDoc({ ownerId: citizenA._id });

    // Configure mock AI response with 500 error
    nextAiResponse = {
      httpStatus: 500,
      body: {
        detail: 'AI model execution failed unexpectedly',
      },
    };

    const res = await fetch(`${BASE_URL}/documents/${doc._id}/legal-notice-analysis`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${tokenA}`,
      },
      body: JSON.stringify({}),
    });

    assert.equal(res.status, 500);
    const body = await res.json();
    assert.equal(body.success, false);

    const updated = await Document.findById(doc._id);
    assert.equal(updated.legalNoticeAnalysis.status, 'failed');
    assert.ok(updated.legalNoticeAnalysis.lastError);
  });

  it('16. Document deletion cleans up .legal-notice-analysis.json artifact from storage', async () => {
    const doc = await createTestDoc({ ownerId: citizenA._id });

    // Run analysis to generate artifact
    await fetch(`${BASE_URL}/documents/${doc._id}/legal-notice-analysis`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${tokenA}`,
      },
      body: JSON.stringify({}),
    });

    const artifactKey = `${doc.storageKey}.legal-notice-analysis.json`;
    assert.equal(await storageService.fileExists({ storageKey: artifactKey }), true);

    // Delete document
    const delRes = await fetch(`${BASE_URL}/documents/${doc._id}`, {
      method: 'DELETE',
      headers: {
        Authorization: `Bearer ${tokenA}`,
      },
    });

    assert.equal(delRes.status, 200);
    assert.equal(await storageService.fileExists({ storageKey: artifactKey }), false);
  });
});
