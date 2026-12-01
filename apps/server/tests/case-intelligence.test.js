import { describe, it, before, after } from 'node:test';
import assert from 'node:assert/strict';
import mongoose from 'mongoose';
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import app from '../src/app.js';
import User from '../src/models/User.js';
import Case from '../src/models/Case.js';
import CaseMember from '../src/models/CaseMember.js';
import Document from '../src/models/Document.js';
import TimelineEvent from '../src/models/TimelineEvent.js';
import CaseParty from '../src/models/CaseParty.js';
import CaseIssue from '../src/models/CaseIssue.js';
import CaseIntelligenceReport from '../src/models/CaseIntelligenceReport.js';
import AuditLog from '../src/models/AuditLog.js';
import storageService from '../src/services/storage.service.js';

const TEST_PORT = 5065;
const AI_MOCK_PORT = 8095;
const BASE_URL = `http://localhost:${TEST_PORT}/api/v1`;
const TEST_DB_URI = 'mongodb://localhost:27017/nyaya_ai_case_intelligence_test';
const TEST_STORAGE_DIR = path.resolve(process.cwd(), 'storage/test-case-intelligence');

let server;
let mockAiServer;

let lawyerA;
let tokenA;
let lawyerB;
let tokenB;
let collaboratorUser;
let collaboratorToken;

let testCaseA;
let testCaseB;
let testDoc1;

let nextAiResponse = null;
let aiRequestLog = [];

