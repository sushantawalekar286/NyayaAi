import assert from 'node:assert/strict';
import test from 'node:test';
import http from 'node:http';
import app from '../src/app.js';
import Case from '../src/models/Case.js';
import CaseMember from '../src/models/CaseMember.js';
import Conversation from '../src/models/Conversation.js';
import User from '../src/models/User.js';
import VoiceSession from '../src/models/VoiceSession.js';
import { requirePermission, roleMiddleware } from '../src/middleware/role.middleware.js';
import {
  chatPrivateResourceBoundary,
  voicePrivateResourceBoundary,
} from '../src/middleware/private-resource-boundary.middleware.js';
import { generateAccessToken } from '../src/utils/jwt.util.js';

const roles = ['Citizen', 'Law Student', 'Lawyer', 'Admin'];

const startServer = async () => {
  const server = http.createServer(app);
  await new Promise((resolve, reject) => {
    server.once('error', reject);
    server.listen(0, '127.0.0.1', resolve);
  });
  return server;
};

const closeServer = async (server) =>
  new Promise((resolve, reject) => {
    server.close((error) => (error ? reject(error) : resolve()));
    server.closeAllConnections();
  });

test('Chat and Voice feature gates allow canonical roles and reject unknown roles', () => {
  const invoke = (middleware, role) => {
    const result = { status: 200, nextCalled: false };
    const res = {
      status(status) {
        result.status = status;
        return this;
      },
      json() {
        return this;
      },
    };

    middleware({ user: { role } }, res, () => {
      result.nextCalled = true;
    });
    return result;
  };

  for (const role of roles) {
    assert.equal(invoke(requirePermission('use_legal_chat'), role).nextCalled, true);
    assert.equal(
      invoke(roleMiddleware(roles), role).nextCalled,
      true,
      `${role} should retain Voice access`
    );
  }

  assert.equal(invoke(requirePermission('use_legal_chat'), 'Unknown').status, 403);
  assert.equal(invoke(roleMiddleware(roles), 'Unknown').status, 403);
});

test("Admin cannot access another user's Chat or Voice resources through direct APIs", async (t) => {
  const admin = {
    _id: '64b000000000000000000001',
    email: 'admin@example.test',
    role: 'Admin',
    isActive: true,
  };
  const otherUserId = '64b000000000000000000002';
  const conversationId = '64b000000000000000000003';
  const messageId = '64b000000000000000000004';
  const sessionId = 'session-owned-by-another-user';

  t.mock.method(User, 'findById', async () => admin);
  t.mock.method(Conversation, 'findById', async () => ({
    userId: otherUserId,
    caseId: null,
  }));
  t.mock.method(VoiceSession, 'findOne', async () => ({
    userId: otherUserId,
    caseId: null,
  }));

  const server = await startServer();
  const baseUrl = `http://127.0.0.1:${server.address().port}/api/v1`;
  const headers = { Authorization: `Bearer ${generateAccessToken(admin)}` };

  try {
    const chatRequests = [
      ['GET', `/chat/conversations/${conversationId}`],
      ['PATCH', `/chat/conversations/${conversationId}`],
      ['DELETE', `/chat/conversations/${conversationId}`],
      ['POST', `/chat/conversations/${conversationId}/messages`],
      ['POST', `/chat/conversations/${conversationId}/stop`],
      [
        'POST',
        `/chat/conversations/${conversationId}/messages/${messageId}/regenerate`,
      ],
    ];

    for (const [method, path] of chatRequests) {
      const response = await fetch(`${baseUrl}${path}`, {
        method,
        headers: { ...headers, 'Content-Type': 'application/json' },
        body: method === 'GET' || method === 'DELETE' ? undefined : '{}',
      });
      assert.equal(response.status, 403, `${method} ${path}`);
    }

    const voiceRequests = [
      ['GET', `/voice/sessions/${sessionId}`],
      ['POST', `/voice/sessions/${sessionId}/turns`],
      ['POST', `/voice/sessions/${sessionId}/transcribe`],
      ['POST', `/voice/sessions/${sessionId}/interrupt`],
      ['POST', `/voice/sessions/${sessionId}/end`],
      ['GET', `/voice/sessions/${sessionId}/transcript`],
    ];

    for (const [method, path] of voiceRequests) {
      const response = await fetch(`${baseUrl}${path}`, {
        method,
        headers,
        body: method === 'GET' ? undefined : '{}',
      });
      assert.equal(response.status, 403, `${method} ${path}`);
    }

    const unauthenticated = await fetch(
      `${baseUrl}/chat/conversations/${conversationId}`
    );
    assert.equal(unauthenticated.status, 401);
  } finally {
    await closeServer(server);
  }
});

