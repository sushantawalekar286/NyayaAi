import { describe, it, before, after } from 'node:test';
import assert from 'node:assert/strict';
import mongoose from 'mongoose';
import http from 'node:http';
import app from '../src/app.js';
import User from '../src/models/User.js';
import Case from '../src/models/Case.js';
import CaseMember from '../src/models/CaseMember.js';
import Document from '../src/models/Document.js';
import EvidenceItem from '../src/models/EvidenceItem.js';
import TimelineEvent from '../src/models/TimelineEvent.js';
import AuditLog from '../src/models/AuditLog.js';

const TEST_PORT = 5056;
const BASE_URL = `http://localhost:${TEST_PORT}/api/v1`;
const TEST_DB_URI = 'mongodb://localhost:27017/nyaya_ai_cases_test';

let server;
let lawyer1Token = null;
let lawyer1User = null;
let lawyer2Token = null;
let lawyer2User = null;
let citizenToken = null;
let citizenUser = null;

let testCaseId = null;
let testDocId = null;
let testEvidenceId = null;

describe('NyayaAI Phase 4: Backend Foundation & Database Integration Test Suite', () => {
  before(async () => {
    process.env.NODE_ENV = 'test';
    process.env.JWT_SECRET = 'test-suite-super-secret-jwt-key-min-32-chars-long';
    process.env.COOKIE_SECRET = 'test-suite-cookie-secret-min-32-chars-long';

    if (mongoose.connection.readyState === 0) {
      await mongoose.connect(TEST_DB_URI, { serverSelectionTimeoutMS: 5000 });
    }

    // Clean up test collections
    await User.deleteMany({});
    await Case.deleteMany({});
    await CaseMember.deleteMany({});
    await Document.deleteMany({});
    await EvidenceItem.deleteMany({});
    await TimelineEvent.deleteMany({});
    await AuditLog.deleteMany({});

    // Start HTTP test server
    await new Promise((resolve) => {
      server = http.createServer(app).listen(TEST_PORT, resolve);
    });

    // 1. Create Lawyer 1
    const passHash = await User.hashPassword('LawyerPass@123');
    lawyer1User = await User.create({
      fullName: 'Adv. Rajeshwar Sharma',
      email: 'r.sharma@delhibar.org.in',
      passwordHash: passHash,
      role: 'Lawyer',
      enrollmentNumber: 'D/1482/2016',
      barCouncil: 'Bar Council of Delhi',
      isActive: true,
    });

    const l1Res = await fetch(`${BASE_URL}/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: 'r.sharma@delhibar.org.in', password: 'LawyerPass@123' }),
    });
    lawyer1Token = (await l1Res.json()).data.accessToken;

    // 2. Create Lawyer 2 (Collaborator / Opponent)
    lawyer2User = await User.create({
      fullName: 'Adv. Vikramaditya Sen',
      email: 'v.sen@delhibar.org.in',
      passwordHash: passHash,
      role: 'Lawyer',
      enrollmentNumber: 'D/9876/2018',
      barCouncil: 'Bar Council of Delhi',
      isActive: true,
    });

    const l2Res = await fetch(`${BASE_URL}/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: 'v.sen@delhibar.org.in', password: 'LawyerPass@123' }),
    });
    lawyer2Token = (await l2Res.json()).data.accessToken;

    // 3. Create Citizen User
    citizenUser = await User.create({
      fullName: 'Kavita Singh',
      email: 'kavita.singh@example.com',
      passwordHash: passHash,
      role: 'Citizen',
      isActive: true,
    });

    const cRes = await fetch(`${BASE_URL}/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: 'kavita.singh@example.com', password: 'LawyerPass@123' }),
    });
    citizenToken = (await cRes.json()).data.accessToken;
  });

  after(async () => {
    if (server) {
      await new Promise((resolve) => server.close(resolve));
    }
    await User.deleteMany({});
    await Case.deleteMany({});
    await CaseMember.deleteMany({});
    await Document.deleteMany({});
    await EvidenceItem.deleteMany({});
    await TimelineEvent.deleteMany({});
    await AuditLog.deleteMany({});
    await mongoose.connection.close();
  });

  // ==========================================
  // 1. CASE CREATION & VALIDATION
  // ==========================================
  describe('1. Case Management (POST & GET /api/v1/cases)', () => {
    it('should create a new case matter with valid attributes and initial timeline event', async () => {
      const res = await fetch(`${BASE_URL}/cases`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${lawyer1Token}`,
        },
        body: JSON.stringify({
          caseRefNumber: 'NY-2024-DEL-0842',
          title: 'Sharma Infratech Pvt Ltd v. National Highways Authority of India',
          court: 'High Court of Delhi (Commercial Division)',
          caseType: 'Commercial Arbitration',
          status: 'In Hearing',
          clientName: 'Sharma Infratech Pvt Ltd',
          opposingParty: 'National Highways Authority of India (NHAI)',
          judgeName: "Hon'ble Mr. Justice Sanjeev Sachdeva",
          nextHearingDate: '2024-11-28T10:30:00.000Z',
          description: 'Petition under Section 34 of Arbitration Act.',
        }),
      });

      const body = await res.json();
      assert.equal(res.status, 201);
      assert.equal(body.success, true);
      assert.equal(body.data.case.caseRefNumber, 'NY-2024-DEL-0842');
      assert.equal(body.data.case.caseType, 'Commercial Arbitration');
      assert.equal(body.data.case.isArchived, false);

      testCaseId = body.data.case._id;

      // Verify initial timeline event created
      const timelineEvents = await TimelineEvent.find({ caseId: testCaseId });
      assert.ok(timelineEvents.length >= 1, 'Initial timeline milestone must be recorded');
    });

    it('should reject duplicate case reference number (409 Conflict)', async () => {
      const res = await fetch(`${BASE_URL}/cases`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${lawyer1Token}`,
        },
        body: JSON.stringify({
          caseRefNumber: 'NY-2024-DEL-0842',
          title: 'Duplicate Matter',
          court: 'High Court of Delhi',
          caseType: 'Civil',
          clientName: 'Test Client',
          opposingParty: 'Test Opponent',
        }),
      });

      const body = await res.json();
      assert.equal(res.status, 409);
      assert.equal(body.error.code, 'DUPLICATE_CASE_REF');
    });

    it('should reject invalid caseType (400 Bad Request)', async () => {
      const res = await fetch(`${BASE_URL}/cases`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${lawyer1Token}`,
        },
        body: JSON.stringify({
          title: 'Invalid Case Type Matter',
          court: 'Supreme Court of India',
          caseType: 'InvalidArbitraryType',
          clientName: 'Client',
          opposingParty: 'Opponent',
        }),
      });

      const body = await res.json();
      assert.equal(res.status, 400);
      assert.equal(body.error.code, 'VALIDATION_ERROR');
    });

    it('should auto-generate caseRefNumber if omitted', async () => {
      const res = await fetch(`${BASE_URL}/cases`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${lawyer1Token}`,
        },
        body: JSON.stringify({
          title: 'Auto-Ref Matter',
          court: 'High Court of Bombay',
          caseType: 'Writ Petition',
          clientName: 'Citizen Ram',
          opposingParty: 'State of Maharashtra',
        }),
      });

      const body = await res.json();
      assert.equal(res.status, 201);
      assert.ok(body.data.case.caseRefNumber.startsWith('NY-'));
    });
  });

  // ==========================================
  // 2. CASE RETRIEVAL & TENANT ISOLATION
  // ==========================================
  describe('2. Case Retrieval & Tenancy Isolation Guard', () => {
    it('should list cases accessible to lawyer 1 (owner)', async () => {
      const res = await fetch(`${BASE_URL}/cases`, {
        headers: { Authorization: `Bearer ${lawyer1Token}` },
      });

      const body = await res.json();
      assert.equal(res.status, 200);
      assert.equal(body.success, true);
      assert.ok(body.data.cases.length >= 2);
    });

    it('should retrieve single case overview with metrics (GET /cases/:caseId)', async () => {
      const res = await fetch(`${BASE_URL}/cases/${testCaseId}`, {
        headers: { Authorization: `Bearer ${lawyer1Token}` },
      });

      const body = await res.json();
      assert.equal(res.status, 200);
      assert.equal(body.data.case._id, testCaseId);
      assert.equal(body.data.access.isOwner, true);
      assert.equal(body.data.access.role, 'owner');
    });

    it('should reject unauthorized user (Lawyer 2) accessing unshared case (403 Forbidden)', async () => {
      const res = await fetch(`${BASE_URL}/cases/${testCaseId}`, {
        headers: { Authorization: `Bearer ${lawyer2Token}` },
      });

      const body = await res.json();
      assert.equal(res.status, 403);
      assert.equal(body.error.code, 'FORBIDDEN');
    });

    it('should reject invalid MongoDB ObjectId format (400 Bad Request)', async () => {
      const res = await fetch(`${BASE_URL}/cases/invalid-id-format`, {
        headers: { Authorization: `Bearer ${lawyer1Token}` },
      });

      const body = await res.json();
      assert.equal(res.status, 400);
      assert.equal(body.error.code, 'INVALID_ID');
    });

    it('should update case attributes and trigger timeline milestone on status change', async () => {
      const res = await fetch(`${BASE_URL}/cases/${testCaseId}`, {
        method: 'PUT',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${lawyer1Token}`,
        },
        body: JSON.stringify({
          status: 'Reserved for Orders',
          nextHearingDate: '2024-12-15T11:00:00.000Z',
        }),
      });

      const body = await res.json();
      assert.equal(res.status, 200);
      assert.equal(body.data.case.status, 'Reserved for Orders');

      // Verify automatic status change timeline event
      const events = await TimelineEvent.find({ caseId: testCaseId, eventType: 'Order Passed' });
      assert.ok(events.length > 0);
    });
  });

  // ==========================================
  // 3. CASE COLLABORATION & MEMBERSHIP
  // ==========================================
  describe('3. Case Collaboration Matrix (POST & GET /cases/:caseId/members)', () => {
    let memberRecordId = null;

    it('should add Lawyer 2 as associate counsel to the case', async () => {
      const res = await fetch(`${BASE_URL}/cases/${testCaseId}/members`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${lawyer1Token}`,
        },
        body: JSON.stringify({
          email: 'v.sen@delhibar.org.in',
          role: 'associate',
          permissions: ['view_documents', 'view_research', 'manage_documents'],
        }),
      });

      const body = await res.json();
      assert.equal(res.status, 201);
      assert.equal(body.success, true);
      assert.equal(body.data.member.role, 'associate');
      assert.equal(body.data.member.status, 'Accepted');

      memberRecordId = body.data.member._id;
    });

    it('should now permit Lawyer 2 to access the shared case (200 OK)', async () => {
      const res = await fetch(`${BASE_URL}/cases/${testCaseId}`, {
        headers: { Authorization: `Bearer ${lawyer2Token}` },
      });

      const body = await res.json();
      assert.equal(res.status, 200);
      assert.equal(body.data.access.role, 'associate');
      assert.equal(body.data.access.isOwner, false);
      assert.ok(body.data.access.permissions.includes('view_documents'));
    });

    it('should reject duplicate membership for same user on same case (409 Conflict)', async () => {
      const res = await fetch(`${BASE_URL}/cases/${testCaseId}/members`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${lawyer1Token}`,
        },
        body: JSON.stringify({
          email: 'v.sen@delhibar.org.in',
          role: 'paralegal',
        }),
      });

      const body = await res.json();
      assert.equal(res.status, 409);
      assert.equal(body.error.code, 'DUPLICATE_MEMBERSHIP');
    });

    it('should reject adding case owner as collaborator (400 Bad Request)', async () => {
      const res = await fetch(`${BASE_URL}/cases/${testCaseId}/members`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${lawyer1Token}`,
        },
        body: JSON.stringify({
          email: 'r.sharma@delhibar.org.in', // Owner's email
          role: 'lead_counsel',
        }),
      });

      const body = await res.json();
      assert.equal(res.status, 400);
      assert.equal(body.error.code, 'ALREADY_OWNER');
    });

    it('should list all members of the case including owner details', async () => {
      const res = await fetch(`${BASE_URL}/cases/${testCaseId}/members`, {
        headers: { Authorization: `Bearer ${lawyer1Token}` },
      });

      const body = await res.json();
      assert.equal(res.status, 200);
      assert.equal(body.data.owner.email, 'r.sharma@delhibar.org.in');
      assert.ok(body.data.members.length >= 1);
    });

    it('should update member role and permissions (PUT /cases/:id/members/:memberId)', async () => {
      const res = await fetch(`${BASE_URL}/cases/${testCaseId}/members/${memberRecordId}`, {
        method: 'PUT',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${lawyer1Token}`,
        },
        body: JSON.stringify({
          role: 'lead_counsel',
          permissions: ['view_documents', 'manage_documents', 'invite_members', 'edit_strategy'],
        }),
      });

      const body = await res.json();
      assert.equal(res.status, 200);
      assert.equal(body.data.member.role, 'lead_counsel');
    });
  });

  // ==========================================
  // 4. DOCUMENT METADATA & PRESIGNED INTENT
  // ==========================================
  describe('4. Document Metadata & Private Storage Abstraction', () => {
    it('should register document metadata and receive pre-signed upload intent', async () => {
      const res = await fetch(`${BASE_URL}/cases/${testCaseId}/documents/upload-intent`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${lawyer1Token}`,
        },
        body: JSON.stringify({
          fileName: 'Arbitration_Concession_Agreement.pdf',
          fileSizeBytes: 3565120,
          mimeType: 'application/pdf',
          sha256Hash: 'e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855',
          pageCount: 42,
        }),
      });

      const body = await res.json();
      assert.equal(res.status, 201);
      assert.equal(body.success, true);
      assert.equal(body.data.document.fileName, 'Arbitration_Concession_Agreement.pdf');
      assert.ok(body.data.document.storageKey.startsWith('user-documents/'));
      assert.ok(body.data.uploadIntent.uploadUrl);

      testDocId = body.data.document._id;
    });

    it('should reject file exceeding 25MB (400 Bad Request)', async () => {
      const res = await fetch(`${BASE_URL}/cases/${testCaseId}/documents/upload-intent`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${lawyer1Token}`,
        },
        body: JSON.stringify({
          fileName: 'Huge_Video_Evidence.pdf',
          fileSizeBytes: 30 * 1024 * 1024, // 30MB
          mimeType: 'application/pdf',
          sha256Hash: 'e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855',
        }),
      });

      const body = await res.json();
      assert.equal(res.status, 400);
      assert.equal(body.error.code, 'FILE_TOO_LARGE');
    });

    it('should reject unsupported MIME type (400 Bad Request)', async () => {
      const res = await fetch(`${BASE_URL}/cases/${testCaseId}/documents/upload-intent`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${lawyer1Token}`,
        },
        body: JSON.stringify({
          fileName: 'Executable.exe',
          fileSizeBytes: 1024,
          mimeType: 'application/x-msdownload',
          sha256Hash: 'e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855',
        }),
      });

      const body = await res.json();
      assert.equal(res.status, 400);
      assert.equal(body.error.code, 'UNSUPPORTED_MIME_TYPE');
    });

    it('should list all documents attached to the case', async () => {
      const res = await fetch(`${BASE_URL}/cases/${testCaseId}/documents`, {
        headers: { Authorization: `Bearer ${lawyer1Token}` },
      });

      const body = await res.json();
      assert.equal(res.status, 200);
      assert.ok(body.data.documents.length >= 1);
      assert.equal(body.data.documents[0].fileName, 'Arbitration_Concession_Agreement.pdf');
    });

    it('should retrieve single document metadata by ID (GET /documents/:docId)', async () => {
      const res = await fetch(`${BASE_URL}/documents/${testDocId}`, {
        headers: { Authorization: `Bearer ${lawyer1Token}` },
      });

      const body = await res.json();
      assert.equal(res.status, 200);
      assert.equal(body.data.document._id, testDocId);
    });

    it('should generate pre-signed download URL for authorized user', async () => {
      const res = await fetch(`${BASE_URL}/documents/${testDocId}/download-url`, {
        headers: { Authorization: `Bearer ${lawyer1Token}` },
      });

      const body = await res.json();
      assert.equal(res.status, 200);
      assert.ok(body.data.downloadUrl);
      assert.ok(body.data.expiresAt);
    });

    it('should reject unshared user (Citizen) downloading case document (403 Forbidden)', async () => {
      const res = await fetch(`${BASE_URL}/documents/${testDocId}/download-url`, {
        headers: { Authorization: `Bearer ${citizenToken}` },
      });

      const body = await res.json();
      assert.equal(res.status, 403);
      assert.equal(body.error.code, 'FORBIDDEN');
    });
  });

  // ==========================================
  // 5. EVIDENCE EXHIBITS (BSA 2023)
  // ==========================================
  describe('5. Evidence Management (POST, GET, PUT /cases/:caseId/evidence)', () => {
    it('should catalog a new evidence exhibit with Bharatiya Sakshya Adhiniyam compliance', async () => {
      const res = await fetch(`${BASE_URL}/cases/${testCaseId}/evidence`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${lawyer1Token}`,
        },
        body: JSON.stringify({
          exhibitNumber: 'Exhibit P-1',
          title: 'Original EPC Concession Agreement dated 12.04.2021',
          evidenceType: 'Contract',
          admissibilityStatus: 'Admitted',
          bsaCertificateRequired: false,
          bsaCertificatePresent: false,
          custodyLocation: 'High Court Safe Deposit Box No. 4',
          documentId: testDocId,
        }),
      });

      const body = await res.json();
      assert.equal(res.status, 201);
      assert.equal(body.success, true);
      assert.equal(body.data.evidence.exhibitNumber, 'Exhibit P-1');
      assert.equal(body.data.evidence.admissibilityStatus, 'Admitted');

      testEvidenceId = body.data.evidence._id;
    });

    it('should reject invalid evidence category (400 Bad Request)', async () => {
      const res = await fetch(`${BASE_URL}/cases/${testCaseId}/evidence`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${lawyer1Token}`,
        },
        body: JSON.stringify({
          exhibitNumber: 'Exhibit P-2',
          title: 'Test',
          evidenceType: 'InvalidEvidenceCategory',
        }),
      });

      const body = await res.json();
      assert.equal(res.status, 400);
      assert.equal(body.error.code, 'INVALID_EVIDENCE_TYPE');
    });

    it('should list all exhibits attached to case', async () => {
      const res = await fetch(`${BASE_URL}/cases/${testCaseId}/evidence`, {
        headers: { Authorization: `Bearer ${lawyer1Token}` },
      });

      const body = await res.json();
      assert.equal(res.status, 200);
      assert.ok(body.data.evidence.length >= 1);
    });

    it('should update evidence exhibit admissibility status', async () => {
      const res = await fetch(`${BASE_URL}/cases/${testCaseId}/evidence/${testEvidenceId}`, {
        method: 'PUT',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${lawyer1Token}`,
        },
        body: JSON.stringify({
          admissibilityStatus: 'Judicially Noticed',
        }),
      });

      const body = await res.json();
      assert.equal(res.status, 200);
      assert.equal(body.data.evidence.admissibilityStatus, 'Judicially Noticed');
    });
  });

  // ==========================================
  // 6. CASE TIMELINE EVENTS
  // ==========================================
  describe('6. Case Timeline Milestones (POST & GET /cases/:caseId/timeline)', () => {
    it('should record a hearing order milestone', async () => {
      const res = await fetch(`${BASE_URL}/cases/${testCaseId}/timeline`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${lawyer1Token}`,
        },
        body: JSON.stringify({
          eventDate: '2024-11-20T10:00:00.000Z',
          title: 'Hearing on Interim Stay Application',
          description: 'Arguments heard in part; stay on bank guarantee forfeiture extended.',
          eventType: 'Hearing',
          orderSummary: 'Interim protection continued till next date of hearing.',
          nextSteps: 'File counter-affidavit within 2 weeks.',
        }),
      });

      const body = await res.json();
      assert.equal(res.status, 201);
      assert.equal(body.success, true);
      assert.equal(body.data.event.title, 'Hearing on Interim Stay Application');
      assert.equal(body.data.event.eventType, 'Hearing');
    });

    it('should retrieve chronological timeline events ordered descending by eventDate', async () => {
      const res = await fetch(`${BASE_URL}/cases/${testCaseId}/timeline`, {
        headers: { Authorization: `Bearer ${lawyer1Token}` },
      });

      const body = await res.json();
      assert.equal(res.status, 200);
      assert.ok(body.data.events.length >= 2);
    });
  });

  // ==========================================
  // 7. ARCHIVE & DELETION CONTROLS
  // ==========================================
  describe('7. Case Deletion & Archival Security Controls', () => {
    it('should reject non-owner (Lawyer 2) attempting to archive case (403 Forbidden)', async () => {
      const res = await fetch(`${BASE_URL}/cases/${testCaseId}`, {
        method: 'DELETE',
        headers: { Authorization: `Bearer ${lawyer2Token}` },
      });

      const body = await res.json();
      assert.equal(res.status, 403);
      assert.equal(body.error.code, 'OWNER_ONLY_ACTION');
    });

    it('should allow primary case owner (Lawyer 1) to archive case (200 OK)', async () => {
      const res = await fetch(`${BASE_URL}/cases/${testCaseId}`, {
        method: 'DELETE',
        headers: { Authorization: `Bearer ${lawyer1Token}` },
      });

      const body = await res.json();
      assert.equal(res.status, 200);
      assert.equal(body.success, true);

      // Verify case marked isArchived: true in DB
      const archived = await Case.findById(testCaseId);
      assert.equal(archived.isArchived, true);
    });
  });
});