describe('Phase 9 Step 4: Complete Case Intelligence Integration Test Suite', () => {
  before(async () => {
    process.env.NODE_ENV = 'test';
    process.env.JWT_SECRET = 'test-suite-super-secret-jwt-key-min-32-chars-long';
    process.env.COOKIE_SECRET = 'test-suite-cookie-secret-min-32-chars-long';
    process.env.PRIVATE_STORAGE_DIR = TEST_STORAGE_DIR;
    process.env.AI_SERVICE_URL = `http://localhost:${AI_MOCK_PORT}`;
    process.env.AI_SERVICE_SECRET = 'test-ai-secret-case-intelligence';

    if (mongoose.connection.readyState === 0) {
      await mongoose.connect(TEST_DB_URI, { serverSelectionTimeoutMS: 5000 });
    }

    await User.deleteMany({});
    await Case.deleteMany({});
    await CaseMember.deleteMany({});
    await Document.deleteMany({});
    await TimelineEvent.deleteMany({});
    await CaseParty.deleteMany({});
    await CaseIssue.deleteMany({});
    await CaseIntelligenceReport.deleteMany({});
    await AuditLog.deleteMany({});

    await fs.promises.rm(TEST_STORAGE_DIR, { recursive: true, force: true }).catch(() => {});
    await fs.promises.mkdir(TEST_STORAGE_DIR, { recursive: true });

    // 1. Mock AI Service Server
    await new Promise((resolve) => {
      mockAiServer = http.createServer((req, res) => {
        let body = '';
        req.on('data', (chunk) => {
          body += chunk;
        });

        req.on('end', () => {
          const secret = req.headers['x-ai-service-secret'];
          const allowedSecrets = [
            'test-ai-secret-case-intelligence',
            'nyaya-ai-local-dev-secret',
            process.env.AI_SERVICE_SECRET,
          ];

          if (!allowedSecrets.includes(secret)) {
            res.writeHead(403, { 'Content-Type': 'application/json' });
            return res.end(JSON.stringify({ detail: 'Forbidden: Invalid internal AI secret' }));
          }

          let parsed = {};
          try {
            if (body) parsed = JSON.parse(body);
          } catch {}

          aiRequestLog.push({ url: req.url, body: parsed });

          res.writeHead(200, { 'Content-Type': 'application/json' });
          if (nextAiResponse) {
            const resp = nextAiResponse;
            nextAiResponse = null;
            return res.end(JSON.stringify(resp));
          }

          // Default mock response
          return res.end(
            JSON.stringify({
              success: true,
              caseId: parsed.caseId,
              status: 'completed',
              generationMode: 'gemini',
              model: 'gemini-1.5-flash',
              summaryOverview: {
                background: 'Commercial contract dispute between CyberEdge LLP and Quantico Analytics.',
                caseTheory: 'Respondent breached payment obligations under Section 73 of Indian Contract Act.',
                keyStrengths: ['Executed master service agreement attached', 'Demand notice served via speed post'],
                keyVulnerabilities: ['Delay of 14 days in lodging formal complaint'],
                recommendedNextSteps: ['File Section 9 interim application', 'Procure Section 63 BSA certificate'],
              },
              timelineEvents: [
                {
                  eventDate: '2024-05-10',
                  dateCertainty: 'exact',
                  title: 'Master Service Agreement Executed',
                  description: 'Parties executed commercial agreement in Bengaluru.',
                  eventType: 'Communication',
                  confidence: 0.95,
                  isVerified: false,
                },
                {
                  eventDate: '2024-08-15',
                  dateCertainty: 'exact',
                  title: 'Statutory Notice Issued',
                  description: 'Demand notice dispatched via speed post for payment clearance.',
                  eventType: 'Notice Issued',
                  confidence: 0.92,
                  isVerified: false,
                },
              ],
              parties: [
                {
                  name: 'CyberEdge LLP',
                  role: 'Petitioner',
                  entityType: 'Private Corporation',
                  description: 'Master service provider seeking payment recovery.',
                  confidence: 0.95,
                  isVerified: false,
                  isProvenFact: false,
                  associatedClaims: [
                    { summary: 'Claim for outstanding invoice sum of Rs. 25,00,000/-', isProvenFact: false },
                  ],
                },
                {
                  name: 'Vikram Sethi',
                  role: 'Accused',
                  entityType: 'Individual',
                  description: 'Director facing alleged cheating complaints.',
                  confidence: 0.90,
                  isVerified: false,
                  isProvenFact: false,
                  associatedClaims: [
                    { summary: 'Allegation of unauthorized fund diversion', isProvenFact: false },
                  ],
                },
              ],
              issues: [
                {
                  title: 'Whether non-payment of invoices constitutes breach of contract',
                  description: 'Assessment of liability under Section 73 of Indian Contract Act, 1872.',
                  issueCategory: 'Substantive Law',
                  status: 'Framed',
                  priority: 'High',
                  supportingFacts: [{ fact: 'Invoices unpaid for 90 days', sourceType: 'document_record' }],
                  relatedStatutoryProvisions: [
                    {
                      statute: 'Indian Contract Act, 1872',
                      section: 'Section 73',
                      statutoryVersion: 'SPECIAL_ACT',
                      applicabilityRationale: 'Governs compensation for breach of contract.',
                    },
                  ],
                  isVerified: false,
                },
              ],
              contradictions: [
                {
                  topic: 'Financial Sum Discrepancy',
                  description: 'Notice states Rs. 35,00,000/- while ledger records Rs. 25,00,000/-.',
                  severity: 'high',
                  conflictRationale: 'Discrepancy must be reconciled prior to cross-examination.',
                },
              ],
              missingInformation: [
                {
                  item: 'Mandatory Section 63 BSA / 65B IEA Electronic Evidence Certificate',
                  significance: 'Required for WhatsApp communications admissibility.',
                  recommendedAction: 'Obtain certificate under BSA 2023.',
                  category: 'AUTHORITY',
                },
              ],
              coverage: {
                documentsAnalyzed: 1,
                totalEvents: 2,
                totalParties: 2,
                totalIssues: 1,
                totalContradictions: 1,
                totalMissingItems: 1,
              },
              isFallback: false,
              executionTimeMs: 1250,
            })
          );
        });
      }).listen(AI_MOCK_PORT, resolve);
    });

    // 2. Start HTTP Express Server
    await new Promise((resolve) => {
      server = http.createServer(app).listen(TEST_PORT, resolve);
    });

    // 3. Create Test Users
    const hash = await User.hashPassword('Pass@123456');
    lawyerA = await User.create({
      fullName: 'Adv. Ananya Roy',
      email: 'ananya.roy@delhibar.in',
      passwordHash: hash,
      role: 'Lawyer',
      enrollmentNumber: 'D/1482/2016',
      barCouncil: 'Bar Council of Delhi',
      isActive: true,
      isEmailVerified: true,
    });

    lawyerB = await User.create({
      fullName: 'Adv. Suresh Menon',
      email: 'suresh.menon@keralabar.in',
      passwordHash: hash,
      role: 'Lawyer',
      enrollmentNumber: 'K/9876/2018',
      barCouncil: 'Bar Council of Kerala',
      isActive: true,
      isEmailVerified: true,
    });

    collaboratorUser = await User.create({
      fullName: 'Pooja Verma',
      email: 'pooja.verma@lawstudent.in',
      passwordHash: hash,
      role: 'Law Student',
      isActive: true,
      isEmailVerified: true,
    });

    // Obtain access tokens via /auth/login
    const l1Res = await fetch(`${BASE_URL}/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: 'ananya.roy@delhibar.in', password: 'Pass@123456' }),
    });
    tokenA = (await l1Res.json()).data.accessToken;

    const l2Res = await fetch(`${BASE_URL}/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: 'suresh.menon@keralabar.in', password: 'Pass@123456' }),
    });
    tokenB = (await l2Res.json()).data.accessToken;

    const cRes = await fetch(`${BASE_URL}/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: 'pooja.verma@lawstudent.in', password: 'Pass@123456' }),
    });
    collaboratorToken = (await cRes.json()).data.accessToken;

    // 4. Create Cases
    testCaseA = await Case.create({
      ownerId: lawyerA._id,
      title: 'CyberEdge v Quantico Commercial Dispute',
      court: 'Commercial Court, Bengaluru',
      caseType: 'Commercial Arbitration',
      clientName: 'CyberEdge LLP',
      opposingParty: 'Quantico Analytics',
      description: 'Dispute over delayed services and milestone invoices.',
      caseRefNumber: 'KA-BLR-2024-001',
    });

    testCaseB = await Case.create({
      ownerId: lawyerB._id,
      title: 'Independent Matter B',
      court: 'High Court of Kerala',
      caseType: 'Civil',
      clientName: 'Client B',
      opposingParty: 'Opponent B',
      caseRefNumber: 'KL-HC-2024-002',
    });

    // 5. Add collaborator with view-only permissions (no edit_strategy)
    await CaseMember.create({
      caseId: testCaseA._id,
      userId: collaboratorUser._id,
      invitedBy: lawyerA._id,
      role: 'viewer',
      status: 'Accepted',
      permissions: ['view_documents', 'view_research'], // no 'edit_strategy'
    });

    // 6. Create Case Document & mock extraction file
    testDoc1 = await Document.create({
      ownerId: lawyerA._id,
      caseId: testCaseA._id,
      fileName: 'Master_Service_Agreement.pdf',
      documentCategory: 'CONTRACT',
      storageKey: `user-documents/${lawyerA._id}/${testCaseA._id}/doc1/msa.pdf`,
      fileSizeBytes: 45000,
      sha256Hash: 'e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855',
      mimeType: 'application/pdf',
      pageCount: 3,
    });

    // Save mock extraction artifact to private storage
    await storageService.saveFile({
      storageKey: `${testDoc1.storageKey}.extraction.json`,
      buffer: Buffer.from(
        JSON.stringify({
          fullText: 'Master Services Agreement executed between CyberEdge and Quantico Analytics.',
          pages: [{ pageNumber: 1, text: 'Agreement Clause 1' }],
        })
      ),
    });
  });

  after(async () => {
    if (server) await new Promise((r) => server.close(r));
    if (mockAiServer) await new Promise((r) => mockAiServer.close(r));
    if (mongoose.connection.readyState !== 0) {
      await mongoose.connection.close();
    }
    await fs.promises.rm(TEST_STORAGE_DIR, { recursive: true, force: true }).catch(() => {});
  });

  // ==========================================
  // 1. AUTHENTICATION & ACCESS CONTROL
  // ==========================================

  it('rejects unauthenticated requests to case intelligence with 401', async () => {
    const res = await fetch(`${BASE_URL}/cases/${testCaseA._id}/intelligence`);
    assert.equal(res.status, 401);
  });

  it('rejects cross-user case access with 403 Forbidden (Tenancy Guard)', async () => {
    // Lawyer B trying to access Lawyer A's case
    const res = await fetch(`${BASE_URL}/cases/${testCaseA._id}/intelligence`, {
      headers: { Authorization: `Bearer ${tokenB}` },
    });
    assert.equal(res.status, 403);
  });

  it('rejects generation if collaborator lacks edit_strategy permission', async () => {
    const res = await fetch(`${BASE_URL}/cases/${testCaseA._id}/intelligence/generate`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${collaboratorToken}`,
      },
      body: JSON.stringify({}),
    });
    assert.equal(res.status, 403);
    const body = await res.json();
    assert.equal(body.error?.code, 'INSUFFICIENT_CASE_PERMISSIONS');
  });

  // ==========================================
  // 2. GENERATION & STORAGE PERSISTENCE
  // ==========================================

  it('successfully generates case intelligence, persists report in object storage, and updates Case', async () => {
    aiRequestLog = [];
    const res = await fetch(`${BASE_URL}/cases/${testCaseA._id}/intelligence/generate`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${tokenA}`,
      },
      body: JSON.stringify({ force: true }),
    });

    assert.equal(res.status, 200);
    const body = await res.json();

    assert.equal(body.success, true);
    assert.ok(body.data?.report);
    assert.equal(body.data.report.version, 1);
    assert.equal(body.data.report.status, 'completed');
    assert.ok(body.data.report.storageKey);
    assert.ok(body.data.summaryOverview?.caseTheory);

    // Verify AI service received internal call with secret
    assert.equal(aiRequestLog.length >= 1, true);

    // Verify object storage artifact exists
    const storageExists = await storageService.fileExists({ storageKey: body.data.report.storageKey });
    assert.equal(storageExists, true);

    // Verify Case model was updated
    const updatedCase = await Case.findById(testCaseA._id);
    assert.equal(updatedCase.intelligenceStatus, 'completed');
    assert.ok(updatedCase.lastAnalyzedAt);
    assert.equal(updatedCase.activeIntelligenceReportId.toString(), body.data.report._id);

    // Verify extracted Timeline events stored in DB with isVerified: false
    const events = await TimelineEvent.find({ caseId: testCaseA._id, source: 'ai_extracted' });
    assert.equal(events.length >= 2, true);
    for (const ev of events) {
      assert.equal(ev.isVerified, false); // Strict invariant
    }

    // Verify extracted Parties stored in DB with isVerified: false and isProvenFact: false
    const parties = await CaseParty.find({ caseId: testCaseA._id, source: 'ai_extracted' });
    assert.equal(parties.length >= 2, true);
    for (const p of parties) {
      assert.equal(p.isVerified, false);
      assert.equal(p.isProvenFact, false); // Presumption of innocence invariant
    }

    // Verify extracted Issues stored in DB with isVerified: false
    const issues = await CaseIssue.find({ caseId: testCaseA._id, source: 'ai_identified' });
    assert.equal(issues.length >= 1, true);
    for (const iss of issues) {
      assert.equal(iss.isVerified, false);
    }

    // Verify Audit Log recorded
    const audit = await AuditLog.findOne({
      resourceType: 'case_intelligence_report',
      resourceId: body.data.report._id,
      action: 'CASE_INTELLIGENCE_GENERATE',
    });
    assert.ok(audit);
  });

  // ==========================================
  // 3. RETRIEVAL, STATUS & HISTORY
  // ==========================================

  it('retrieves active intelligence report with full storage content', async () => {
    const res = await fetch(`${BASE_URL}/cases/${testCaseA._id}/intelligence`, {
      headers: { Authorization: `Bearer ${tokenA}` },
    });

    assert.equal(res.status, 200);
    const body = await res.json();
    assert.equal(body.success, true);
    assert.ok(body.data?.report);
    assert.ok(body.data?.fullIntelligence);
    assert.equal(body.data.fullIntelligence.summaryOverview.background.includes('Commercial contract'), true);
    assert.ok(body.data.liveCounts);
  });

  it('retrieves intelligence status endpoint', async () => {
    const res = await fetch(`${BASE_URL}/cases/${testCaseA._id}/intelligence/status`, {
      headers: { Authorization: `Bearer ${tokenA}` },
    });

    assert.equal(res.status, 200);
    const body = await res.json();
    assert.equal(body.data.intelligenceStatus, 'completed');
    assert.equal(body.data.hasActiveReport, true);
  });

  it('retrieves report version history', async () => {
    const res = await fetch(`${BASE_URL}/cases/${testCaseA._id}/intelligence/history`, {
      headers: { Authorization: `Bearer ${tokenA}` },
    });

    assert.equal(res.status, 200);
    const body = await res.json();
    assert.equal(Array.isArray(body.data.reports), true);
    assert.equal(body.data.reports.length >= 1, true);
    assert.equal(body.data.reports[0].version, 1);
  });

  it('second generation safely increments version to 2 without wiping history', async () => {
    const res = await fetch(`${BASE_URL}/cases/${testCaseA._id}/intelligence/generate`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${tokenA}`,
      },
      body: JSON.stringify({ force: true }),
    });

    assert.equal(res.status, 200);
    const body = await res.json();
    assert.equal(body.data.report.version, 2);

    // Verify history now contains 2 versions
    const histRes = await fetch(`${BASE_URL}/cases/${testCaseA._id}/intelligence/history`, {
      headers: { Authorization: `Bearer ${tokenA}` },
    });
    const histBody = await histRes.json();
    assert.equal(histBody.data.reports.length, 2);
    assert.equal(histBody.data.reports[0].version, 2);
    assert.equal(histBody.data.reports[1].version, 1);
  });

  // ==========================================
  // 4. TIMELINE VERIFICATION & MANAGEMENT
  // ==========================================

  it('verifies and updates AI-extracted timeline event', async () => {
    const event = await TimelineEvent.findOne({ caseId: testCaseA._id, source: 'ai_extracted' });
    assert.ok(event);
    assert.equal(event.isVerified, false);

    // 1. Verify endpoint
    const verifyRes = await fetch(`${BASE_URL}/cases/${testCaseA._id}/timeline/${event._id}/verify`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${tokenA}` },
    });
    assert.equal(verifyRes.status, 200);
    const verifyBody = await verifyRes.json();
    assert.equal(verifyBody.data.event.isVerified, true);
    assert.equal(verifyBody.data.event.verifiedBy.toString(), lawyerA._id.toString());

    // 2. Update event endpoint
    const updateRes = await fetch(`${BASE_URL}/cases/${testCaseA._id}/timeline/${event._id}`, {
      method: 'PUT',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${tokenA}`,
      },
      body: JSON.stringify({ title: 'Corrected Milestone Title' }),
    });
    assert.equal(updateRes.status, 200);
    const updatedBody = await updateRes.json();
    assert.equal(updatedBody.data.event.title, 'Corrected Milestone Title');
  });

  // ==========================================
  // 5. PARTY VERIFICATION & MANAGEMENT
  // ==========================================

  it('verifies AI-extracted party and enforces presumption of innocence', async () => {
    const party = await CaseParty.findOne({ caseId: testCaseA._id, source: 'ai_extracted' });
    assert.ok(party);
    assert.equal(party.isVerified, false);
    assert.equal(party.isProvenFact, false);

    const verifyRes = await fetch(`${BASE_URL}/cases/${testCaseA._id}/parties/${party._id}/verify`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${tokenA}` },
    });
    assert.equal(verifyRes.status, 200);
    const body = await verifyRes.json();
    assert.equal(body.data.party.isVerified, true);
    // Presumption of innocence MUST remain intact even when verified
    assert.equal(body.data.party.isProvenFact, false);
  });

  // ==========================================
  // 6. ISSUE VERIFICATION & MANAGEMENT
  // ==========================================

  it('verifies AI-identified legal issue', async () => {
    const issue = await CaseIssue.findOne({ caseId: testCaseA._id, source: 'ai_identified' });
    assert.ok(issue);
    assert.equal(issue.isVerified, false);

    const verifyRes = await fetch(`${BASE_URL}/cases/${testCaseA._id}/issues/${issue._id}/verify`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${tokenA}` },
    });
    assert.equal(verifyRes.status, 200);
    const body = await verifyRes.json();
    assert.equal(body.data.issue.isVerified, true);
    assert.equal(body.data.issue.verifiedBy.toString(), lawyerA._id.toString());
  });

  // ==========================================
  // 7. STORAGE ERROR RESILIENCE
  // ==========================================

  it('handles object storage persistence failure gracefully without marking case completed', async () => {
    // Stub saveFile to throw
    const originalSave = storageService.saveFile;
    storageService.saveFile = async () => {
      throw new Error('S3 Storage Connection Refused');
    };

    try {
      const res = await fetch(`${BASE_URL}/cases/${testCaseA._id}/intelligence/generate`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${tokenA}`,
        },
        body: JSON.stringify({ force: true }),
      });

      assert.equal(res.status, 500);
      const body = await res.json();
      assert.equal(body.error?.code, 'STORAGE_PERSISTENCE_FAILED');

      // Ensure case does not claim completed
      const checkCase = await Case.findById(testCaseA._id);
      assert.notEqual(checkCase.intelligenceStatus, 'processing');
      assert.equal(checkCase.intelligenceStatus, 'failed');
    } finally {
      storageService.saveFile = originalSave;
    }
  });
});
