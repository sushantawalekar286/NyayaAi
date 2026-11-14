import { describe, it, before, after } from 'node:test';
import assert from 'node:assert/strict';
import mongoose from 'mongoose';
import http from 'node:http';
import app from '../src/app.js';
import User from '../src/models/User.js';
import Conversation from '../src/models/Conversation.js';
import Message from '../src/models/Message.js';
import Case from '../src/models/Case.js';

const TEST_PORT = 5058;
const BASE_URL = `http://localhost:${TEST_PORT}/api/v1`;
const TEST_DB_URI = 'mongodb://localhost:27017/nyaya_ai_chat_test';

let server;
let user1Token = null;
let user1 = null;
let user2Token = null;
let user2 = null;
let testConversationId = null;

describe('NyayaAI Phase 6: Legal Chatbot & RAG Persistence Test Suite', () => {
  before(async () => {
    process.env.NODE_ENV = 'test';
    process.env.JWT_SECRET = 'test-suite-super-secret-jwt-key-min-32-chars-long';
    process.env.COOKIE_SECRET = 'test-suite-cookie-secret-min-32-chars-long';

    if (mongoose.connection.readyState === 0) {
      await mongoose.connect(TEST_DB_URI, { serverSelectionTimeoutMS: 5000 });
    }

    // Clean up test database
    await User.deleteMany({});
    await Conversation.deleteMany({});
    await Message.deleteMany({});
    await Case.deleteMany({});

    await Conversation.init();
    await Message.init();

    await new Promise((resolve) => {
      server = http.createServer(app).listen(TEST_PORT, resolve);
    });

    const passHash = await User.hashPassword('Password@123');

    // Create User 1 (Citizen)
    user1 = await User.create({
      fullName: 'Vikram Joshi',
      email: 'vikram.joshi@nyaya-ai.in',
      passwordHash: passHash,
      role: 'Citizen',
      isActive: true,
      isVerified: true,
    });
    const u1Login = await fetch(`${BASE_URL}/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: 'vikram.joshi@nyaya-ai.in', password: 'Password@123' }),
    });
    user1Token = (await u1Login.json()).data?.accessToken;

    // Create User 2 (Lawyer)
    user2 = await User.create({
      fullName: 'Advocate Priya Sharma',
      email: 'priya.sharma@nyaya-ai.in',
      passwordHash: passHash,
      role: 'Lawyer',
      isActive: true,
      isVerified: true,
    });
    const u2Login = await fetch(`${BASE_URL}/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: 'priya.sharma@nyaya-ai.in', password: 'Password@123' }),
    });
    user2Token = (await u2Login.json()).data?.accessToken;
  });

  after(async () => {
    await Conversation.deleteMany({});
    await Message.deleteMany({});
    await User.deleteMany({});
    if (server) {
      await new Promise((resolve) => server.close(resolve));
    }
    if (mongoose.connection.readyState !== 0) {
      await mongoose.disconnect();
    }
  });

  describe('1. Authentication & Security Guardrails', () => {
    it('should reject unauthenticated access with 401 Unauthorized', async () => {
      const res = await fetch(`${BASE_URL}/chat/conversations`);
      assert.strictEqual(res.status, 401);
    });
  });

  describe('2. Conversation Lifecycle (POST, GET, DELETE)', () => {
    it('should initialize a new conversation thread (POST /api/v1/chat/conversations)', async () => {
      const res = await fetch(`${BASE_URL}/chat/conversations`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'Authorization': `Bearer ${user1Token}`,
        },
        body: JSON.stringify({
          title: 'BNS 103 Inquiry',
          category: 'Criminal BNS',
        }),
      });

      assert.strictEqual(res.status, 201);
      const json = await res.json();
      assert.strictEqual(json.success, true);
      assert.strictEqual(json.data.title, 'BNS 103 Inquiry');
      assert.strictEqual(json.data.category, 'Criminal BNS');
      assert.strictEqual(json.data.userId, user1._id.toString());
      testConversationId = json.data._id;
    });

    it('should list conversations for the authenticated user (GET /api/v1/chat/conversations)', async () => {
      const res = await fetch(`${BASE_URL}/chat/conversations`, {
        headers: { Authorization: `Bearer ${user1Token}` },
      });
      assert.strictEqual(res.status, 200);
      const json = await res.json();
      assert.strictEqual(json.success, true);
      assert.ok(Array.isArray(json.data));
      assert.strictEqual(json.data.length, 1);
      assert.strictEqual(json.data[0]._id, testConversationId);
    });

    it('should prevent User 2 from accessing User 1 conversation (403 Forbidden)', async () => {
      const res = await fetch(`${BASE_URL}/chat/conversations/${testConversationId}`, {
        headers: { Authorization: `Bearer ${user2Token}` },
      });
      assert.strictEqual(res.status, 403);
    });

    it('should fetch conversation details with messages for owner (GET /api/v1/chat/conversations/:id)', async () => {
      const res = await fetch(`${BASE_URL}/chat/conversations/${testConversationId}`, {
        headers: { Authorization: `Bearer ${user1Token}` },
      });
      assert.strictEqual(res.status, 200);
      const json = await res.json();
      assert.strictEqual(json.success, true);
      assert.strictEqual(json.data.conversation._id, testConversationId);
      assert.ok(Array.isArray(json.data.messages));
    });
  });

  describe('3. Legal RAG Messaging & Persistence', () => {
    it('should reject empty message content with 400 Bad Request', async () => {
      const res = await fetch(`${BASE_URL}/chat/conversations/${testConversationId}/messages`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'Authorization': `Bearer ${user1Token}`,
        },
        body: JSON.stringify({ content: '   ' }),
      });
      assert.strictEqual(res.status, 400);
    });

    it('should send query, invoke RAG pipeline, and persist assistant response', async () => {
      const res = await fetch(`${BASE_URL}/chat/conversations/${testConversationId}/messages`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'Authorization': `Bearer ${user1Token}`,
        },
        body: JSON.stringify({
          content: 'What is the punishment for murder under Section 103 of Bharatiya Nyaya Sanhita?',
        }),
      });

      assert.strictEqual(res.status, 201);
      const json = await res.json();
      assert.strictEqual(json.success, true);
      assert.ok(json.data.userMessage);
      assert.strictEqual(json.data.userMessage.sender, 'user');
      assert.ok(json.data.assistantMessage);
      assert.strictEqual(json.data.assistantMessage.sender, 'assistant');
      assert.ok(json.data.assistantMessage.content.length > 20);
      assert.ok(Array.isArray(json.data.assistantMessage.keyPoints));
      assert.ok(json.data.assistantMessage.disclaimer);

      // Verify conversation lastMessageAt was updated
      const updatedConv = await Conversation.findById(testConversationId);
      assert.ok(updatedConv.lastMessageAt);
    });

    it('should verify messages are retrieved chronologically in thread', async () => {
      const res = await fetch(`${BASE_URL}/chat/conversations/${testConversationId}`, {
        headers: { Authorization: `Bearer ${user1Token}` },
      });
      assert.strictEqual(res.status, 200);
      const json = await res.json();
      assert.strictEqual(json.data.messages.length, 2);
      assert.strictEqual(json.data.messages[0].sender, 'user');
      assert.strictEqual(json.data.messages[1].sender, 'assistant');
    });
  });

  describe('4. Conversation Deletion & Cleanup', () => {
    it('should delete conversation and associated messages (DELETE /api/v1/chat/conversations/:id)', async () => {
      const res = await fetch(`${BASE_URL}/chat/conversations/${testConversationId}`, {
        method: 'DELETE',
        headers: { Authorization: `Bearer ${user1Token}` },
      });
      assert.strictEqual(res.status, 200);

      // Verify records removed from MongoDB
      const convCheck = await Conversation.findById(testConversationId);
      assert.strictEqual(convCheck, null);
      const msgsCheck = await Message.find({ conversationId: testConversationId });
      assert.strictEqual(msgsCheck.length, 0);
    });
  });

  describe('5. Vector Engine Diagnostic Status', () => {
    it('should return vector status probe from /api/v1/chat/vector-status', async () => {
      const res = await fetch(`${BASE_URL}/chat/vector-status`, {
        headers: { Authorization: `Bearer ${user1Token}` },
      });
      assert.strictEqual(res.status, 200);
      const json = await res.json();
      assert.strictEqual(json.success, true);
      assert.ok(json.data);
    });
  });
});
