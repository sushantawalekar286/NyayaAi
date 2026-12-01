import { describe, it, before, after } from 'node:test';
import assert from 'node:assert/strict';
import mongoose from 'mongoose';
import http from 'node:http';
import app from '../src/app.js';
import User from '../src/models/User.js';
import Case from '../src/models/Case.js';
import CaseMember from '../src/models/CaseMember.js';
import VoiceSession from '../src/models/VoiceSession.js';

const TEST_PORT = 5065;
const BASE_URL = `http://localhost:${TEST_PORT}/api/v1`;
const TEST_DB_URI = `mongodb://127.0.0.1:27017/nyaya_ai_voice_test_${process.pid}_${Date.now()}`;

let server;
let advocateToken = null;
let strangerToken = null;
let advocateUser = null;
let strangerUser = null;
let advocateCase = null;
let testSessionId = null;

describe('NyayaAI Phase 11: Real-Time Voice-to-Voice Sessions Test Suite', () => {
  before(async () => {
    process.env.NODE_ENV = 'test';
    process.env.JWT_SECRET = 'test-suite-super-secret-jwt-key-min-32-chars-long';
    process.env.COOKIE_SECRET = 'test-suite-cookie-secret-min-32-chars-long';

    if (mongoose.connection.readyState === 0) {
      await mongoose.connect(TEST_DB_URI, { serverSelectionTimeoutMS: 5000 });
    }

    await User.deleteMany({});
    await Case.deleteMany({});
    await CaseMember.deleteMany({});
    await VoiceSession.deleteMany({});

    await new Promise((resolve) => {
      server = http.createServer(app).listen(TEST_PORT, resolve);
    });

    const passHash = await User.hashPassword('Password@123');

    advocateUser = await User.create({
      fullName: 'Adv. Meenakshi Lekhi',
      email: 'meenakshi.lekhi@nyaya-ai.in',
      passwordHash: passHash,
      role: 'Lawyer',
      isActive: true,
      isVerified: true,
    });

    strangerUser = await User.create({
      fullName: 'Adv. Kabir Bedi',
      email: 'kabir.bedi@nyaya-ai.in',
      passwordHash: passHash,
      role: 'Lawyer',
      isActive: true,
      isVerified: true,
    });

    advocateCase = await Case.create({
      ownerId: advocateUser._id,
      caseRefNumber: 'NYA-CIV-2026-V01',
      title: 'Deshmukh Industries v. Union of India',
      court: 'Supreme Court of India',
      caseType: 'Civil',
      clientName: 'Deshmukh Industries',
      opposingParty: 'Union of India',
      status: 'Active',
    });

    async function login(email) {
      const res = await fetch(`${BASE_URL}/auth/login`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email, password: 'Password@123' }),
      });
      const data = await res.json();
      return data.data?.accessToken;
    }

    advocateToken = await login('meenakshi.lekhi@nyaya-ai.in');
    strangerToken = await login('kabir.bedi@nyaya-ai.in');
  });

  after(async () => {
    if (server) {
      await new Promise((resolve) => server.close(resolve));
    }
    await User.deleteMany({});
    await Case.deleteMany({});
    await CaseMember.deleteMany({});
    await VoiceSession.deleteMany({});
    await mongoose.connection.dropDatabase();
    await mongoose.disconnect();
  });

  describe('1. Voice Session Authorization & Creation', () => {
    it('should reject unauthenticated request to /voice/sessions with 401', async () => {
      const res = await fetch(`${BASE_URL}/voice/sessions`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ language: 'English' }),
      });
      assert.equal(res.status, 401);
    });

    it('should reject invalid caseId with 400', async () => {
      const res = await fetch(`${BASE_URL}/voice/sessions`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${advocateToken}`,
        },
        body: JSON.stringify({ caseId: 'invalid-id' }),
      });
      assert.equal(res.status, 400);
    });

    it('should forbid stranger from linking voice session to advocateCase with 403', async () => {
      const res = await fetch(`${BASE_URL}/voice/sessions`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${strangerToken}`,
        },
        body: JSON.stringify({ caseId: advocateCase._id.toString() }),
      });
      assert.equal(res.status, 403);
    });

    it('should create an active voice session with valid sessionId', async () => {
      const res = await fetch(`${BASE_URL}/voice/sessions`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${advocateToken}`,
        },
        body: JSON.stringify({
          language: 'English',
          caseId: advocateCase._id.toString(),
          browserAudioConstraints: {
            noiseSuppression: true,
            echoCancellation: true,
          },
        }),
      });
      assert.equal(res.status, 201);
      const data = await res.json();
      assert.equal(data.success, true);
      assert.ok(data.data.sessionId);
      assert.ok(data.data.sessionToken);
      assert.equal(data.data.status, 'active');
      assert.equal(data.data.language, 'English');

      const [tokenPayload, tokenSignature] = data.data.sessionToken.split('.');
      const [tokenSessionId, tokenUserId, expiresAt, tokenCaseId] = tokenPayload.split(':');
      assert.equal(tokenSessionId, data.data.sessionId);
      assert.equal(tokenUserId, advocateUser._id.toString());
      assert.ok(Number(expiresAt) > Math.floor(Date.now() / 1000));
      assert.equal(tokenCaseId, advocateCase._id.toString());
      assert.match(tokenSignature, /^[a-f0-9]{64}$/);

      testSessionId = data.data.sessionId;
    });

    it('should reject unauthenticated voice-turn submission with 401', async () => {
      const res = await fetch(`${BASE_URL}/voice/sessions/${testSessionId}/turns`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ transcript: 'Explain the legal issue.' }),
      });
      assert.equal(res.status, 401);
    });

    it('should reject empty transcript before invoking the AI service', async () => {
      const res = await fetch(`${BASE_URL}/voice/sessions/${testSessionId}/turns`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${advocateToken}`,
        },
        body: JSON.stringify({ transcript: '   ' }),
      });
      assert.equal(res.status, 400);
    });

    it('should forbid another user from submitting a turn to this session', async () => {
      const res = await fetch(`${BASE_URL}/voice/sessions/${testSessionId}/turns`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${strangerToken}`,
        },
        body: JSON.stringify({ transcript: 'Explain the legal issue.' }),
      });
      assert.equal(res.status, 403);
    });
  });

  describe('2. Voice Session Management & Interruption', () => {
    it('should list voice sessions for authenticated advocate (tenant isolation)', async () => {
      const res = await fetch(`${BASE_URL}/voice/sessions`, {
        headers: { Authorization: `Bearer ${advocateToken}` },
      });
      assert.equal(res.status, 200);
      const data = await res.json();
      assert.equal(data.success, true);
      assert.equal(data.data.length, 1);

      // Verify stranger has 0 sessions
      const resStranger = await fetch(`${BASE_URL}/voice/sessions`, {
        headers: { Authorization: `Bearer ${strangerToken}` },
      });
      assert.equal(resStranger.status, 200);
      const dataStranger = await resStranger.json();
      assert.equal(dataStranger.data.length, 0);
    });

    it('should forbid stranger from retrieving advocate voice session by ID with 403', async () => {
      const res = await fetch(`${BASE_URL}/voice/sessions/${testSessionId}`, {
        headers: { Authorization: `Bearer ${strangerToken}` },
      });
      assert.equal(res.status, 403);
    });

    it('should record barge-in interruption signal via /interrupt endpoint', async () => {
      const res = await fetch(`${BASE_URL}/voice/sessions/${testSessionId}/interrupt`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${advocateToken}`,
        },
        body: JSON.stringify({
          turnId: 'turn_1_ai',
          timestamp: Date.now() - 50,
        }),
      });
      assert.equal(res.status, 200);
      const data = await res.json();
      assert.equal(data.success, true);
      assert.equal(data.sessionId, testSessionId);
    });

    it('should end voice session, calculate duration, and persist turns', async () => {
      const sampleTurns = [
        {
          turnId: 'turn_1',
          role: 'user',
          transcript: 'What is the standard of proof required under Bharatiya Sakshya Adhiniyam?',
          timestamp: new Date(),
        },
        {
          turnId: 'turn_1_ai',
          role: 'assistant',
          transcript: 'Under Section 3 of BSA 2023, a fact is said to be proved when the court believes it to exist.',
          sources: [{ actShortCode: 'BSA', sectionNumber: '3' }],
          timestamp: new Date(),
        },
      ];

      const res = await fetch(`${BASE_URL}/voice/sessions/${testSessionId}/end`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${advocateToken}`,
        },
        body: JSON.stringify({
          turns: sampleTurns,
          latencyMetrics: {
            timeToFirstAudioMs: 275.5,
            vadLatencyMs: 150.0,
            interruptionLatencyMs: 45.2,
          },
        }),
      });
      assert.equal(res.status, 200);
      const data = await res.json();
      assert.equal(data.success, true);
      assert.equal(data.data.status, 'completed');
      assert.equal(data.data.turns.length, 2);
      assert.equal(data.data.latencyMetrics.timeToFirstAudioMs, 275.5);
    });

    it('should retrieve verified session transcript turns', async () => {
      const res = await fetch(`${BASE_URL}/voice/sessions/${testSessionId}/transcript`, {
        headers: { Authorization: `Bearer ${advocateToken}` },
      });
      assert.equal(res.status, 200);
      const data = await res.json();
      assert.equal(data.success, true);
      assert.equal(data.data.sessionId, testSessionId);
      assert.equal(data.data.turns.length, 2);
      assert.equal(data.data.turns[0].role, 'user');
      assert.equal(data.data.turns[1].role, 'assistant');
    });
  });
});