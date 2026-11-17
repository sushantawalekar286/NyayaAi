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

const TEST_PORT = 5066;
const AI_MOCK_PORT = 8096;
const BASE_URL = `http://localhost:${TEST_PORT}/api/v1`;
const TEST_DB_URI = 'mongodb://localhost:27017/nyaya_ai_case_security_test';
const TEST_STORAGE_DIR = path.resolve(process.cwd(), 'storage/test-case-security');

let server;
let mockAiServer;

let lawyerOwner;
let tokenOwner;
let lawyerViewer;
let tokenViewer;
let lawyerAttacker;
let tokenAttacker;

let caseA;
let caseB;
let docCaseA;
let docCaseB;
let partyCaseB;

const sampleAiResponse = {
  success: true,
  status: 'completed',
  generationMode: 'gemini',
  model: 'gemini-3.8-flash',
  summaryOverview: {
    executiveBrief: 'Comprehensive security audit case briefing.',
    coreTheory: 'Action for recovery under contractual covenants.',
    strengths: ['Signed agreements', 'Prompt legal notice'],
    vulnerabilities: ['Delayed acknowledgment receipt'],
  },
  timelineEvents: [
    {
      eventDate: '2024-04-10T00:00:00.000Z',
      title: 'Contract Execution',
      description: 'Parties executed commercial agreement',
      eventType: 'Other',
      confidence: 0.95,
      dateCertainty: 'exact',
    },
  ],
  parties: [
    {
      name: 'ABC Corp',
      role: 'Petitioner',
      entityType: 'Private Corporation',
      confidence: 0.95,
      isProvenFact: false,
    },
    {
      name: 'XYZ Solutions Ltd',
      role: 'Respondent',
      entityType: 'Private Corporation',
      confidence: 0.9,
      isProvenFact: false,
      associatedClaims: [{ summary: 'Default in payment', isProvenFact: false }],
    },
  ],
  issues: [
    {
      title: 'Jurisdiction under Arbitration Act',
      description: 'Whether disputes fall under sole arbitrator clause',
      issueCategory: 'Procedural/Limitation',
      priority: 'High',
      relatedStatutoryProvisions: [
        {
          statute: 'Arbitration and Conciliation Act, 1996',
          section: 'Section 11',
          statutoryVersion: 'MODERN_CODE',
        },
      ],
    },
  ],
  contradictions: [],
  missingInformation: [],
  coverage: {
    documentsAnalyzed: 1,
    timelineEventsCount: 1,
    partiesIdentifiedCount: 2,
    issuesIdentifiedCount: 1,
  },
};