test('Admin cannot link Chat or Voice resources to a case without membership', async (t) => {
  const admin = {
    _id: '64b000000000000000000011',
    email: 'admin@example.test',
    role: 'Admin',
    isActive: true,
  };
  const caseId = '64b000000000000000000012';

  t.mock.method(User, 'findById', async () => admin);
  t.mock.method(Case, 'findById', async () => ({
    ownerId: '64b000000000000000000013',
  }));
  t.mock.method(CaseMember, 'findOne', async () => null);

  const server = await startServer();
  const baseUrl = `http://127.0.0.1:${server.address().port}/api/v1`;
  const headers = {
    Authorization: `Bearer ${generateAccessToken(admin)}`,
    'Content-Type': 'application/json',
  };

  try {
    for (const path of ['/chat/conversations', '/voice/sessions']) {
      const response = await fetch(`${baseUrl}${path}`, {
        method: 'POST',
        headers,
        body: JSON.stringify({ caseId }),
      });
      assert.equal(response.status, 403, path);
    }
  } finally {
    await closeServer(server);
  }
});

test('Admin case-linked resources still require case ownership or membership', async (t) => {
  const admin = {
    _id: '64b000000000000000000021',
    email: 'admin@example.test',
    role: 'Admin',
    isActive: true,
  };
  const caseId = '64b000000000000000000022';
  const conversationId = '64b000000000000000000023';
  const sessionId = 'session-linked-to-another-case';

  t.mock.method(User, 'findById', async () => admin);
  t.mock.method(Conversation, 'findById', async () => ({
    userId: admin._id,
    caseId,
  }));
  t.mock.method(VoiceSession, 'findOne', async () => ({
    userId: admin._id,
    caseId,
  }));
  t.mock.method(Case, 'findById', async () => ({
    ownerId: '64b000000000000000000024',
  }));
  t.mock.method(CaseMember, 'findOne', async () => null);

  const server = await startServer();
  const baseUrl = `http://127.0.0.1:${server.address().port}/api/v1`;
  const headers = { Authorization: `Bearer ${generateAccessToken(admin)}` };

  try {
    for (const path of [
      `/chat/conversations/${conversationId}`,
      `/voice/sessions/${sessionId}/transcript`,
    ]) {
      const response = await fetch(`${baseUrl}${path}`, { headers });
      assert.equal(response.status, 403, path);
    }
  } finally {
    await closeServer(server);
  }
});

test('Admin owners retain access to their own Chat and Voice resources', async (t) => {
  const admin = {
    _id: '64b000000000000000000031',
    role: 'Admin',
  };
  const conversationId = '64b000000000000000000034';
  const sessionId = 'session-owned-by-admin';

  t.mock.method(Conversation, 'findById', async () => ({
    userId: admin._id,
    caseId: null,
  }));
  t.mock.method(VoiceSession, 'findOne', async () => ({
    userId: admin._id,
    caseId: null,
  }));

  const invoke = async (middleware, path) => {
    const result = { status: 200, nextCalled: false };
    const res = {
      status(status) {
        result.status = status;
        return this;
      },
      json() {
        return this;
      },
    };

    await middleware(
      { method: 'GET', path, user: admin, body: {} },
      res,
      () => {
        result.nextCalled = true;
      }
    );
    return result;
  };

  const chatResult = await invoke(
    chatPrivateResourceBoundary,
    `/conversations/${conversationId}`
  );
  const voiceResult = await invoke(
    voicePrivateResourceBoundary,
    `/sessions/${sessionId}`
  );

  assert.equal(chatResult.nextCalled, true);
  assert.equal(chatResult.status, 200);
  assert.equal(voiceResult.nextCalled, true);
  assert.equal(voiceResult.status, 200);
});

