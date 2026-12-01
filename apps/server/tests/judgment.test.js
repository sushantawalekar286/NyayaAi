import { describe, it, before, after } from 'node:test';
import assert from 'node:assert/strict';
import mongoose from 'mongoose';
import http from 'node:http';
import app from '../src/app.js';
import User from '../src/models/User.js';
import LegalSource from '../src/models/LegalSource.js';
import Judgment from '../src/models/Judgment.js';
import { seedJudgments } from '../src/scripts/seedJudgments.js';

const TEST_PORT = 5059;
const BASE_URL = `http://localhost:${TEST_PORT}/api/v1`;
const TEST_DB_URI = 'mongodb://localhost:27017/nyaya_ai_judgment_test';

let server;
let lawyerToken = null;
let citizenToken = null;
let puttaswamyId = null;
let mpSharmaId = null;
let satenderAntilId = null;

describe('NyayaAI Phase 7: Case Law Research & Precedent Analysis Test Suite', () => {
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

    // Start test server
    await new Promise((resolve) => {
      server = http.createServer(app).listen(TEST_PORT, resolve);
    });

    const passHash = await User.hashPassword('Password@123');

    // Create Lawyer user
    await User.create({
      fullName: 'Adv. Rajeshwar Sharma',
      email: 'lawyer.judgment@nyaya-ai.in',
      passwordHash: passHash,
      role: 'Lawyer',
      isActive: true,
      isVerified: true,
      barRegistrationNumber: 'D/1998/2021',
      barState: 'Delhi',
    });

    const lawyerRes = await fetch(`${BASE_URL}/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: 'lawyer.judgment@nyaya-ai.in', password: 'Password@123' }),
    });
    lawyerToken = (await lawyerRes.json()).data?.accessToken;

    // Create Citizen user
    await User.create({
      fullName: 'Sunita Verma',
      email: 'citizen.judgment@nyaya-ai.in',
      passwordHash: passHash,
      role: 'Citizen',
      isActive: true,
      isVerified: true,
    });

    const citizenRes = await fetch(`${BASE_URL}/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: 'citizen.judgment@nyaya-ai.in', password: 'Password@123' }),
    });
    citizenToken = (await citizenRes.json()).data?.accessToken;

    // Seed test database with landmark judgments
    const seeded = await seedJudgments(true);
    for (const j of seeded) {
      if (j.neutralCitation === '2017 INSC 644') puttaswamyId = j._id.toString();
      if (j.neutralCitation === '1954 INSC 25') mpSharmaId = j._id.toString();
      if (j.neutralCitation === '2022 INSC 707') satenderAntilId = j._id.toString();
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
      await mongoose.disconnect();
    }
  });

  describe('1. Authentication & Security Guardrails', () => {
    it('should reject unauthenticated request to /api/v1/judgments/search with 401', async () => {
      const res = await fetch(`${BASE_URL}/judgments/search`);
      assert.equal(res.status, 401);
      const data = await res.json();
      assert.equal(data.success, false);
      assert.equal(data.error.code, 'UNAUTHORIZED');
    });

    it('should permit authenticated Lawyer to access judgment search', async () => {
      const res = await fetch(`${BASE_URL}/judgments/search`, {
        headers: { Authorization: `Bearer ${lawyerToken}` },
      });
      assert.equal(res.status, 200);
      const data = await res.json();
      assert.equal(data.success, true);
      assert.ok(Array.isArray(data.data.judgments));
      assert.equal(data.data.judgments.length, 6);
    });

    it('should permit authenticated Citizen to access judgment search', async () => {
      const res = await fetch(`${BASE_URL}/judgments/search`, {
        headers: { Authorization: `Bearer ${citizenToken}` },
      });
      assert.equal(res.status, 200);
      const data = await res.json();
      assert.equal(data.success, true);
    });
  });

  describe('2. Filtered Judgment Search (/api/v1/judgments/search)', () => {
    it('should filter judgments by court', async () => {
      const res = await fetch(`${BASE_URL}/judgments/search?court=Supreme Court of India`, {
        headers: { Authorization: `Bearer ${lawyerToken}` },
      });
      assert.equal(res.status, 200);
      const data = await res.json();
      assert.equal(data.data.judgments.length, 6);
      assert.ok(data.data.judgments.every((j) => j.court === 'Supreme Court of India'));
    });

    it('should filter judgments by year range (e.g. 2017 to 2024)', async () => {
      const res = await fetch(`${BASE_URL}/judgments/search?yearFrom=2017&yearTo=2024`, {
        headers: { Authorization: `Bearer ${lawyerToken}` },
      });
      assert.equal(res.status, 200);
      const data = await res.json();
      // Should find Puttaswamy (2017), Navtej Johar (2018), Satender Antil (2022)
      assert.equal(data.data.judgments.length, 3);
    });

    it('should filter judgments by precedent classification: overruled', async () => {
      const res = await fetch(`${BASE_URL}/judgments/search?classification=overruled`, {
        headers: { Authorization: `Bearer ${lawyerToken}` },
      });
      assert.equal(res.status, 200);
      const data = await res.json();
      assert.equal(data.data.judgments.length, 1);
      assert.equal(data.data.judgments[0].neutralCitation, '1954 INSC 25');
    });

    it('should filter judgments by bench member (Chandrachud)', async () => {
      const res = await fetch(`${BASE_URL}/judgments/search?bench=Chandrachud`, {
        headers: { Authorization: `Bearer ${lawyerToken}` },
      });
      assert.equal(res.status, 200);
      const data = await res.json();
      // Y.V. Chandrachud in Maneka Gandhi (1978); D.Y. Chandrachud in Puttaswamy (2017) & Navtej Johar (2018)
      assert.ok(data.data.judgments.length >= 2);
    });

    it('should filter judgments by citation (2017 INSC 644)', async () => {
      const res = await fetch(`${BASE_URL}/judgments/search?citation=2017 INSC 644`, {
        headers: { Authorization: `Bearer ${lawyerToken}` },
      });
      assert.equal(res.status, 200);
      const data = await res.json();
      assert.equal(data.data.judgments.length, 1);
      assert.equal(data.data.judgments[0].neutralCitation, '2017 INSC 644');
    });

    it('should filter judgments by free-text keyword: privacy', async () => {
      const res = await fetch(`${BASE_URL}/judgments/search?q=privacy`, {
        headers: { Authorization: `Bearer ${lawyerToken}` },
      });
      assert.equal(res.status, 200);
      const data = await res.json();
      assert.ok(data.data.judgments.length >= 2); // Puttaswamy and M.P. Sharma
    });
  });

  describe('3. Single Judgment Retrieval (/api/v1/judgments/:id)', () => {
    it('should retrieve single judgment details by ID with populated legal source', async () => {
      const res = await fetch(`${BASE_URL}/judgments/${puttaswamyId}`, {
        headers: { Authorization: `Bearer ${lawyerToken}` },
      });
      assert.equal(res.status, 200);
      const data = await res.json();
      assert.equal(data.success, true);
      assert.equal(data.data.judgment.caseName, 'Justice K.S. Puttaswamy (Retd.) v. Union of India');
      assert.equal(data.data.judgment.benchMembers.length, 9);
      assert.equal(data.data.judgment.precedentsCited.length, 3);
      assert.ok(data.data.judgment.sourceId);
      assert.equal(data.data.judgment.sourceId.issuingAuthority, 'Supreme Court of India');
    });

    it('should return 404 for non-existent judgment ID', async () => {
      const fakeId = new mongoose.Types.ObjectId();
      const res = await fetch(`${BASE_URL}/judgments/${fakeId}`, {
        headers: { Authorization: `Bearer ${lawyerToken}` },
      });
      assert.equal(res.status, 404);
      const data = await res.json();
      assert.equal(data.success, false);
      assert.equal(data.error.code, 'NOT_FOUND');
    });
  });

  describe('4. Statute-to-Case Linking (/api/v1/judgments/by-statute)', () => {
    it('should reject request missing act or section with 400', async () => {
      const res = await fetch(`${BASE_URL}/judgments/by-statute?act=BNSS`, {
        headers: { Authorization: `Bearer ${lawyerToken}` },
      });
      assert.equal(res.status, 400);
      const data = await res.json();
      assert.equal(data.error.code, 'VALIDATION_ERROR');
    });

    it('should link modern statute BNSS Section 35 to Satender Kumar Antil and D.K. Basu via statutory continuity', async () => {
      const res = await fetch(`${BASE_URL}/judgments/by-statute?act=BNSS 2023&section=35`, {
        headers: { Authorization: `Bearer ${lawyerToken}` },
      });
      assert.equal(res.status, 200);
      const data = await res.json();
      assert.equal(data.success, true);
      assert.equal(data.data.targetStatute.standardCode, 'BNSS');
      assert.ok(data.data.targetStatute.historicalEquivalent.includes('CrPC 1973'));
      assert.ok(data.data.precedents.length >= 2);

      const caseNames = data.data.precedents.map((p) => p.caseName);
      assert.ok(caseNames.some((name) => name.includes('Satender Kumar Antil')));
      assert.ok(caseNames.some((name) => name.includes('D.K. Basu')));
    });

    it('should link Constitution of India Article 21 to landmark privacy and liberty precedents', async () => {
      const res = await fetch(`${BASE_URL}/judgments/by-statute?act=Constitution of India&section=21`, {
        headers: { Authorization: `Bearer ${lawyerToken}` },
      });
      assert.equal(res.status, 200);
      const data = await res.json();
      assert.ok(data.data.precedents.length >= 4);
    });
  });

  describe('5. Side-by-Side Judgment Comparison (/api/v1/judgments/compare)', () => {
    it('should reject request with missing judgment IDs (400 Bad Request)', async () => {
      const res = await fetch(`${BASE_URL}/judgments/compare`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${lawyerToken}`,
        },
        body: JSON.stringify({ judgmentId1: puttaswamyId }),
      });
      assert.equal(res.status, 400);
      const data = await res.json();
      assert.equal(data.error.code, 'VALIDATION_ERROR');
    });

    it('should generate comparison matrix between Puttaswamy (Binding) and M.P. Sharma (Overruled)', async () => {
      const res = await fetch(`${BASE_URL}/judgments/compare`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${lawyerToken}`,
        },
        body: JSON.stringify({
          judgmentId1: puttaswamyId,
          judgmentId2: mpSharmaId,
          issueContext: 'Fundamental Right to Privacy under Part III',
        }),
      });

      assert.equal(res.status, 200);
      const data = await res.json();
      assert.equal(data.success, true);

      const matrix = data.data.comparisonMatrix;
      assert.equal(matrix.judgment1.caseName, 'Justice K.S. Puttaswamy (Retd.) v. Union of India');
      assert.equal(matrix.judgment1.benchStrength, 9);
      assert.equal(matrix.judgment1.status, 'binding');

      assert.ok(matrix.judgment2.caseName.includes('M.P. Sharma'));
      assert.equal(matrix.judgment2.benchStrength, 8);
      assert.equal(matrix.judgment2.status, 'overruled');

      // Verify hierarchical relationship analysis
      assert.ok(matrix.comparativeAnalysis.hierarchyEffect.includes('prevailing binding law'));
      assert.ok(matrix.comparativeAnalysis.hierarchyEffect.includes('overruled'));
      assert.ok(matrix.comparativeAnalysis.governingAuthority.includes('Puttaswamy'));
    });
  });

  describe('6. Semantic Judgment Search (/api/v1/judgments/semantic-search)', () => {
    it('should reject empty search query with 400 Bad Request', async () => {
      const res = await fetch(`${BASE_URL}/judgments/semantic-search`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${lawyerToken}`,
        },
        body: JSON.stringify({ query: '   ' }),
      });
      assert.equal(res.status, 400);
      const data = await res.json();
      assert.equal(data.error.code, 'VALIDATION_ERROR');
    });

    it('should perform semantic search and return results with score and provenance', async () => {
      const res = await fetch(`${BASE_URL}/judgments/semantic-search`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${lawyerToken}`,
        },
        body: JSON.stringify({
          query: 'Right to privacy and personal dignity under Article 21',
          limit: 5,
        }),
      });
      assert.equal(res.status, 200);
      const data = await res.json();
      assert.equal(data.success, true);
      assert.ok(data.data.results.length > 0);
      assert.ok(data.data.retrievalMode);
      assert.ok(data.data.results[0].caseName);
      assert.ok(data.data.results[0].score !== undefined);
    });
  });

  describe('7. Precedent Finder & Legal Authority Synthesis (/api/v1/judgments/precedent-finder)', () => {
    it('should reject short legal issue description with 400', async () => {
      const res = await fetch(`${BASE_URL}/judgments/precedent-finder`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${lawyerToken}`,
        },
        body: JSON.stringify({ legalIssue: 'a' }),
      });
      assert.equal(res.status, 400);
      const data = await res.json();
      assert.equal(data.error.code, 'VALIDATION_ERROR');
    });

    it('should discover relevant precedents for bail and arrest guidelines', async () => {
      const res = await fetch(`${BASE_URL}/judgments/precedent-finder`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${lawyerToken}`,
        },
        body: JSON.stringify({
          legalIssue: 'Guidelines on arrest notice under Section 41A and grant of bail',
          maxResults: 3,
        }),
      });
      assert.equal(res.status, 200);
      const data = await res.json();
      assert.equal(data.success, true);
      assert.ok(data.data.precedents.length > 0);

      const precedent = data.data.precedents[0];
      assert.ok(precedent.caseName);
      assert.ok(precedent.court);
      assert.ok(precedent.classification);
      assert.ok(precedent.relevanceExplanation);
      assert.ok(precedent.ratioDecidendi !== undefined);
    });
  });
});