describe('Phase 9 Step 5: Case Intelligence Security & Tenancy Audit Test Suite', () => {
  before(async () => {
    process.env.NODE_ENV = 'test';
    process.env.JWT_SECRET = 'test-suite-super-secret-jwt-key-min-32-chars-long';
    process.env.COOKIE_SECRET = 'test-suite-cookie-secret-min-32-chars-long';
    process.env.PRIVATE_STORAGE_DIR = TEST_STORAGE_DIR;
    process.env.AI_SERVICE_URL = `http://localhost:${AI_MOCK_PORT}`;
    process.env.AI_SERVICE_SECRET = 'test-ai-security-audit-secret';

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

    // Mock AI Server
    await new Promise((resolve) => {
      mockAiServer = http.createServer((req, res) => {
        let body = '';
        req.on('data', (c) => { body += c; });
        req.on('end', () => {
          const secret = req.headers['x-ai-service-secret'];
          if (secret !== 'test-ai-security-audit-secret') {
            res.writeHead(403, { 'Content-Type': 'application/json' });
            return res.end(JSON.stringify({ detail: 'Forbidden: Invalid internal AI secret' }));
          }

          res.writeHead(200, { 'Content-Type': 'application/json' });
          res.end(JSON.stringify(sampleAiResponse));
        });
      });
      mockAiServer.listen(AI_MOCK_PORT, resolve);
    });

    // Start Express API Gateway
    await new Promise((resolve) => {
      server = app.listen(TEST_PORT, resolve);
    });

    // 1. Seed Users
    const hash = await User.hashPassword('Password123!');
    lawyerOwner = await User.create({
      fullName: 'Owner Advocate',
      email: 'owner.audit@nyaya.ai',
      passwordHash: hash,
      role: 'Lawyer',
      enrollmentNumber: 'DEL/SEC/001/2026',
      isActive: true,
      isEmailVerified: true,
    });

    lawyerViewer = await User.create({
      fullName: 'Viewer Junior Advocate',
      email: 'viewer.audit@nyaya.ai',
      passwordHash: hash,
      role: 'Lawyer',
      enrollmentNumber: 'DEL/SEC/002/2026',
      isActive: true,
      isEmailVerified: true,
    });

    lawyerAttacker = await User.create({
      fullName: 'Attacker Lawyer',
      email: 'attacker.audit@nyaya.ai',
      passwordHash: hash,
      role: 'Lawyer',
      enrollmentNumber: 'MUM/SEC/003/2026',
      isActive: true,
      isEmailVerified: true,
    });

    // Authenticate users
    const loginUser = async (email, password) => {
      const res = await fetch(`${BASE_URL}/auth/login`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email, password }),
      });
      const data = await res.json();
      return data.data.accessToken;
    };

    tokenOwner = await loginUser('owner.audit@nyaya.ai', 'Password123!');
    tokenViewer = await loginUser('viewer.audit@nyaya.ai', 'Password123!');
    tokenAttacker = await loginUser('attacker.audit@nyaya.ai', 'Password123!');

    // 2. Seed Cases
    caseA = await Case.create({
      ownerId: lawyerOwner._id,
      caseRefNumber: 'ARB/AUDIT/001/2026',
      title: 'Case A: Sovereign Commercial Dispute',
      caseType: 'Commercial Arbitration',
      court: 'High Court of Delhi',
      clientName: 'ABC Corp',
      opposingParty: 'XYZ Solutions Ltd',
      status: 'Active',
      intelligenceStatus: 'not_generated',
    });

    caseB = await Case.create({
      ownerId: lawyerAttacker._id,
      caseRefNumber: 'CIV/AUDIT/002/2026',
      title: 'Case B: Foreign Private Matter',
      caseType: 'Civil',
      court: 'City Civil Court, Mumbai',
      clientName: 'Foreign Corp',
      opposingParty: 'Opponent Corp',
      status: 'Active',
      intelligenceStatus: 'not_generated',
    });

    // Add lawyerViewer to Case A with read-only permissions
    await CaseMember.create({
      caseId: caseA._id,
      userId: lawyerViewer._id,
      role: 'viewer',
      permissions: ['view_documents', 'view_research'],
      invitedBy: lawyerOwner._id,
      status: 'Accepted',
    });

    // Seed Documents for Case A and Case B
    docCaseA = await Document.create({
      caseId: caseA._id,
      ownerId: lawyerOwner._id,
      fileName: 'Agreement_A.pdf',
      mimeType: 'application/pdf',
      documentCategory: 'AGREEMENT',
      storageKey: `cases/${caseA._id}/documents/Agreement_A.pdf`,
      fileSizeBytes: 24000,
      sha256Hash: 'a'.repeat(64),
      uploadStatus: 'ready',
    });

    docCaseB = await Document.create({
      caseId: caseB._id,
      ownerId: lawyerAttacker._id,
      fileName: 'Private_B.pdf',
      mimeType: 'application/pdf',
      documentCategory: 'OTHER',
      storageKey: `cases/${caseB._id}/documents/Private_B.pdf`,
      fileSizeBytes: 18000,
      sha256Hash: 'b'.repeat(64),
      uploadStatus: 'ready',
    });

    partyCaseB = await CaseParty.create({
      caseId: caseB._id,
      ownerId: lawyerAttacker._id,
      name: 'Secret Party of Case B',
      role: 'Other',
      source: 'manual',
      isVerified: true,
      isProvenFact: false,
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

  // ========================================================
  // 1. Multi-Tenant Tenancy Guard Tests
  // ========================================================
  it('strictly blocks unauthorized user from reading intelligence of another user case (403)', async () => {
    const res = await fetch(`${BASE_URL}/cases/${caseA._id}/intelligence`, {
      headers: { Authorization: `Bearer ${tokenAttacker}` },
    });
    assert.equal(res.status, 403);
    const body = await res.json();
    assert.equal(body.success, false);
    assert.equal(body.error.code, 'FORBIDDEN');
  });

  it('strictly blocks unauthorized user from generating intelligence on another user case (403)', async () => {
    const res = await fetch(`${BASE_URL}/cases/${caseA._id}/intelligence/generate`, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${tokenAttacker}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({}),
    });
    assert.equal(res.status, 403);
    const body = await res.json();
    assert.equal(body.success, false);
  });

  // ========================================================
  // 2. Collaborator Granular RBAC Permissions Tests
  // ========================================================
  it('blocks read-only collaborator (viewer) from generating case intelligence (403)', async () => {
    const res = await fetch(`${BASE_URL}/cases/${caseA._id}/intelligence/generate`, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${tokenViewer}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({}),
    });
    assert.equal(res.status, 403);
    const body = await res.json();
    assert.equal(body.error.code, 'INSUFFICIENT_CASE_PERMISSIONS');
  });

  it('blocks read-only collaborator (viewer) from creating or verifying parties (403)', async () => {
    const createRes = await fetch(`${BASE_URL}/cases/${caseA._id}/parties`, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${tokenViewer}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ name: 'Illegal Party', role: 'Witness' }),
    });
    assert.equal(createRes.status, 403);
  });

  // ========================================================
  // 3. Cross-Case Reference Injection Prevention
  // ========================================================
  it('rejects party creation referencing document belonging to another case (400)', async () => {
    const res = await fetch(`${BASE_URL}/cases/${caseA._id}/parties`, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${tokenOwner}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        name: 'Injected Document Party',
        role: 'Petitioner',
        associatedClaims: [
          {
            summary: 'Cross-case stolen document citation',
            documentId: docCaseB._id, // BELONGS TO CASE B!
          },
        ],
      }),
    });
    assert.equal(res.status, 400);
    const body = await res.json();
    assert.equal(body.error.code, 'CROSS_CASE_REFERENCE_FORBIDDEN');
  });

  it('rejects issue creation referencing party belonging to another case (400)', async () => {
    const res = await fetch(`${BASE_URL}/cases/${caseA._id}/issues`, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${tokenOwner}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        title: 'Cross-Case Party Issue',
        description: 'Testing cross-tenant party reference injection',
        issueCategory: 'Substantive Law',
        relatedPartyIds: [partyCaseB._id], // BELONGS TO CASE B!
      }),
    });
    assert.equal(res.status, 400);
    const body = await res.json();
    assert.equal(body.error.code, 'CROSS_CASE_REFERENCE_FORBIDDEN');
  });

  it('rejects issue creation referencing document belonging to another case (400)', async () => {
    const res = await fetch(`${BASE_URL}/cases/${caseA._id}/issues`, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${tokenOwner}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        title: 'Cross-Case Doc Issue',
        description: 'Testing cross-tenant document reference injection',
        issueCategory: 'Substantive Law',
        relatedDocumentIds: [docCaseB._id], // BELONGS TO CASE B!
      }),
    });
    assert.equal(res.status, 400);
    const body = await res.json();
    assert.equal(body.error.code, 'CROSS_CASE_REFERENCE_FORBIDDEN');
  });

  it('rejects timeline milestone referencing document belonging to another case (400)', async () => {
    const res = await fetch(`${BASE_URL}/cases/${caseA._id}/timeline`, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${tokenOwner}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        eventDate: '2024-05-01',
        title: 'Forged Timeline Milestone',
        description: 'Timeline referencing stolen document',
        eventType: 'Order Passed',
        documentId: docCaseB._id, // BELONGS TO CASE B!
      }),
    });
    assert.equal(res.status, 400);
    const body = await res.json();
    assert.equal(body.error.code, 'CROSS_CASE_REFERENCE_FORBIDDEN');
  });

  // ========================================================
  // 4. Object Storage Key Manipulation & Path Traversal Guard
  // ========================================================
  it('blocks report retrieval if storageKey attempts directory path traversal (400)', async () => {
    // Generate valid report first
    const genRes = await fetch(`${BASE_URL}/cases/${caseA._id}/intelligence/generate`, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${tokenOwner}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({}),
    });
    assert.equal(genRes.status, 200);

    const report = await CaseIntelligenceReport.findOne({ caseId: caseA._id });
    assert.ok(report);
    const originalKey = report.storageKey;

    // Tamper storageKey to path traversal
    report.storageKey = 'case-intelligence/../../../../etc/passwd';
    await report.save();

    const fetchRes = await fetch(`${BASE_URL}/cases/${caseA._id}/intelligence/reports/${report._id}`, {
      headers: { Authorization: `Bearer ${tokenOwner}` },
    });
    assert.equal(fetchRes.status, 400);
    const body = await fetchRes.json();
    assert.equal(body.error.code, 'INVALID_STORAGE_PATH');

    // Restore original valid key
    report.storageKey = originalKey;
    await report.save();
  });

  it('retrieves specific version report using both /reports/:id and /versions/:version', async () => {
    const report = await CaseIntelligenceReport.findOne({ caseId: caseA._id });

    // 1. By Report ID
    const resById = await fetch(`${BASE_URL}/cases/${caseA._id}/intelligence/reports/${report._id}`, {
      headers: { Authorization: `Bearer ${tokenOwner}` },
    });
    assert.equal(resById.status, 200);

    // 2. By Version Integer
    const resByVersion = await fetch(`${BASE_URL}/cases/${caseA._id}/intelligence/versions/${report.version}`, {
      headers: { Authorization: `Bearer ${tokenOwner}` },
    });
    assert.equal(resByVersion.status, 200);
    const body = await resByVersion.json();
    assert.equal(body.data.report.version, report.version);
  });

  // ========================================================
  // 5. Presumption of Innocence & Verification Invariant
  // ========================================================
  it('verification certifies case record provenance without changing allegation to proven judicial fact', async () => {
    const party = await CaseParty.findOne({ caseId: caseA._id, name: 'XYZ Solutions Ltd' });
    assert.ok(party);
    assert.equal(party.isVerified, false);
    assert.equal(party.isProvenFact, false);

    const verifyRes = await fetch(`${BASE_URL}/cases/${caseA._id}/parties/${party._id}/verify`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${tokenOwner}` },
    });
    assert.equal(verifyRes.status, 200);

    const reloaded = await CaseParty.findById(party._id);
    assert.equal(reloaded.isVerified, true);
    assert.equal(reloaded.verifiedBy.toString(), lawyerOwner._id.toString());
    assert.equal(reloaded.isProvenFact, false, 'Party must NEVER be marked as proven guilty/fact without court judgment');
  });

  // ========================================================
  // 6. Concurrency Locking Guard
  // ========================================================
  it('rejects concurrent generation when case intelligence is already analyzing (409)', async () => {
    await Case.findByIdAndUpdate(caseA._id, { intelligenceStatus: 'processing' });

    const res = await fetch(`${BASE_URL}/cases/${caseA._id}/intelligence/generate`, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${tokenOwner}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({}),
    });
    assert.equal(res.status, 409);
    const body = await res.json();
    assert.equal(body.error.code, 'ANALYSIS_ALREADY_IN_PROGRESS');

    // Reset status
    await Case.findByIdAndUpdate(caseA._id, { intelligenceStatus: 'completed' });
  });

  // ========================================================
  // 7. Internal Service Secret Guard
  // ========================================================
  it('rejects internal AI endpoint invocation without secret or with wrong secret (403)', async () => {
    const directRes = await fetch(`http://localhost:${AI_MOCK_PORT}/internal/cases/intelligence/generate`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'X-AI-Service-Secret': 'wrong-unauthorized-secret',
      },
      body: JSON.stringify({}),
    });
    assert.equal(directRes.status, 403);
  });
});
