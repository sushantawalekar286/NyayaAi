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
    process.env.AI_SERVICE_URL = 'http://127.0.0.1:0';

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

    it('should authorize a case member and report AI unavailability without fallback content', async () => {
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
      assert.equal(res.status, 503);
      const body = await res.json();
      assert.equal(body.success, false);
      assert.equal(body.error.code, 'AI_SERVICE_UNAVAILABLE');
      assert.equal(body.error.message, 'AI Intelligence legal research service is temporarily unreachable.');
      assert.equal(body.data, undefined);
    });

    it('should authorize a case owner and report AI unavailability without fallback content', async () => {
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
      assert.equal(res.status, 503);
      const body = await res.json();
      assert.equal(body.success, false);
      assert.equal(body.error.code, 'AI_SERVICE_UNAVAILABLE');
      assert.equal(body.error.message, 'AI Intelligence legal research service is temporarily unreachable.');
      assert.equal(body.data, undefined);
    });
  });

  describe('3. Global Legal Research Synthesis', () => {
    it('should surface AI service unavailability instead of returning synthesized fallback content', async () => {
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
      assert.equal(res.status, 503);
      const body = await res.json();
      assert.equal(body.success, false);
      assert.equal(body.error.code, 'AI_SERVICE_UNAVAILABLE');
      assert.equal(body.error.message, 'AI Intelligence legal research service is temporarily unreachable.');
      assert.equal(body.data, undefined);
    });

    it('should surface AI service unavailability on the /synthesize alias', async () => {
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
      assert.equal(res.status, 503);
      const body = await res.json();
      assert.equal(body.success, false);
      assert.equal(body.error.code, 'AI_SERVICE_UNAVAILABLE');
      assert.equal(body.error.message, 'AI Intelligence legal research service is temporarily unreachable.');
      assert.equal(body.data, undefined);
    });

    it('should preserve the safe upstream analysis error message', async () => {
      const upstreamMessage = 'NVIDIA Nemotron returned an invalid structured analysis; no legal findings were accepted.';
      const mockAiServer = http.createServer((req, res) => {
        req.resume();
        req.on('end', () => {
          res.writeHead(502, { 'Content-Type': 'application/json' });
          res.end(JSON.stringify({ detail: upstreamMessage }));
        });
      });
      await new Promise((resolve) => mockAiServer.listen(0, '127.0.0.1', resolve));
      const { port } = mockAiServer.address();
      const previousAiServiceUrl = process.env.AI_SERVICE_URL;
      process.env.AI_SERVICE_URL = `http://127.0.0.1:${port}`;

      try {
        const res = await fetch(`${BASE_URL}/research/assistant`, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${lawyerToken}`,
          },
          body: JSON.stringify({ query: 'A valid legal research question about arrest safeguards' }),
        });
        assert.equal(res.status, 502);
        const body = await res.json();
        assert.equal(body.error.code, 'AI_RESEARCH_FAILED');
        assert.equal(body.error.message, upstreamMessage);
        assert.equal(body.data, undefined);
      } finally {
        process.env.AI_SERVICE_URL = previousAiServiceUrl;
        await new Promise((resolve, reject) => {
          mockAiServer.close((error) => (error ? reject(error) : resolve()));
        });
      }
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

  describe('6. Situation-Based Research Gateway', () => {
    it('should require authentication for situation research', async () => {
      const res = await fetch(`${BASE_URL}/research/situation`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ situation: 'A sufficiently long situation description.' }),
      });
      assert.equal(res.status, 401);
    });

    it('should reject missing or short situation text without invoking the AI service', async () => {
      const res = await fetch(`${BASE_URL}/research/situation`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${lawyerToken}`,
        },
        body: JSON.stringify({ situation: 'short' }),
      });
      assert.equal(res.status, 400);
      const body = await res.json();
      assert.equal(body.error.code, 'VALIDATION_ERROR');
    });

    it('should allow optional details to be omitted but validate supplied field types', async () => {
      const res = await fetch(`${BASE_URL}/research/situation`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${lawyerToken}`,
        },
        body: JSON.stringify({
          situation: 'A sufficiently long situation description.',
          evidenceAvailable: 42,
        }),
      });
      assert.equal(res.status, 400);
      const body = await res.json();
      assert.equal(body.error.code, 'VALIDATION_ERROR');
    });

    it('should forward each current situation and surface AI failures without a static success', async () => {
      const previousAiUrl = process.env.AI_SERVICE_URL;
      const previousAiSecret = process.env.AI_SERVICE_SECRET;
      const received = [];
      let aiStatus = 200;
      const aiServer = http.createServer((request, response) => {
        let body = '';
        request.setEncoding('utf8');
        request.on('data', (chunk) => {
          body += chunk;
        });
        request.on('end', () => {
          const payload = JSON.parse(body);
          received.push({
            payload,
            requestId: request.headers['x-research-request-id'],
          });
          response.writeHead(aiStatus, { 'Content-Type': 'application/json' });
          response.end(JSON.stringify(
            aiStatus === 200
              ? { situationSummary: `Processed: ${payload.situation}` }
              : { detail: 'Test AI service unavailable.' }
          ));
        });
      });

      await new Promise((resolve) => aiServer.listen(0, '127.0.0.1', resolve));
      const aiAddress = aiServer.address();
      process.env.AI_SERVICE_URL = `http://127.0.0.1:${aiAddress.port}`;
      process.env.AI_SERVICE_SECRET = 'test-situation-research-secret';

      try {
        const situations = [
          'A person is arrested without being informed of the grounds of arrest. His family is not informed, and he is allegedly kept in custody without being produced before a magistrate within 24 hours.',
          'A person purchases a residential property through a registered sale deed. Several months later, another person claims ownership of the same property using an older agreement. The buyer discovers that the seller may have concealed an existing dispute.',
          "A student receives a phone call from someone claiming to be a bank officer. The caller asks the student to share an OTP to verify the bank account. After sharing it, ₹45,000 is transferred from the student's account without authorization. The student has transaction records and call details.",
        ];

        const responses = [];
        for (const situation of situations) {
          const response = await fetch(`${BASE_URL}/research/situation`, {
            method: 'POST',
            headers: {
              'Content-Type': 'application/json',
              Authorization: `Bearer ${lawyerToken}`,
            },
            body: JSON.stringify({ situation }),
          });
          const body = await response.json();
          responses.push({ response, body, situation });
        }

        assert.equal(received.length, situations.length);
        for (let index = 0; index < situations.length; index += 1) {
          const { response, body, situation } = responses[index];
          assert.equal(response.status, 200);
          assert.equal(received[index].payload.situation, situation);
          assert.equal(body.data.situationSummary, `Processed: ${situation}`);
          assert.equal(body.requestId, received[index].requestId);
          assert.match(body.requestId, /^[0-9a-f-]{36}$/i);
          assert.equal(response.headers.get('x-research-request-id'), body.requestId);
        }
        assert.equal(new Set(responses.map(({ body }) => body.data.situationSummary)).size, 3);

        aiStatus = 503;
        const upstreamFailure = await fetch(`${BASE_URL}/research/situation`, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${lawyerToken}`,
          },
          body: JSON.stringify({ situation: situations[0] }),
        });
        const upstreamFailureBody = await upstreamFailure.json();
        assert.equal(upstreamFailure.status, 503);
        assert.equal(upstreamFailureBody.success, false);
        assert.equal(upstreamFailureBody.data, undefined);
        assert.equal(
          upstreamFailureBody.requestId,
          upstreamFailure.headers.get('x-research-request-id')
        );

        process.env.AI_SERVICE_URL = 'http://127.0.0.1:0';
        for (let index = 0; index < situations.length; index += 1) {
          const response = await fetch(`${BASE_URL}/research/situation`, {
            method: 'POST',
            headers: {
              'Content-Type': 'application/json',
              Authorization: `Bearer ${lawyerToken}`,
            },
            body: JSON.stringify({ situation: situations[index] }),
          });
          const body = await response.json();
          assert.equal(response.status, 503);
          assert.equal(body.success, false);
          assert.equal(body.data, undefined);
          assert.equal(body.requestId, response.headers.get('x-research-request-id'));
          console.info(
            `[P0.15.2] test-${String.fromCharCode(65 + index)} ` +
            `status=${response.status} requestId=${body.requestId}`
          );
        }
      } finally {
        if (previousAiUrl === undefined) delete process.env.AI_SERVICE_URL;
        else process.env.AI_SERVICE_URL = previousAiUrl;
        if (previousAiSecret === undefined) delete process.env.AI_SERVICE_SECRET;
        else process.env.AI_SERVICE_SECRET = previousAiSecret;
        await new Promise((resolve, reject) => {
          aiServer.close((error) => (error ? reject(error) : resolve()));
        });
      }
    });
  });
});
