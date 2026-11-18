import { describe, it, before, after } from 'node:test';
import assert from 'node:assert/strict';
import mongoose from 'mongoose';
import http from 'node:http';
import app from '../src/app.js';
import User from '../src/models/User.js';
import LegalSource from '../src/models/LegalSource.js';
import Judgment from '../src/models/Judgment.js';
import Case from '../src/models/Case.js';
import CaseMember from '../src/models/CaseMember.js';
import { seedJudgments } from '../src/scripts/seedJudgments.js';

const TEST_PORT = 5062;
const BASE_URL = `http://localhost:${TEST_PORT}/api/v1`;
const TEST_DB_URI = 'mongodb://localhost:27017/nyaya_ai_research_test';

let server;
let lawyerToken = null;
let citizenToken = null;
let unauthorizedUserToken = null;
let lawyerUser = null;
let unauthorizedUser = null;
let testCaseId = null;
let testJudgmentId = null;

describe('NyayaAI Phase 10: Legal Research Assistant & Precedent Intelligence Test Suite', () => {
  before(async () => {
    process.env.NODE_ENV = 'test';
    process.env.JWT_SECRET = 'test-suite-super-secret-jwt-key-min-32-chars-long';
    process.env.COOKIE_SECRET = 'test-suite-cookie-secret-min-32-chars-long';

    if (mongoose.connection.readyState === 0) {
      await mongoose.connect(TEST_DB_URI, { serverSelectionTimeoutMS: 5000 });
    }

    // Clean test database
    await User.deleteMany({});
    await LegalSource.deleteMany({});
    await Judgment.deleteMany({});
    await Case.deleteMany({});
    await CaseMember.deleteMany({});

    // Start test server
    await new Promise((resolve) => {
      server = http.createServer(app).listen(TEST_PORT, resolve);
    });

    const passHash = await User.hashPassword('Password@123');

    // 1. Create Lawyer User (Owner of case)
    lawyerUser = await User.create({
      fullName: 'Adv. Ananya Roy',
      email: 'ananya.roy@nyaya-ai.in',
      passwordHash: passHash,
      role: 'Lawyer',
      isActive: true,
      isVerified: true,
      barRegistrationNumber: 'D/2015/4567',
      barState: 'Delhi',
    });

    const lawyerRes = await fetch(`${BASE_URL}/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: 'ananya.roy@nyaya-ai.in', password: 'Password@123' }),
    });
    lawyerToken = (await lawyerRes.json()).data?.accessToken;

    // 2. Create Citizen User (Collaborator with view_research)
    const citizenUser = await User.create({
      fullName: 'Vikram Seth',
      email: 'vikram.seth@nyaya-ai.in',
      passwordHash: passHash,
      role: 'Citizen',
      isActive: true,
      isVerified: true,
    });

    const citizenRes = await fetch(`${BASE_URL}/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: 'vikram.seth@nyaya-ai.in', password: 'Password@123' }),
    });
    citizenToken = (await citizenRes.json()).data?.accessToken;

    // 3. Create Unauthorized Third-Party User
    unauthorizedUser = await User.create({
      fullName: 'Third Party Stranger',
      email: 'stranger@nyaya-ai.in',
      passwordHash: passHash,
      role: 'Citizen',
      isActive: true,
      isVerified: true,
    });

    const strangerRes = await fetch(`${BASE_URL}/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: 'stranger@nyaya-ai.in', password: 'Password@123' }),
    });
    unauthorizedUserToken = (await strangerRes.json()).data?.accessToken;

    // 4. Create Test Case owned by lawyerUser
    const testCase = await Case.create({
      ownerId: lawyerUser._id,
      caseRefNumber: 'NYA-CRIM-2026-0091',
      title: 'State of Maharashtra v. Arvind Kumar - Bail Application',
      court: 'High Court of Judicature at Bombay',
      caseType: 'Criminal',
      clientName: 'Arvind Kumar',
      opposingParty: 'State of Maharashtra',
      description: 'Anticipatory bail and compliance with Section 41A CrPC notice guidelines.',
      status: 'Active',
    });
    testCaseId = testCase._id.toString();

    // 5. Add Citizen as Member with view_research permission
    await CaseMember.create({
      caseId: testCase._id,
      userId: citizenUser._id,
      invitedBy: lawyerUser._id,
      role: 'viewer',
      status: 'Accepted',
      permissions: ['view_documents', 'view_research'],
    });

    // 6. Seed Judgments
    const seeded = await seedJudgments(true);
    for (const j of seeded) {
      if (j.neutralCitation === '2022 INSC 707') {
        testJudgmentId = j._id.toString();
      }
    }
  });

  after(async () => {
    if (server) {
      await new Promise((resolve) => server.close(resolve));
    }
    if (mongoose.connection.readyState !== 0) {
      await User.deleteMany({});
      await LegalSource.deleteMany({});
      await Judgment.deleteMany({});
      await Case.deleteMany({});
      await CaseMember.deleteMany({});
      await mongoose.disconnect();
    }
  });

  describe('1. Authentication and Input Validation on /api/v1/research/assistant', () => {
    it('should reject unauthenticated requests with 401', async () => {
      const res = await fetch(`${BASE_URL}/research/assistant`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ query: 'What is the law of arrest under Article 21?' }),
      });
      assert.equal(res.status, 401);
    });

    it('should reject requests with missing or short query with 400', async () => {
      const res = await fetch(`${BASE_URL}/research/assistant`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${lawyerToken}`,
        },
        body: JSON.stringify({ query: 'ab' }),
      });
      assert.equal(res.status, 400);
      const data = await res.json();
      assert.equal(data.error.code, 'VALIDATION_ERROR');
    });

    it('should reject invalid caseId format with 400', async () => {
      const res = await fetch(`${BASE_URL}/research/assistant`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${lawyerToken}`,
        },
        body: JSON.stringify({ query: 'bail guidelines', caseId: 'not-a-valid-oid' }),
      });
      assert.equal(res.status, 400);
      const data = await res.json();
      assert.equal(data.error.code, 'INVALID_ID');
    });

    it('should return 404 if specified caseId does not exist', async () => {
      const nonExistentId = new mongoose.Types.ObjectId().toString();
      const res = await fetch(`${BASE_URL}/research/assistant`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${lawyerToken}`,
        },
        body: JSON.stringify({ query: 'bail guidelines', caseId: nonExistentId }),
      });
      assert.equal(res.status, 404);
      const data = await res.json();
      assert.equal(data.error.code, 'CASE_NOT_FOUND');
    });
  });

  describe('2. Case Multi-Tenant Authorization on Research Assistant', () => {
    it('should forbid unauthorized third party from researching another user case', async () => {
      const res = await fetch(`${BASE_URL}/research/assistant`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${unauthorizedUserToken}`,
        },
        body: JSON.stringify({
          query: 'anticipatory bail in Maharashtra',
          caseId: testCaseId,
        }),
      });
      assert.equal(res.status, 403);
      const data = await res.json();
      assert.equal(data.error.code, 'FORBIDDEN');
    });

    it('should permit case member with view_research permission to research case', async () => {
      const res = await fetch(`${BASE_URL}/research/assistant`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${citizenToken}`,
        },
        body: JSON.stringify({
          query: 'notice of appearance under Section 41A CrPC',
          caseId: testCaseId,
        }),
      });
      assert.equal(res.status, 200);
      const body = await res.json();
      assert.equal(body.success, true);
      assert.equal(body.data.caseId, testCaseId);
    });

    it('should permit case owner to conduct case-linked research', async () => {
      const res = await fetch(`${BASE_URL}/research/assistant`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${lawyerToken}`,
        },
        body: JSON.stringify({
          query: 'Satender Kumar Antil mandatory bail checklist',
          caseId: testCaseId,
        }),
      });
      assert.equal(res.status, 200);
      const body = await res.json();
      assert.equal(body.success, true);
      assert.ok(body.data.synthesis);
    });
  });

  describe('3. Global Legal Research Synthesis', () => {
    it('should successfully return structured research memorandum for global query', async () => {
      const res = await fetch(`${BASE_URL}/research/assistant`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${lawyerToken}`,
        },
        body: JSON.stringify({
          query: 'right to privacy under Article 21 Constitution of India',
          limit: 3,
        }),
      });
      assert.equal(res.status, 200);
      const body = await res.json();
      assert.equal(body.success, true);
      assert.ok(body.data.synthesis);
      assert.ok(Array.isArray(body.data.authorities));
      assert.ok(Array.isArray(body.data.statutes));
      assert.ok(Array.isArray(body.data.keyTakeaways));
      assert.ok(body.data.verification);
      assert.ok(body.data.retrievalMode);
    });

    it('should work via the /synthesize endpoint alias', async () => {
      const res = await fetch(`${BASE_URL}/research/synthesize`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${lawyerToken}`,
        },
        body: JSON.stringify({
          query: 'D.K. Basu custodial torture arrest guidelines',
          limit: 2,
        }),
      });
      assert.equal(res.status, 200);
      const body = await res.json();
      assert.equal(body.success, true);
      assert.ok(body.data.synthesis);
    });
  });

  describe('4. Judgment Summarization Engine on /api/v1/judgments/:id/summary', () => {
    it('should reject unauthenticated summary requests with 401', async () => {
      const res = await fetch(`${BASE_URL}/judgments/${testJudgmentId}/summary`);
      assert.equal(res.status, 401);
    });

    it('should return 404 for non-existent judgment id', async () => {
      const fakeId = new mongoose.Types.ObjectId().toString();
      const res = await fetch(`${BASE_URL}/judgments/${fakeId}/summary`, {
        headers: { Authorization: `Bearer ${lawyerToken}` },
      });
      assert.equal(res.status, 404);
    });

    it('should return complete structured headnote summary for valid judgment', async () => {
      const res = await fetch(`${BASE_URL}/judgments/${testJudgmentId}/summary`, {
        headers: { Authorization: `Bearer ${lawyerToken}` },
      });
      assert.equal(res.status, 200);
      const body = await res.json();
      assert.equal(body.success, true);

      const summary = body.data.summary;
      assert.ok(summary);
      assert.equal(summary.caseName, 'Satender Kumar Antil v. Central Bureau of Investigation');
      assert.equal(summary.court, 'Supreme Court of India');
      assert.ok(summary.facts);
      assert.ok(Array.isArray(summary.issues));
      assert.ok(summary.submissions);
      assert.ok(summary.submissions.petitioner);
      assert.ok(summary.submissions.respondent);
      assert.ok(summary.courtReasoning);
      assert.ok(summary.ratioDecidendi);
      assert.ok(summary.decisionOutcome);
      assert.ok(Array.isArray(summary.statutesCited));
      assert.ok(Array.isArray(summary.precedentsApplied));
      assert.ok(summary.executiveHeadnote);
      assert.equal(summary.summaryType, 'HEADNOTE_STRUCTURED_SUMMARY');
    });

    it('should resolve judgment summary by neutral citation', async () => {
      const res = await fetch(`${BASE_URL}/judgments/2022 INSC 707/summary`, {
        headers: { Authorization: `Bearer ${lawyerToken}` },
      });
      assert.equal(res.status, 200);
      const body = await res.json();
      assert.equal(body.success, true);
      assert.equal(body.data.summary.neutralCitation, '2022 INSC 707');
    });
  });

  describe('5. Search & Faceted Query Verification on /api/v1/judgments/search', () => {
    it('should support search by court, classification, and text query with pagination', async () => {
      const res = await fetch(
        `${BASE_URL}/judgments/search?court=Supreme Court of India&classification=binding&page=1&limit=5`,
        {
          headers: { Authorization: `Bearer ${lawyerToken}` },
        }
      );
      assert.equal(res.status, 200);
      const body = await res.json();
      assert.equal(body.success, true);
      assert.ok(Array.isArray(body.data.judgments));
      assert.ok(body.data.pagination);
      assert.equal(body.data.pagination.page, 1);
    });

    it('should support search by neutral citation', async () => {
      const res = await fetch(`${BASE_URL}/judgments/search?citation=2017 INSC 644`, {
        headers: { Authorization: `Bearer ${lawyerToken}` },
      });
      assert.equal(res.status, 200);
      const body = await res.json();
      assert.equal(body.success, true);
      assert.ok(body.data.judgments.length > 0);
      assert.equal(body.data.judgments[0].neutralCitation, '2017 INSC 644');
    });
  });
});
