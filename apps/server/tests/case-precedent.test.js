import { describe, it, before, after } from 'node:test';
import assert from 'node:assert/strict';
import mongoose from 'mongoose';
import http from 'node:http';
import app from '../src/app.js';
import User from '../src/models/User.js';
import Case from '../src/models/Case.js';
import CaseMember from '../src/models/CaseMember.js';
import CaseIssue from '../src/models/CaseIssue.js';
import Judgment from '../src/models/Judgment.js';
import CasePrecedent from '../src/models/CasePrecedent.js';
import AuditLog from '../src/models/AuditLog.js';
import { seedJudgments } from '../src/scripts/seedJudgments.js';

const TEST_PORT = 5063;
const BASE_URL = `http://localhost:${TEST_PORT}/api/v1`;
const TEST_DB_URI = 'mongodb://localhost:27017/nyaya_ai_case_precedent_test';

let server;
let ownerToken = null;
let strategistToken = null;
let viewerToken = null;
let strangerToken = null;

let ownerUser = null;
let strategistUser = null;
let viewerUser = null;
let strangerUser = null;

let caseOneId = null;
let caseTwoId = null;
let issueCaseOneId = null;
let issueCaseTwoId = null;
let judgmentSatenderId = null;
let judgmentPuttaswamyId = null;