test('Admin-owned resources linked to an accepted case member remain accessible', async (t) => {
  const admin = {
    _id: '64b000000000000000000041',
    role: 'Admin',
  };
  const caseId = '64b000000000000000000042';
  const conversationId = '64b000000000000000000043';
  const sessionId = 'session-admin-case-member';

  t.mock.method(Conversation, 'findById', async () => ({
    userId: admin._id,
    caseId,
  }));
  t.mock.method(VoiceSession, 'findOne', async () => ({
    userId: admin._id,
    caseId,
  }));
  t.mock.method(Case, 'findById', async () => ({
    ownerId: '64b000000000000000000044',
  }));
  const findMembership = t.mock.method(CaseMember, 'findOne', async () => ({
    status: 'Accepted',
  }));

  const invoke = async (middleware, path) => {
    const result = { status: 200, nextCalled: false };
    const res = {
      status(status) {
        result.status = status;
        return this;
      },
      json() {
        return this;
      },
    };

    await middleware(
      { method: 'GET', path, user: admin, body: {} },
      res,
      () => {
        result.nextCalled = true;
      }
    );
    return result;
  };

  const chatResult = await invoke(
    chatPrivateResourceBoundary,
    `/conversations/${conversationId}`
  );
  const voiceResult = await invoke(
    voicePrivateResourceBoundary,
    `/sessions/${sessionId}`
  );

  assert.equal(chatResult.nextCalled, true);
  assert.equal(voiceResult.nextCalled, true);
  assert.equal(findMembership.mock.calls.length, 2);
  for (const call of findMembership.mock.calls) {
    assert.equal(call.arguments[0].status, 'Accepted');
  }
});

test('Direct Chat and Voice APIs reject unauthenticated, malformed, and missing resources', async (t) => {
  const admin = {
    _id: '64b000000000000000000051',
    role: 'Admin',
    isActive: true,
  };
  const missingConversationId = '64b000000000000000000052';

  t.mock.method(User, 'findById', async () => admin);
  const missingResourceQuery = () => ({
    populate() {
      return this;
    },
    lean: async () => null,
  });
  let conversationLookupCount = 0;
  let voiceSessionLookupCount = 0;
  t.mock.method(Conversation, 'findById', () => {
    conversationLookupCount += 1;
    return conversationLookupCount === 1
      ? Promise.resolve(null)
      : missingResourceQuery();
  });
  t.mock.method(VoiceSession, 'findOne', () => {
    voiceSessionLookupCount += 1;
    return voiceSessionLookupCount === 1
      ? Promise.resolve(null)
      : missingResourceQuery();
  });

  const server = await startServer();
  const baseUrl = `http://127.0.0.1:${server.address().port}/api/v1`;
  const headers = { Authorization: `Bearer ${generateAccessToken(admin)}` };

  try {
    const unauthenticatedChat = await fetch(
      `${baseUrl}/chat/conversations/${missingConversationId}`
    );
    const unauthenticatedVoice = await fetch(
      `${baseUrl}/voice/sessions/session-not-found`
    );
    assert.equal(unauthenticatedChat.status, 401);
    assert.equal(unauthenticatedVoice.status, 401);

    const malformedConversation = await fetch(
      `${baseUrl}/chat/conversations/not-an-object-id`,
      { headers }
    );
    const missingConversation = await fetch(
      `${baseUrl}/chat/conversations/${missingConversationId}`,
      { headers }
    );
    const missingVoiceSession = await fetch(
      `${baseUrl}/voice/sessions/session-not-found`,
      { headers }
    );
    const missingVoiceId = await fetch(
      `${baseUrl}/voice/sessions//transcript`,
      { headers }
    );

    assert.equal(malformedConversation.status, 400);
    assert.equal(missingConversation.status, 404);
    assert.equal(missingVoiceSession.status, 404);
    assert.equal(missingVoiceId.status, 404);
  } finally {
    await closeServer(server);
  }
});
