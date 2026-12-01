import { describe, it, before, after } from 'node:test';
import assert from 'node:assert/strict';
import mongoose from 'mongoose';
import http from 'node:http';
import FormData from 'form-data';
import app from '../src/app.js';
import User from '../src/models/User.js';
import VoiceSession from '../src/models/VoiceSession.js';

const TEST_PORT = 5066;
const BASE_URL = `http://localhost:${TEST_PORT}/api/v1`;
const TEST_DB_URI = `mongodb://127.0.0.1:27017/nyaya_ai_voice_transcribe_test_${process.pid}_${Date.now()}`;

let server;
let testUser = null;
let authToken = null;
let testSession = null;

describe('NyayaAI Voice Audio Transcription Endpoint Tests', () => {
  before(async () => {
    process.env.NODE_ENV = 'test';
    process.env.JWT_SECRET = 'test-suite-super-secret-jwt-key-min-32-chars-long';
    process.env.COOKIE_SECRET = 'test-suite-cookie-secret-min-32-chars-long';

    if (mongoose.connection.readyState === 0) {
      await mongoose.connect(TEST_DB_URI, { serverSelectionTimeoutMS: 5000 });
    }

    await User.deleteMany({});
    await VoiceSession.deleteMany({});

    await new Promise((resolve) => {
      server = http.createServer(app).listen(TEST_PORT, resolve);
    });

    const passHash = await User.hashPassword('Password@123');

    testUser = await User.create({
      fullName: 'Adv. Test User',
      email: 'test.voice@nyaya-ai.in',
      passwordHash: passHash,
      role: 'Lawyer',
      isActive: true,
      isVerified: true,
    });

    // Login to get token
    const loginRes = await fetch(`${BASE_URL}/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        email: 'test.voice@nyaya-ai.in',
        password: 'Password@123',
      }),
    });
    const loginData = await loginRes.json();
    authToken = loginData.data?.accessToken;

    // Create active voice session
    testSession = await VoiceSession.create({
      sessionId: `vs_test_${Date.now()}`,
      userId: testUser._id,
      language: 'English',
      status: 'active',
      startedAt: new Date(),
    });
  });

  after(async () => {
    if (server) await new Promise((resolve) => server.close(resolve));
    await User.deleteMany({});
    await VoiceSession.deleteMany({});
    if (mongoose.connection.readyState !== 0) {
      await mongoose.disconnect();
    }
  });

  it('rejects unauthenticated requests to transcribe endpoint', async () => {
    const res = await fetch(`${BASE_URL}/voice/sessions/${testSession.sessionId}/transcribe`, {
      method: 'POST',
    });
    assert.strictEqual(res.status, 401);
  });

  it('rejects transcribe request for non-existent session', async () => {
    const form = new FormData();
    form.append('audio', Buffer.from('fake audio buffer content at least 150 bytes long to pass validation check'), {
      filename: 'audio.webm',
      contentType: 'audio/webm',
    });

    const res = await fetch(`${BASE_URL}/voice/sessions/vs_nonexistent_12345/transcribe`, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${authToken}`,
        ...form.getHeaders(),
      },
      body: form.getBuffer(),
    });
    assert.strictEqual(res.status, 404);
  });

  it('rejects transcribe request without audio file', async () => {
    const form = new FormData();
    form.append('notAudio', 'some text');

    const res = await fetch(`${BASE_URL}/voice/sessions/${testSession.sessionId}/transcribe`, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${authToken}`,
        ...form.getHeaders(),
      },
      body: form.getBuffer(),
    });
    assert.strictEqual(res.status, 400);
  });
});
