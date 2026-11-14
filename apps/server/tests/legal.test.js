import { describe, it, before, after } from 'node:test';
import assert from 'node:assert/strict';
import mongoose from 'mongoose';
import http from 'node:http';
import app from '../src/app.js';
import User from '../src/models/User.js';
import LegalSource from '../src/models/LegalSource.js';
import LegalProvision from '../src/models/LegalProvision.js';
import Judgment from '../src/models/Judgment.js';

const TEST_PORT = 5057;
const BASE_URL = `http://localhost:${TEST_PORT}/api/v1`;
const TEST_DB_URI = 'mongodb://localhost:27017/nyaya_ai_legal_test';

let server;
let adminToken = null;
let adminUser = null;
let lawyerToken = null;
let lawyerUser = null;
let citizenToken = null;
let citizenUser = null;

let sampleSourceMongoId = null;
let sampleProvisionMongoId = null;

describe('NyayaAI Phase 5: Legal Knowledge Database & Ingestion Test Suite', () => {
  before(async () => {
    process.env.NODE_ENV = 'test';
    process.env.JWT_SECRET = 'test-suite-super-secret-jwt-key-min-32-chars-long';
    process.env.COOKIE_SECRET = 'test-suite-cookie-secret-min-32-chars-long';

    if (mongoose.connection.readyState === 0) {
      await mongoose.connect(TEST_DB_URI, { serverSelectionTimeoutMS: 5000 });
    }

    // Clean up test collections
    await User.deleteMany({});
    await LegalSource.deleteMany({});
    await LegalProvision.deleteMany({});
    await Judgment.deleteMany({});

    // Ensure Mongoose builds indexes on test database
    await LegalProvision.init();
    await LegalSource.init();

    // Start HTTP test server
    await new Promise((resolve) => {
      server = http.createServer(app).listen(TEST_PORT, resolve);
    });

    const passHash = await User.hashPassword('Password@123');

    // 1. Create Admin user
    adminUser = await User.create({
      fullName: 'System Admin',
      email: 'admin.legal@nyaya-ai.in',
      passwordHash: passHash,
      role: 'Admin',
      isActive: true,
      isVerified: true,
    });
    const adminLoginRes = await fetch(`${BASE_URL}/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: 'admin.legal@nyaya-ai.in', password: 'Password@123' }),
    });
    adminToken = (await adminLoginRes.json()).data?.accessToken;

    // 2. Create Lawyer user
    lawyerUser = await User.create({
      fullName: 'Adv. Ananya Roy',
      email: 'ananya.roy@delhibar.org.in',
      passwordHash: passHash,
      role: 'Lawyer',
      enrollmentNumber: 'D/9999/2020',
      isActive: true,
      isVerified: true,
    });
    const lawyerLoginRes = await fetch(`${BASE_URL}/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: 'ananya.roy@delhibar.org.in', password: 'Password@123' }),
    });
    lawyerToken = (await lawyerLoginRes.json()).data?.accessToken;

    // 3. Create Citizen user
    citizenUser = await User.create({
      fullName: 'Vikram Singh',
      email: 'vikram.singh@example.com',
      passwordHash: passHash,
      role: 'Citizen',
      isActive: true,
      isVerified: true,
    });
    const citizenLoginRes = await fetch(`${BASE_URL}/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: 'vikram.singh@example.com', password: 'Password@123' }),
    });
    citizenToken = (await citizenLoginRes.json()).data?.accessToken;

    // Seed sample legal source
    const sampleSource = await LegalSource.create({
      sourceTitle: 'The Bharatiya Nyaya Sanhita, 2023 (Act No. 45 of 2023)',
      sourceType: 'Central Act',
      sourceUrl: 'https://www.mha.gov.in/sites/default/files/250883_english_01042024.pdf',
      issuingAuthority: 'Parliament of India',
      publicationDate: new Date('2023-12-25'),
      documentVersion: '1.0',
      storageKey: 'data/legal-corpus/raw/current-criminal-laws/BNS_2023.pdf',
      ingestionStatus: 'chunked',
      totalChunks: 468,
    });
    sampleSourceMongoId = sampleSource._id.toString();

    // Seed sample provisions
    const sampleProvision = await LegalProvision.create({
      sourceId: sampleSource._id,
      actName: 'Bharatiya Nyaya Sanhita, 2023',
      actShortCode: 'BNS',
      sectionNumber: '103',
      provisionTitle: 'Punishment for murder',
      provisionText: '(1) Whoever commits murder shall be punished with death or imprisonment for life, and shall also be liable to fine.\n(2) When a group of five or more persons acting in concert commits murder...',
      punishmentDetails: 'Death or imprisonment for life, plus fine.',
      effectiveFrom: new Date('2024-07-01'),
      effectiveTo: null,
      isCurrent: true,
      crossMappedProvision: {
        actName: 'Indian Penal Code, 1860',
        sectionNumber: '302',
      },
    });
    sampleProvisionMongoId = sampleProvision._id.toString();

    await LegalProvision.create({
      sourceId: sampleSource._id,
      actName: 'Bharatiya Nyaya Sanhita, 2023',
      actShortCode: 'BNS',
      sectionNumber: '316',
      provisionTitle: 'Criminal breach of trust',
      provisionText: 'Whoever, being in any manner entrusted with property...',
      punishmentDetails: 'Imprisonment up to 5 years, or fine, or both.',
      effectiveFrom: new Date('2024-07-01'),
      effectiveTo: null,
      isCurrent: true,
      crossMappedProvision: {
        actName: 'Indian Penal Code, 1860',
        sectionNumber: '405',
      },
    });
  });

  after(async () => {
    if (server) {
      await new Promise((resolve) => server.close(resolve));
    }
    if (mongoose.connection.readyState !== 0) {
      await mongoose.disconnect();
    }
  });

  // 1. Admin Ingestion Authorization Controls
  describe('1. Admin Ingestion Authorization Controls (/api/v1/admin/legal/*)', () => {
    it('should reject unauthenticated request with 401 Unauthorized', async () => {
      const res = await fetch(`${BASE_URL}/admin/legal/sources`);
      assert.strictEqual(res.status, 401);
    });

    it('should reject Citizen accessing admin corpus endpoints with 403 Forbidden', async () => {
      const res = await fetch(`${BASE_URL}/admin/legal/sources`, {
        headers: { Authorization: `Bearer ${citizenToken}` },
      });
      assert.strictEqual(res.status, 403);
    });

    it('should reject Lawyer accessing admin corpus endpoints with 403 Forbidden', async () => {
      const res = await fetch(`${BASE_URL}/admin/legal/statistics`, {
        headers: { Authorization: `Bearer ${lawyerToken}` },
      });
      assert.strictEqual(res.status, 403);
    });

    it('should permit Admin listing legal sources (200 OK)', async () => {
      const res = await fetch(`${BASE_URL}/admin/legal/sources`, {
        headers: { Authorization: `Bearer ${adminToken}` },
      });
      assert.strictEqual(res.status, 200);
      const body = await res.json();
      assert.strictEqual(body.success, true);
      assert.ok(Array.isArray(body.data.sources));
      assert.ok(body.data.sources.length >= 1);
    });

    it('should permit Admin retrieving legal source details with provision counts', async () => {
      const res = await fetch(`${BASE_URL}/admin/legal/sources/${sampleSourceMongoId}`, {
        headers: { Authorization: `Bearer ${adminToken}` },
      });
      assert.strictEqual(res.status, 200);
      const body = await res.json();
      assert.strictEqual(body.success, true);
      assert.strictEqual(body.data.source.sourceTitle, 'The Bharatiya Nyaya Sanhita, 2023 (Act No. 45 of 2023)');
      assert.strictEqual(body.data.provisionsCount, 2);
    });

    it('should permit Admin retrieving corpus statistics', async () => {
      const res = await fetch(`${BASE_URL}/admin/legal/statistics`, {
        headers: { Authorization: `Bearer ${adminToken}` },
      });
      assert.strictEqual(res.status, 200);
      const body = await res.json();
      assert.strictEqual(body.success, true);
      assert.ok(body.data.sourcesCount >= 1);
      assert.ok(body.data.provisionsCount >= 2);
    });
  });

  // 2. Public / Authenticated Legal Knowledge Queries
  describe('2. Public/Authenticated Legal Knowledge Queries (/api/v1/legal/*)', () => {
    it('should reject unauthenticated access to legal queries (401)', async () => {
      const res = await fetch(`${BASE_URL}/legal/sources`);
      assert.strictEqual(res.status, 401);
    });

    it('should allow Lawyer to query legal sources (200 OK)', async () => {
      const res = await fetch(`${BASE_URL}/legal/sources`, {
        headers: { Authorization: `Bearer ${lawyerToken}` },
      });
      assert.strictEqual(res.status, 200);
      const body = await res.json();
      assert.strictEqual(body.success, true);
      assert.ok(body.data.sources.length >= 1);
    });

    it('should allow Citizen to list statutory provisions filtered by actShortCode', async () => {
      const res = await fetch(`${BASE_URL}/legal/provisions?actShortCode=BNS`, {
        headers: { Authorization: `Bearer ${citizenToken}` },
      });
      assert.strictEqual(res.status, 200);
      const body = await res.json();
      assert.strictEqual(body.success, true);
      assert.strictEqual(body.data.provisions.length, 2);
      assert.strictEqual(body.data.provisions[0].actShortCode, 'BNS');
    });

    it('should retrieve single provision with cross-mapping details', async () => {
      const res = await fetch(`${BASE_URL}/legal/provisions/${sampleProvisionMongoId}`, {
        headers: { Authorization: `Bearer ${lawyerToken}` },
      });
      assert.strictEqual(res.status, 200);
      const body = await res.json();
      assert.strictEqual(body.success, true);
      assert.strictEqual(body.data.provision.sectionNumber, '103');
      assert.strictEqual(body.data.provision.provisionTitle, 'Punishment for murder');
      assert.strictEqual(body.data.provision.crossMappedProvision.actName, 'Indian Penal Code, 1860');
      assert.strictEqual(body.data.provision.crossMappedProvision.sectionNumber, '302');
    });

    it('should return 404 for non-existent provision ID', async () => {
      const fakeId = new mongoose.Types.ObjectId().toString();
      const res = await fetch(`${BASE_URL}/legal/provisions/${fakeId}`, {
        headers: { Authorization: `Bearer ${lawyerToken}` },
      });
      assert.strictEqual(res.status, 404);
    });
  });

  // 3. Database Sync & Idempotency
  describe('3. Database Synchronization & Idempotency', () => {
    it('should enforce unique compound index on actShortCode and sectionNumber', async () => {
      await assert.rejects(
        async () => {
          await LegalProvision.create({
            sourceId: sampleSourceMongoId,
            actName: 'Bharatiya Nyaya Sanhita, 2023',
            actShortCode: 'BNS',
            sectionNumber: '103', // Duplicate of existing
            provisionTitle: 'Duplicate Section',
            provisionText: 'Duplicate body text',
            effectiveFrom: new Date('2024-07-01'),
            isCurrent: true,
          });
        },
        /E11000 duplicate key error/
      );
    });

    it('should support version-aware effective dates for historical laws', async () => {
      const ipc302 = await LegalProvision.create({
        sourceId: sampleSourceMongoId,
        actName: 'Indian Penal Code, 1860',
        actShortCode: 'IPC',
        sectionNumber: '302',
        provisionTitle: 'Punishment for murder',
        provisionText: 'Whoever commits murder shall be punished with death, or imprisonment for life...',
        effectiveFrom: new Date('1862-01-01'),
        effectiveTo: new Date('2024-06-30'),
        isCurrent: false, // Inactive post-July 1, 2024
      });

      assert.strictEqual(ipc302.isCurrent, false);
      assert.ok(ipc302.effectiveTo < new Date('2024-07-01'));
    });
  });
});