describe('NyayaAI Phase 10: Case-Linked Precedent Persistence Test Suite', () => {
  before(async () => {
    process.env.NODE_ENV = 'test';
    process.env.JWT_SECRET = 'test-suite-super-secret-jwt-key-min-32-chars-long';
    process.env.COOKIE_SECRET = 'test-suite-cookie-secret-min-32-chars-long';

    if (mongoose.connection.readyState === 0) {
      await mongoose.connect(TEST_DB_URI, { serverSelectionTimeoutMS: 5000 });
    }

    // Clean test database
    await User.deleteMany({});
    await Case.deleteMany({});
    await CaseMember.deleteMany({});
    await CaseIssue.deleteMany({});
    await Judgment.deleteMany({});
    await CasePrecedent.deleteMany({});
    await AuditLog.deleteMany({});

    // Start server
    await new Promise((resolve) => {
      server = http.createServer(app).listen(TEST_PORT, resolve);
    });

    const passHash = await User.hashPassword('Password@123');

    // 1. Owner User
    ownerUser = await User.create({
      fullName: 'Adv. Siddhartha Dave',
      email: 'siddhartha.dave@nyaya-ai.in',
      passwordHash: passHash,
      role: 'Lawyer',
      isActive: true,
      isVerified: true,
      barRegistrationNumber: 'D/1234/2010',
      barState: 'Delhi',
    });
    const ownerRes = await fetch(`${BASE_URL}/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: 'siddhartha.dave@nyaya-ai.in', password: 'Password@123' }),
    });
    ownerToken = (await ownerRes.json()).data?.accessToken;

    // 2. Strategist User (Collaborator with edit_strategy)
    strategistUser = await User.create({
      fullName: 'Adv. Rohini Sen',
      email: 'rohini.sen@nyaya-ai.in',
      passwordHash: passHash,
      role: 'Lawyer',
      isActive: true,
      isVerified: true,
      barRegistrationNumber: 'MAH/5678/2015',
      barState: 'Maharashtra',
    });
    const stratRes = await fetch(`${BASE_URL}/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: 'rohini.sen@nyaya-ai.in', password: 'Password@123' }),
    });
    strategistToken = (await stratRes.json()).data?.accessToken;

    // 3. Viewer User (Collaborator without edit_strategy, only view_research)
    viewerUser = await User.create({
      fullName: 'Karan Mehra',
      email: 'karan.mehra@nyaya-ai.in',
      passwordHash: passHash,
      role: 'Law Student',
      isActive: true,
      isVerified: true,
    });
    const viewerRes = await fetch(`${BASE_URL}/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: 'karan.mehra@nyaya-ai.in', password: 'Password@123' }),
    });
    viewerToken = (await viewerRes.json()).data?.accessToken;

    // 4. Stranger Lawyer (Case Workshop access, but no case membership)
    strangerUser = await User.create({
      fullName: 'Third Party Stranger',
      email: 'stranger.precedent@nyaya-ai.in',
      passwordHash: passHash,
      role: 'Lawyer',
      isActive: true,
      isVerified: true,
    });
    const strangerRes = await fetch(`${BASE_URL}/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: 'stranger.precedent@nyaya-ai.in', password: 'Password@123' }),
    });
    strangerToken = (await strangerRes.json()).data?.accessToken;

    // 5. Seed Judgments
    const seeded = await seedJudgments(true);
    for (const j of seeded) {
      if (j.neutralCitation === '2022 INSC 707') judgmentSatenderId = j._id.toString();
      if (j.neutralCitation === '2017 INSC 644') judgmentPuttaswamyId = j._id.toString();
    }

    // 6. Create Case One (Owned by ownerUser)
    const caseOne = await Case.create({
      ownerId: ownerUser._id,
      caseRefNumber: 'NYA-CRIM-2026-0101',
      title: 'State v. Rahul Mehta (Bail Application)',
      court: 'High Court of Delhi',
      caseType: 'Criminal',
      clientName: 'Rahul Mehta',
      opposingParty: 'State of NCT of Delhi',
      description: 'Section 41A non-compliance and bail entitlement.',
      status: 'Active',
    });
    caseOneId = caseOne._id.toString();

    // 7. Create Case Two (Owned by strangerUser)
    const caseTwo = await Case.create({
      ownerId: strangerUser._id,
      caseRefNumber: 'NYA-CIV-2026-0202',
      title: 'Mehta Properties v. State Bank',
      court: 'High Court of Bombay',
      caseType: 'Civil',
      clientName: 'Mehta Properties',
      opposingParty: 'State Bank',
      description: 'Property mortgage dispute.',
      status: 'Active',
    });
    caseTwoId = caseTwo._id.toString();

    // 8. Add Memberships for Case One
    await CaseMember.create({
      caseId: caseOne._id,
      userId: strategistUser._id,
      invitedBy: ownerUser._id,
      role: 'associate',
      status: 'Accepted',
      permissions: ['view_documents', 'view_research', 'edit_strategy', 'manage_documents'],
    });

    await CaseMember.create({
      caseId: caseOne._id,
      userId: viewerUser._id,
      invitedBy: ownerUser._id,
      role: 'viewer',
      status: 'Accepted',
      permissions: ['view_documents', 'view_research'],
    });

    // 9. Create Framed Issues
    const issueOne = await CaseIssue.create({
      caseId: caseOne._id,
      ownerId: ownerUser._id,
      title: 'Mandatory nature of Section 41A CrPC notice prior to arrest',
      description: 'Whether arrest without notice under Section 41A CrPC is illegal and warrants bail.',
      issueCategory: 'Procedural Compliance',
      status: 'Framed',
      priority: 'High',
    });
    issueCaseOneId = issueOne._id.toString();

    const issueTwo = await CaseIssue.create({
      caseId: caseTwo._id,
      ownerId: strangerUser._id,
      title: 'Mortgage redemption under Transfer of Property Act',
      description: 'Right of mortgagor to redeem property upon clearing debt obligations.',
      issueCategory: 'Substantive Law',
      status: 'Framed',
      priority: 'Medium',
    });
    issueCaseTwoId = issueTwo._id.toString();
  });

  after(async () => {
    if (server) {
      await new Promise((resolve) => server.close(resolve));
    }
    if (mongoose.connection.readyState !== 0) {
      await User.deleteMany({});
      await Case.deleteMany({});
      await CaseMember.deleteMany({});
      await CaseIssue.deleteMany({});
      await Judgment.deleteMany({});
      await CasePrecedent.deleteMany({});
      await AuditLog.deleteMany({});
      await mongoose.disconnect();
    }
  });

  describe('1. Authentication and Authorization on Precedent Attachment', () => {
    it('should reject unauthenticated requests with 401', async () => {
      const res = await fetch(`${BASE_URL}/cases/${caseOneId}/precedents`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          judgmentId: judgmentSatenderId,
          relevanceRationale: 'Binding precedent on mandatory notice under 41A.',
        }),
      });
      assert.equal(res.status, 401);
    });

    it('should reject stranger with 403 FORBIDDEN when attempting to attach to foreign case', async () => {
      const res = await fetch(`${BASE_URL}/cases/${caseOneId}/precedents`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${strangerToken}`,
        },
        body: JSON.stringify({
          judgmentId: judgmentSatenderId,
          relevanceRationale: 'Unauthorized attempt to link precedent.',
        }),
      });
      assert.equal(res.status, 403);
      const data = await res.json();
      assert.equal(data.error.code, 'FORBIDDEN');
    });

    it('should reject collaborator lacking edit_strategy permission with 403 INSUFFICIENT_CASE_PERMISSIONS', async () => {
      const res = await fetch(`${BASE_URL}/cases/${caseOneId}/precedents`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${viewerToken}`,
        },
        body: JSON.stringify({
          judgmentId: judgmentSatenderId,
          relevanceRationale: 'Attempt by viewer to modify case strategy.',
        }),
      });
      assert.equal(res.status, 403);
      const data = await res.json();
      assert.equal(data.error.code, 'INSUFFICIENT_CASE_PERMISSIONS');
    });
  });

  describe('2. Cross-Collection Validation & Security', () => {
    it('should reject invalid judgmentId format with 400 INVALID_ID', async () => {
      const res = await fetch(`${BASE_URL}/cases/${caseOneId}/precedents`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${ownerToken}`,
        },
        body: JSON.stringify({
          judgmentId: 'not-a-valid-mongo-id',
          relevanceRationale: 'Testing invalid judgment id format.',
        }),
      });
      assert.equal(res.status, 400);
      const data = await res.json();
      assert.equal(data.error.code, 'INVALID_ID');
    });

    it('should reject non-existent judgmentId with 404 JUDGMENT_NOT_FOUND', async () => {
      const fakeJudgmentId = new mongoose.Types.ObjectId().toString();
      const res = await fetch(`${BASE_URL}/cases/${caseOneId}/precedents`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${ownerToken}`,
        },
        body: JSON.stringify({
          judgmentId: fakeJudgmentId,
          relevanceRationale: 'Testing non existent judgment reference.',
        }),
      });
      assert.equal(res.status, 404);
      const data = await res.json();
      assert.equal(data.error.code, 'JUDGMENT_NOT_FOUND');
    });

    it('should reject non-existent relatedIssueId with 404 ISSUE_NOT_FOUND', async () => {
      const fakeIssueId = new mongoose.Types.ObjectId().toString();
      const res = await fetch(`${BASE_URL}/cases/${caseOneId}/precedents`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${ownerToken}`,
        },
        body: JSON.stringify({
          judgmentId: judgmentSatenderId,
          relatedIssueId: fakeIssueId,
          relevanceRationale: 'Testing non existent issue reference.',
        }),
      });
      assert.equal(res.status, 404);
      const data = await res.json();
      assert.equal(data.error.code, 'ISSUE_NOT_FOUND');
    });

    it('should reject foreign relatedIssueId from another case with 403 CROSS_CASE_REFERENCE_FORBIDDEN', async () => {
      const res = await fetch(`${BASE_URL}/cases/${caseOneId}/precedents`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${ownerToken}`,
        },
        body: JSON.stringify({
          judgmentId: judgmentSatenderId,
          relatedIssueId: issueCaseTwoId, // Belongs to Case Two!
          relevanceRationale: 'Attempt to associate issue from another case.',
        }),
      });
      assert.equal(res.status, 403);
      const data = await res.json();
      assert.equal(data.error.code, 'CROSS_CASE_REFERENCE_FORBIDDEN');
    });

    it('should reject invalid paragraph references against judgment metadata with 400 INVALID_PARAGRAPH_REFERENCE', async () => {
      const res = await fetch(`${BASE_URL}/cases/${caseOneId}/precedents`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${ownerToken}`,
        },
        body: JSON.stringify({
          judgmentId: judgmentSatenderId,
          keyParagraphNumbers: [26, 9999], // 9999 does not exist in Satender Antil!
          relevanceRationale: 'Invalid paragraph reference validation test.',
        }),
      });
      assert.equal(res.status, 400);
      const data = await res.json();
      assert.equal(data.error.code, 'INVALID_PARAGRAPH_REFERENCE');
    });
  });

  describe('3. Successful Attachment & Idempotency Rules', () => {
    let attachedPrecedentId = null;

    it('should successfully attach precedent with valid paragraph references and derive ownerId and attachedBy', async () => {
      const res = await fetch(`${BASE_URL}/cases/${caseOneId}/precedents`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${strategistToken}`,
        },
        body: JSON.stringify({
          judgmentId: judgmentSatenderId,
          relatedIssueId: issueCaseOneId,
          relevanceRationale: 'Mandatory Supreme Court ruling directing compliance with 41A CrPC before arrest.',
          keyParagraphNumbers: [26, 73],
          precedentTreatment: 'relied_upon',
        }),
      });

      assert.equal(res.status, 201);
      const body = await res.json();
      assert.equal(body.success, true);
      const precedent = body.data.precedent;

      attachedPrecedentId = precedent._id;
      assert.equal(precedent.caseId, caseOneId);
      assert.equal(precedent.ownerId, ownerUser._id.toString()); // Derived from Case, NOT strategistUser
      assert.equal(precedent.attachedBy._id, strategistUser._id.toString()); // Derived from auth token
      assert.equal(precedent.precedentTreatment, 'relied_upon');
      assert.deepEqual(precedent.keyParagraphNumbers, [26, 73]);
      assert.equal(precedent.status, 'Active');

      // Verify canonical Judgment record was NOT modified
      const originalJudgment = await Judgment.findById(judgmentSatenderId).lean();
      assert.equal(originalJudgment.caseName, 'Satender Kumar Antil v. Central Bureau of Investigation');
    });

    it('should reject duplicate attachment for the exact same judgment and issue with 409 DUPLICATE_CASE_PRECEDENT', async () => {
      const res = await fetch(`${BASE_URL}/cases/${caseOneId}/precedents`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${ownerToken}`,
        },
        body: JSON.stringify({
          judgmentId: judgmentSatenderId,
          relatedIssueId: issueCaseOneId,
          relevanceRationale: 'Duplicate attempt to attach the exact same precedent to the exact same issue.',
        }),
      });

      assert.equal(res.status, 409);
      const body = await res.json();
      assert.equal(body.error.code, 'DUPLICATE_CASE_PRECEDENT');
    });

    it('should permit attaching the same judgment to a different issue or general case matter', async () => {
      const res = await fetch(`${BASE_URL}/cases/${caseOneId}/precedents`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${ownerToken}`,
        },
        body: JSON.stringify({
          judgmentId: judgmentSatenderId,
          relatedIssueId: null, // General case attachment without specific issue
          relevanceRationale: 'General overarching bail precedent for the complete case docket.',
          precedentTreatment: 'binding',
        }),
      });

      assert.equal(res.status, 201);
      const body = await res.json();
      assert.equal(body.success, true);
    });
  });

  describe('4. List & Retrieval of Case Precedents', () => {
    it('should allow authorized viewer to list case precedents with populated judgment details', async () => {
      const res = await fetch(`${BASE_URL}/cases/${caseOneId}/precedents`, {
        headers: { Authorization: `Bearer ${viewerToken}` },
      });

      assert.equal(res.status, 200);
      const body = await res.json();
      assert.equal(body.success, true);
      assert.ok(Array.isArray(body.data.precedents));
      assert.equal(body.data.precedents.length, 2);

      const first = body.data.precedents[0];
      assert.ok(first.judgmentId);
      assert.ok(first.judgmentId.caseName);
      assert.ok(first.judgmentId.neutralCitation);
      assert.ok(first.attachedBy);
    });

    it('should filter precedents by treatment', async () => {
      const res = await fetch(`${BASE_URL}/cases/${caseOneId}/precedents?treatment=relied_upon`, {
        headers: { Authorization: `Bearer ${ownerToken}` },
      });

      assert.equal(res.status, 200);
      const body = await res.json();
      assert.equal(body.data.precedents.length, 1);
      assert.equal(body.data.precedents[0].precedentTreatment, 'relied_upon');
    });

    it('should filter precedents by related issue', async () => {
      const res = await fetch(`${BASE_URL}/cases/${caseOneId}/precedents?relatedIssueId=${issueCaseOneId}`, {
        headers: { Authorization: `Bearer ${ownerToken}` },
      });

      assert.equal(res.status, 200);
      const body = await res.json();
      assert.equal(body.data.precedents.length, 1);
      assert.equal(body.data.precedents[0].relatedIssueId._id, issueCaseOneId);
    });

    it('should prevent unauthorized stranger from listing another user case precedents', async () => {
      const res = await fetch(`${BASE_URL}/cases/${caseOneId}/precedents`, {
        headers: { Authorization: `Bearer ${strangerToken}` },
      });

      assert.equal(res.status, 403);
    });
  });

  describe('5. Precedent Updates & Soft Deletion', () => {
    let targetPrecedentId = null;

    before(async () => {
      const active = await CasePrecedent.findOne({ caseId: caseOneId, relatedIssueId: issueCaseOneId });
      targetPrecedentId = active._id.toString();
    });

    it('should reject update from user without edit_strategy permission', async () => {
      const res = await fetch(`${BASE_URL}/cases/${caseOneId}/precedents/${targetPrecedentId}`, {
        method: 'PATCH',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${viewerToken}`,
        },
        body: JSON.stringify({ relevanceRationale: 'Updated rationale by viewer.' }),
      });

      assert.equal(res.status, 403);
    });

    it('should allow authorized strategist to update rationale and treatment', async () => {
      const res = await fetch(`${BASE_URL}/cases/${caseOneId}/precedents/${targetPrecedentId}`, {
        method: 'PATCH',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${strategistToken}`,
        },
        body: JSON.stringify({
          relevanceRationale: 'Updated comprehensive legal rationale on Section 41A and Article 21.',
          precedentTreatment: 'binding',
          keyParagraphNumbers: [26, 73, 89],
        }),
      });

      assert.equal(res.status, 200);
      const body = await res.json();
      assert.equal(body.success, true);
      assert.equal(body.data.precedent.precedentTreatment, 'binding');
      assert.deepEqual(body.data.precedent.keyParagraphNumbers, [26, 73, 89]);
    });

    it('should soft-archive a precedent and exclude it from active listing', async () => {
      const res = await fetch(`${BASE_URL}/cases/${caseOneId}/precedents/${targetPrecedentId}`, {
        method: 'DELETE',
        headers: { Authorization: `Bearer ${ownerToken}` },
      });

      assert.equal(res.status, 200);
      const body = await res.json();
      assert.equal(body.data.status, 'Archived');

      // Verify active listing now contains only 1 active precedent
      const listRes = await fetch(`${BASE_URL}/cases/${caseOneId}/precedents`, {
        headers: { Authorization: `Bearer ${ownerToken}` },
      });
      const listBody = await listRes.json();
      assert.equal(listBody.data.precedents.length, 1);

      // Verify archived precedent is still preserved in database
      const dbPrecedent = await CasePrecedent.findById(targetPrecedentId);
      assert.ok(dbPrecedent);
      assert.equal(dbPrecedent.status, 'Archived');
    });

    it('should record audit events for all precedent mutations', async () => {
      const attachLog = await AuditLog.findOne({ action: 'CASE_PRECEDENT_ATTACH' });
      assert.ok(attachLog);

      const updateLog = await AuditLog.findOne({ action: 'CASE_PRECEDENT_UPDATE' });
      assert.ok(updateLog);

      const archiveLog = await AuditLog.findOne({ action: 'CASE_PRECEDENT_ARCHIVE' });
      assert.ok(archiveLog);
    });
  });
});
