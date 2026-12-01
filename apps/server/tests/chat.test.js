import { describe, it, before, after } from 'node:test';
import assert from 'node:assert/strict';
import mongoose from 'mongoose';
import http from 'node:http';
import app from '../src/app.js';
import User from '../src/models/User.js';
import Case from '../src/models/Case.js';
import CaseMember from '../src/models/CaseMember.js';
import Conversation from '../src/models/Conversation.js';
import Message from '../src/models/Message.js';

const TEST_PORT = 5064;
const BASE_URL = `http://localhost:${TEST_PORT}/api/v1`;
const TEST_DB_URI = 'mongodb://localhost:27017/nyaya_ai_chat_test';

let server;
let userOneToken = null;
let userTwoToken = null;
let userOne = null;
let userTwo = null;
let userOneCase = null;

describe('NyayaAI Phase 11: Legal Chatbot & Conversations Test Suite', () => {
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
    await Conversation.deleteMany({});
    await Message.deleteMany({});

    await new Promise((resolve) => {
      server = http.createServer(app).listen(TEST_PORT, resolve);
    });

    const passHash = await User.hashPassword('Password@123');

    userOne = await User.create({
      fullName: 'Adv. Ritu Kumar',
      email: 'ritu.kumar@nyaya-ai.in',
      passwordHash: passHash,
      role: 'Lawyer',
      isActive: true,
      isVerified: true,
    });

    userTwo = await User.create({
      fullName: 'Adv. Vikram Seth',
      email: 'vikram.seth@nyaya-ai.in',
      passwordHash: passHash,
      role: 'Lawyer',
      isActive: true,
      isVerified: true,
    });

    userOneCase = await Case.create({
      ownerId: userOne._id,
      caseRefNumber: 'NYA-CRIM-2026-CH01',
      title: 'State of Maharashtra v. Rajesh Patil',
      court: 'High Court of Bombay',
      caseType: 'Criminal',
      clientName: 'Rajesh Patil',
      opposingParty: 'State of Maharashtra',
      status: 'Active',
    });

    // Obtain login tokens
    async function login(email) {
      const res = await fetch(`${BASE_URL}/auth/login`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email, password: 'Password@123' }),
      });
      const data = await res.json();
      return data.data?.accessToken;
    }

    userOneToken = await login('ritu.kumar@nyaya-ai.in');
    userTwoToken = await login('vikram.seth@nyaya-ai.in');
  });

  after(async () => {
    if (server) {
      await new Promise((resolve) => server.close(resolve));
    }
    await User.deleteMany({});
    await Case.deleteMany({});
    await CaseMember.deleteMany({});
    await Conversation.deleteMany({});
    await Message.deleteMany({});
    await mongoose.disconnect();
  });

  describe('1. Authentication and Input Validation on Conversations', () => {
    it('should reject unauthenticated request to /conversations with 401', async () => {
      const res = await fetch(`${BASE_URL}/chat/conversations`);
      assert.equal(res.status, 401);
    });

    it('should reject invalid caseId format with 400', async () => {
      const res = await fetch(`${BASE_URL}/chat/conversations`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${userOneToken}`,
        },
        body: JSON.stringify({
          title: 'Invalid Case Link Inquiry',
          caseId: 'invalid-hex-id',
        }),
      });
      assert.equal(res.status, 400);
      const data = await res.json();
      assert.equal(data.success, false);
    });

    it('should reject linking conversation to non-existent case with 404', async () => {
      const nonExistentCaseId = new mongoose.Types.ObjectId();
      const res = await fetch(`${BASE_URL}/chat/conversations`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${userOneToken}`,
        },
        body: JSON.stringify({
          title: 'Ghost Case Link',
          caseId: nonExistentCaseId.toString(),
        }),
      });
      assert.equal(res.status, 404);
    });

    it('should forbid userTwo from linking conversation to userOne case with 403', async () => {
      const res = await fetch(`${BASE_URL}/chat/conversations`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${userTwoToken}`,
        },
        body: JSON.stringify({
          title: 'Unauthorized Case Link',
          caseId: userOneCase._id.toString(),
        }),
      });
      assert.equal(res.status, 403);
    });
  });

  describe('2. Conversation Lifecycle and Multi-Tenant Isolation', () => {
    let convIdOne = null;

    it('should allow userOne to create a general conversation', async () => {
      const res = await fetch(`${BASE_URL}/chat/conversations`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${userOneToken}`,
        },
        body: JSON.stringify({
          title: 'Anticipatory Bail Inquiry',
          category: 'Criminal BNS',
        }),
      });
      assert.equal(res.status, 201);
      const data = await res.json();
      assert.equal(data.success, true);
      assert.equal(data.data.title, 'Anticipatory Bail Inquiry');
      assert.equal(data.data.category, 'Criminal BNS');
      assert.equal(data.data.status, 'active');
      convIdOne = data.data._id;
    });

    it('should allow userOne to link a conversation to their own case', async () => {
      const res = await fetch(`${BASE_URL}/chat/conversations`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${userOneToken}`,
        },
        body: JSON.stringify({
          title: 'Patil Case Strategy Thread',
          category: 'Criminal BNS',
          caseId: userOneCase._id.toString(),
        }),
      });
      assert.equal(res.status, 201);
      const data = await res.json();
      assert.equal(data.data.caseId, userOneCase._id.toString());
    });

    it('should list only conversations belonging to userOne (tenant isolation)', async () => {
      const res = await fetch(`${BASE_URL}/chat/conversations`, {
        headers: { Authorization: `Bearer ${userOneToken}` },
      });
      assert.equal(res.status, 200);
      const data = await res.json();
      assert.equal(data.success, true);
      assert.equal(data.data.length, 2);

      // Verify userTwo has 0 conversations
      const resTwo = await fetch(`${BASE_URL}/chat/conversations`, {
        headers: { Authorization: `Bearer ${userTwoToken}` },
      });
      assert.equal(resTwo.status, 200);
      const dataTwo = await resTwo.json();
      assert.equal(dataTwo.data.length, 0);
    });

    it('should forbid userTwo from retrieving userOne conversation by ID with 403', async () => {
      const res = await fetch(`${BASE_URL}/chat/conversations/${convIdOne}`, {
        headers: { Authorization: `Bearer ${userTwoToken}` },
      });
      assert.equal(res.status, 403);
    });

    it('should allow userOne to update conversation metadata via PATCH', async () => {
      const res = await fetch(`${BASE_URL}/chat/conversations/${convIdOne}`, {
        method: 'PATCH',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${userOneToken}`,
        },
        body: JSON.stringify({
          title: 'Updated Bail Jurisprudence Inquiry',
          isPinned: true,
        }),
      });
      assert.equal(res.status, 200);
      const data = await res.json();
      assert.equal(data.data.title, 'Updated Bail Jurisprudence Inquiry');
      assert.equal(data.data.isPinned, true);
    });
  });

  describe('3. Messaging, Source Grounding & Generation Control', () => {
    let testConvId = null;
    let assistantMessageId = null;

    before(async () => {
      const conv = await Conversation.create({
        userId: userOne._id,
        title: 'Bail Guidelines Testing',
        category: 'Criminal BNS',
      });
      testConvId = conv._id.toString();
    });

    it('should reject empty message content with 400', async () => {
      const res = await fetch(`${BASE_URL}/chat/conversations/${testConvId}/messages`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${userOneToken}`,
        },
        body: JSON.stringify({ content: '   ' }),
      });
      assert.equal(res.status, 400);
    });

    it('should send query and persist user & assistant messages with disclaimer', async () => {
      const res = await fetch(`${BASE_URL}/chat/conversations/${testConvId}/messages`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${userOneToken}`,
        },
        body: JSON.stringify({
          content: 'What are the conditions for default bail under Section 167 CrPC and Section 187 BNSS?',
        }),
      });
      assert.equal(res.status, 201);
      const data = await res.json();
      assert.equal(data.success, true);
      assert.ok(data.data.userMessage);
      assert.ok(data.data.assistantMessage);
      assert.equal(data.data.userMessage.sender, 'user');
      assert.equal(data.data.assistantMessage.sender, 'assistant');
      assert.ok(['completed', 'failed'].includes(data.data.assistantMessage.generationStatus));
      if (data.data.assistantMessage.generationStatus === 'failed') {
        assert.ok(data.data.assistantMessage.content.includes('Live Legal Analysis Unavailable'));
      }
      assert.ok(data.data.assistantMessage.disclaimer);

      assistantMessageId = data.data.assistantMessage._id;
    });

    it('should mark a truncated AI stream as failed instead of inventing a completion', async () => {
      const previousAiServiceUrl = process.env.AI_SERVICE_URL;
      const mockAiServer = http.createServer((req, res) => {
        res.writeHead(200, { 'Content-Type': 'text/event-stream' });
        res.write('event: token\ndata: {"token":"partial legal analysis"}\n\n');
        res.end();
      });

      await new Promise((resolve) => mockAiServer.listen(0, '127.0.0.1', resolve));
      process.env.AI_SERVICE_URL = `http://127.0.0.1:${mockAiServer.address().port}`;

      try {
        const res = await fetch(`${BASE_URL}/chat/conversations/${testConvId}/messages`, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${userOneToken}`,
            Accept: 'text/event-stream',
          },
          body: JSON.stringify({ content: 'Explain the relevant statute.' }),
        });
        const stream = await res.text();
        const completionEvent = stream
          .split('\n\n')
          .find((frame) => frame.startsWith('event: message_complete'));
        const completionData = JSON.parse(completionEvent.split('\n').find((line) => line.startsWith('data:')).slice(5));

        assert.equal(completionData.assistantMessage.generationStatus, 'failed');
        assert.match(completionData.assistantMessage.content, /ended the response before a complete legal analysis/i);
        assert.doesNotMatch(completionData.assistantMessage.content, /partial legal analysis|completed retrieval/i);
        assert.match(stream, /INCOMPLETE_AI_STREAM/);
      } finally {
        if (previousAiServiceUrl === undefined) {
          delete process.env.AI_SERVICE_URL;
        } else {
          process.env.AI_SERVICE_URL = previousAiServiceUrl;
        }
        await new Promise((resolve, reject) => {
          mockAiServer.close((error) => error ? reject(error) : resolve());
        });
      }
    });

    it('should allow stopping active generation via /stop endpoint', async () => {
      const res = await fetch(`${BASE_URL}/chat/conversations/${testConvId}/stop`, {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${userOneToken}`,
        },
      });
      assert.equal(res.status, 200);
      const data = await res.json();
      assert.equal(data.success, true);
    });

    it('should allow regenerating assistant message', async () => {
      const res = await fetch(
        `${BASE_URL}/chat/conversations/${testConvId}/messages/${assistantMessageId}/regenerate`,
        {
          method: 'POST',
          headers: {
            Authorization: `Bearer ${userOneToken}`,
          },
        }
      );
      assert.equal(res.status, 200);
      const data = await res.json();
      assert.equal(data.success, true);
      assert.ok(data.data.content);
    });

    it('should delete conversation and cascade delete all messages', async () => {
      const res = await fetch(`${BASE_URL}/chat/conversations/${testConvId}`, {
        method: 'DELETE',
        headers: { Authorization: `Bearer ${userOneToken}` },
      });
      assert.equal(res.status, 200);

      // Verify conversation deleted
      const checkConv = await Conversation.findById(testConvId);
      assert.equal(checkConv, null);

      // Verify messages deleted
      const checkMsgs = await Message.find({ conversationId: testConvId });
      assert.equal(checkMsgs.length, 0);
    });
  });
});