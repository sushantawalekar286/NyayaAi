import assert from 'node:assert/strict';
import test from 'node:test';
import express from 'express';
import http from 'node:http';
import mongoose from 'mongoose';
import AuditLog from '../src/models/AuditLog.js';
import Case from '../src/models/Case.js';
import CaseMember from '../src/models/CaseMember.js';
import User from '../src/models/User.js';
import { verifyDocAccess } from '../src/controllers/document.controller.js';
import documentRoutes from '../src/routes/document.routes.js';
import caseRoutes from '../src/routes/case.routes.js';
import researchRoutes from '../src/routes/research.routes.js';
import adminRoutes from '../src/routes/admin.routes.js';
import {
  FEATURE_PERMISSIONS,
  hasPermission,
  normalizeRole,
} from '../src/middleware/permission.config.js';
import {
  requireFeaturePermission,
  roleMiddleware,
} from '../src/middleware/role.middleware.js';
import { generateAccessToken } from '../src/utils/jwt.util.js';
import { canAccessFeature } from '../../web/src/features/auth/featureAccess.js';

const roles = ['Citizen', 'Law Student', 'Lawyer', 'Admin'];

const permissionMatrix = {
  caseResearch: [true, true, true, true],
  documentAnalysis: [false, true, true, true],
  documentStorage: [true, true, true, true],
  caseWorkspace: [false, true, true, true],
  caseSelfService: [true, true, true, true],
  citizenHelp: [true, false, true, true],
  virtualCourtroom: [false, true, true, true],
  legalDrafting: [false, true, true, true],
  lawAcademy: [false, true, false, true],
  adminUsers: [false, false, false, true],
  adminPlatform: [false, false, false, true],
  adminAuditLogs: [false, false, false, true],
};

const closeServer = (server) =>
  new Promise((resolve, reject) => {
    server.close((error) => (error ? reject(error) : resolve()));
    server.closeAllConnections();
  });

test('canonical roles receive only their configured feature permissions', () => {
  for (const [feature, expectedByRole] of Object.entries(permissionMatrix)) {
    const permission = FEATURE_PERMISSIONS[feature];
    assert.ok(permission, `Missing permission mapping for ${feature}`);

    roles.forEach((role, index) => {
      assert.equal(
        hasPermission(role, permission),
        expectedByRole[index],
        `${role} ${expectedByRole[index] ? 'should' : 'should not'} have ${feature}`
      );
    });
  }
});

test('role normalization and feature checks fail closed for unknown values', () => {
  assert.equal(normalizeRole('advocate'), 'Lawyer');
  assert.equal(normalizeRole('LAWSTUDENT'), 'Law Student');
  assert.equal(normalizeRole('unknown'), null);
  assert.equal(normalizeRole('__proto__'), null);
  assert.equal(hasPermission('unknown', 'manage_users'), false);
  assert.equal(hasPermission('Admin', 'unknown_permission'), false);

  const result = { status: 200 };
  const response = {
    status(status) {
      result.status = status;
      return this;
    },
    json() {
      return this;
    },
  };
  roleMiddleware(['unknown'])(
    { user: { role: 'unknown' } },
    response,
    () => {
      result.nextCalled = true;
    }
  );
  assert.equal(result.status, 403);
  assert.equal(result.nextCalled, undefined);
});

test('frontend role visibility stays aligned with backend feature permissions', () => {
  const sharedFeatures = [
    'caseResearch',
    'documentAnalysis',
    'caseWorkspace',
    'citizenHelp',
    'virtualCourtroom',
    'legalDrafting',
    'lawAcademy',
  ];

  for (const feature of sharedFeatures) {
    for (const role of roles) {
      assert.equal(
        canAccessFeature(role, feature),
        hasPermission(role, FEATURE_PERMISSIONS[feature]),
        `${role} policy differs between frontend and backend for ${feature}`
      );
    }
  }
});

test('feature middleware returns 401, denies unknown features, and enforces mapped roles', () => {
  const invoke = (middleware, user) => {
    const result = { status: 200, body: null, nextCalled: false };
    const req = user ? { user } : {};
    const res = {
      status(status) {
        result.status = status;
        return this;
      },
      json(body) {
        result.body = body;
        return this;
      },
    };

    middleware(req, res, () => {
      result.nextCalled = true;
    });
    return result;
  };

  assert.equal(invoke(requireFeaturePermission('documentAnalysis')).status, 401);
  assert.equal(
    invoke(requireFeaturePermission('unknownFeature'), { role: 'Admin' }).status,
    403
  );
  assert.equal(
    invoke(requireFeaturePermission('toString'), { role: 'Admin' }).status,
    403
  );
  assert.equal(
    invoke(requireFeaturePermission('documentAnalysis'), { role: 'Citizen' }).status,
    403
  );
  assert.equal(
    invoke(requireFeaturePermission('documentAnalysis'), { role: 'Law Student' }).nextCalled,
    true
  );
});

test('direct document-analysis API calls reject a Citizen before controller execution', async (t) => {
  const user = {
    _id: '64b000000000000000000001',
    email: 'citizen@example.test',
    role: 'Citizen',
    isActive: true,
  };
  t.mock.method(User, 'findById', async () => user);

  const app = express();
  app.use('/api/v1/documents', documentRoutes);

  const server = http.createServer(app);
  await new Promise((resolve, reject) => {
    server.once('error', reject);
    server.listen(0, '127.0.0.1', resolve);
  });

  try {
    const { port } = server.address();
    const url = `http://127.0.0.1:${port}/api/v1/documents/${user._id}/summarize`;
    const unauthenticated = await fetch(url, { method: 'POST' });
    assert.equal(unauthenticated.status, 401);

    const response = await fetch(url, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${generateAccessToken(user)}`,
      },
    });

    assert.equal(response.status, 403);
    const body = await response.json();
    assert.equal(body.error.code, 'INSUFFICIENT_PERMISSIONS');

    user.role = 'Unrecognized';
    const unknownRoleResponse = await fetch(url, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${generateAccessToken(user)}`,
      },
    });
    assert.equal(unknownRoleResponse.status, 403);
  } finally {
    await closeServer(server);
  }
});

test('Admin role does not bypass standalone or case-document ownership', async (t) => {
  const adminId = new mongoose.Types.ObjectId();
  const ownerId = new mongoose.Types.ObjectId();
  const req = { user: { _id: adminId, role: 'Admin' } };

  const accessToAnotherUserDocument = await verifyDocAccess(req, {
    ownerId,
    caseId: null,
  });
  assert.equal(accessToAnotherUserDocument, null);

  const accessToOwnDocument = await verifyDocAccess(req, {
    ownerId: adminId,
    caseId: null,
  });
  assert.equal(accessToOwnDocument.isOwner, true);

  const caseId = new mongoose.Types.ObjectId();
  t.mock.method(Case, 'findById', async () => ({
    ownerId: { equals: (candidateId) => String(candidateId) === String(ownerId) },
  }));
  t.mock.method(CaseMember, 'findOne', async () => null);
  const accessToAnotherUsersCaseDocument = await verifyDocAccess(req, {
    ownerId,
    caseId,
  });
  assert.equal(accessToAnotherUsersCaseDocument, null);
});

test('direct Admin API calls deny a non-Admin user', async (t) => {
  const user = {
    _id: '64b000000000000000000004',
    email: 'citizen@example.test',
    role: 'Citizen',
    isActive: true,
  };
  t.mock.method(User, 'findById', async () => user);

  const app = express();
  app.use('/api/v1/admin', adminRoutes);

  const server = http.createServer(app);
  await new Promise((resolve, reject) => {
    server.once('error', reject);
    server.listen(0, '127.0.0.1', resolve);
  });

  try {
    const { port } = server.address();
    const response = await fetch(`http://127.0.0.1:${port}/api/v1/admin/users`, {
      headers: {
        Authorization: `Bearer ${generateAccessToken(user)}`,
      },
    });

    assert.equal(response.status, 403);
    const body = await response.json();
    assert.equal(body.error.code, 'FORBIDDEN');
  } finally {
    await closeServer(server);
  }
});

test('direct case-intelligence generation rejects a Citizen who owns the case', async (t) => {
  const userId = '64b000000000000000000002';
  const caseId = '64b000000000000000000003';
  const user = {
    _id: userId,
    email: 'citizen@example.test',
    role: 'Citizen',
    isActive: true,
  };
  t.mock.method(User, 'findById', async () => user);
  t.mock.method(Case, 'findById', async () => ({
    ownerId: {
      equals: (candidateId) => String(candidateId) === userId,
    },
  }));

  const app = express();
  app.use('/api/v1/cases', caseRoutes);

  const server = http.createServer(app);
  await new Promise((resolve, reject) => {
    server.once('error', reject);
    server.listen(0, '127.0.0.1', resolve);
  });

  try {
    const { port } = server.address();
    const response = await fetch(
      `http://127.0.0.1:${port}/api/v1/cases/${caseId}/intelligence/generate`,
      {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${generateAccessToken(user)}`,
        },
      }
    );

    assert.equal(response.status, 403);
    const body = await response.json();
    assert.equal(body.error.code, 'INSUFFICIENT_PERMISSIONS');
  } finally {
    await closeServer(server);
  }
});

test('direct Research APIs authenticate and allow all canonical roles', async (t) => {
  const user = {
    _id: '64b000000000000000000011',
    email: 'research-user@example.test',
    role: 'Citizen',
    isActive: true,
  };
  t.mock.method(User, 'findById', async () => user);

  const app = express();
  app.use(express.json());
  app.use('/api/v1/research', researchRoutes);

  const server = http.createServer(app);
  await new Promise((resolve, reject) => {
    server.once('error', reject);
    server.listen(0, '127.0.0.1', resolve);
  });

  try {
    const { port } = server.address();
    const baseUrl = `http://127.0.0.1:${port}/api/v1/research`;

    for (const role of roles) {
      user.role = role;
      const token = generateAccessToken(user);

      for (const endpoint of ['/assistant', '/synthesize', '/situation']) {
        const response = await fetch(`${baseUrl}${endpoint}`, {
          method: 'POST',
          headers: {
            Authorization: `Bearer ${token}`,
            'Content-Type': 'application/json',
          },
          body: JSON.stringify({}),
        });
        assert.equal(response.status, 400, `${role} should pass the ${endpoint} feature gate`);
        assert.equal((await response.json()).error.code, 'VALIDATION_ERROR');
      }
    }

    const unauthenticated = await fetch(`${baseUrl}/situation`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({}),
    });
    assert.equal(unauthenticated.status, 401);
  } finally {
    await closeServer(server);
  }
});

test('direct Case Workshop APIs deny Citizens and allow other canonical roles', async (t) => {
  const user = {
    _id: '64b000000000000000000012',
    email: 'case-user@example.test',
    role: 'Citizen',
    isActive: true,
  };
  const caseId = '64b000000000000000000013';
  const caseDoc = {
    _id: caseId,
    ownerId: { equals: (candidateId) => String(candidateId) === user._id },
    intelligenceStatus: 'not_generated',
  };
  t.mock.method(User, 'findById', async () => user);
  const findCase = t.mock.method(Case, 'findById', async () => caseDoc);

  const app = express();
  app.use('/api/v1/cases', caseRoutes);

  const server = http.createServer(app);
  await new Promise((resolve, reject) => {
    server.once('error', reject);
    server.listen(0, '127.0.0.1', resolve);
  });

  try {
    const { port } = server.address();
    const url = `http://127.0.0.1:${port}/api/v1/cases/${caseId}/intelligence/status`;

    for (const role of roles) {
      user.role = role;
      findCase.mock.resetCalls();
      const response = await fetch(url, {
        headers: { Authorization: `Bearer ${generateAccessToken(user)}` },
      });

      if (role === 'Citizen') {
        assert.equal(response.status, 403);
        assert.equal((await response.json()).error.code, 'INSUFFICIENT_PERMISSIONS');
        assert.equal(findCase.mock.calls.length, 0, 'Citizen must be denied before case lookup');
      } else {
        assert.equal(response.status, 200, `${role} should access an owned case workspace`);
      }
    }

    const malformedResourceId = await fetch(
      `http://127.0.0.1:${port}/api/v1/cases/${caseId}/precedents/not-an-object-id`,
      { headers: { Authorization: `Bearer ${generateAccessToken(user)}` } }
    );
    assert.equal(malformedResourceId.status, 400);
    assert.equal((await malformedResourceId.json()).error.code, 'INVALID_ID');

    const unauthenticated = await fetch(url);
    assert.equal(unauthenticated.status, 401);
  } finally {
    await closeServer(server);
  }
});

test('Admin cannot access another users case without ownership or accepted membership', async (t) => {
  const user = {
    _id: '64b000000000000000000019',
    email: 'admin@example.test',
    role: 'Admin',
    isActive: true,
  };
  const caseId = '64b000000000000000000020';
  t.mock.method(User, 'findById', async () => user);
  t.mock.method(Case, 'findById', async () => ({
    _id: caseId,
    ownerId: { equals: () => false },
    intelligenceStatus: 'completed',
  }));
  t.mock.method(CaseMember, 'findOne', async () => null);
  t.mock.method(AuditLog, 'create', async () => ({}));

  const app = express();
  app.use('/api/v1/cases', caseRoutes);
  const server = http.createServer(app);
  await new Promise((resolve, reject) => {
    server.once('error', reject);
    server.listen(0, '127.0.0.1', resolve);
  });

  try {
    const { port } = server.address();
    const response = await fetch(
      `http://127.0.0.1:${port}/api/v1/cases/${caseId}/intelligence/status`,
      { headers: { Authorization: `Bearer ${generateAccessToken(user)}` } }
    );
    assert.equal(response.status, 403);
    assert.equal((await response.json()).error.code, 'FORBIDDEN');
  } finally {
    await closeServer(server);
  }
});

test('case members need per-case permissions and document access is independently authorized', async (t) => {
  const user = {
    _id: '64b000000000000000000014',
    email: 'member@example.test',
    role: 'Lawyer',
    isActive: true,
  };
  const caseId = '64b000000000000000000015';
  let caseOwnerMatchesUser = false;
  const caseDoc = {
    _id: caseId,
    ownerId: { equals: () => caseOwnerMatchesUser },
    intelligenceStatus: 'completed',
  };
  const membership = {
    role: 'viewer',
    permissions: ['view_research', 'view_documents'],
  };
  t.mock.method(User, 'findById', async () => user);
  t.mock.method(Case, 'findById', async () => caseDoc);
  const findMembership = t.mock.method(CaseMember, 'findOne', async () => membership);

  const app = express();
  app.use('/api/v1/cases', caseRoutes);
  const server = http.createServer(app);
  await new Promise((resolve, reject) => {
    server.once('error', reject);
    server.listen(0, '127.0.0.1', resolve);
  });

  try {
    const { port } = server.address();
    const baseUrl = `http://127.0.0.1:${port}/api/v1/cases/${caseId}`;
    const token = generateAccessToken(user);
    const statusResponse = await fetch(`${baseUrl}/intelligence/status`, {
      headers: { Authorization: `Bearer ${token}` },
    });
    assert.equal(statusResponse.status, 200);

    const createPartyResponse = await fetch(`${baseUrl}/parties`, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${token}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ name: 'Unauthorized Party', role: 'Witness' }),
    });
    assert.equal(createPartyResponse.status, 403);
    assert.equal((await createPartyResponse.json()).error.code, 'INSUFFICIENT_CASE_PERMISSIONS');

    const document = { ownerId: { equals: () => false }, caseId };
    const citizenRequest = { user: { _id: user._id, role: 'Citizen' } };
    membership.permissions = ['view_research'];
    assert.equal(
      await verifyDocAccess(citizenRequest, document),
      null,
      'Case membership without view_documents must not grant document access'
    );

    membership.permissions = ['view_documents'];
    const permittedDocumentAccess = await verifyDocAccess(citizenRequest, document);
    assert.equal(permittedDocumentAccess.isOwner, false);
    assert.deepEqual(permittedDocumentAccess.permissions, ['view_documents']);

    caseOwnerMatchesUser = true;
    const ownCaseDocumentAccess = await verifyDocAccess(citizenRequest, document);
    assert.equal(ownCaseDocumentAccess.isOwner, true);
    assert.ok(findMembership.mock.calls.length >= 2);
  } finally {
    await closeServer(server);
  }
});

test('case creation APIs reject malformed cross-resource reference IDs', async (t) => {
  const user = {
    _id: '64b000000000000000000017',
    email: 'case-owner@example.test',
    role: 'Lawyer',
    isActive: true,
  };
  const caseId = '64b000000000000000000018';
  const caseDoc = {
    _id: caseId,
    ownerId: { equals: (candidateId) => String(candidateId) === user._id },
  };
  t.mock.method(User, 'findById', async () => user);
  t.mock.method(Case, 'findById', async () => caseDoc);

  const app = express();
  app.use(express.json());
  app.use('/api/v1/cases', caseRoutes);
  const server = http.createServer(app);
  await new Promise((resolve, reject) => {
    server.once('error', reject);
    server.listen(0, '127.0.0.1', resolve);
  });

  try {
    const { port } = server.address();
    const baseUrl = `http://127.0.0.1:${port}/api/v1/cases/${caseId}`;
    const headers = {
      Authorization: `Bearer ${generateAccessToken(user)}`,
      'Content-Type': 'application/json',
    };

    const partyResponse = await fetch(`${baseUrl}/parties`, {
      method: 'POST',
      headers,
      body: JSON.stringify({
        name: 'Malformed Reference Party',
        role: 'Witness',
        associatedClaims: [{ summary: 'Malformed reference', documentId: '123456789012' }],
      }),
    });
    assert.equal(partyResponse.status, 400);
    assert.equal((await partyResponse.json()).error.code, 'INVALID_ID');

    const issueResponse = await fetch(`${baseUrl}/issues`, {
      method: 'POST',
      headers,
      body: JSON.stringify({
        title: 'Malformed Reference Issue',
        description: 'Reject malformed referenced document identifiers',
        issueCategory: 'Substantive Law',
        relatedDocumentIds: ['123456789012'],
      }),
    });
    assert.equal(issueResponse.status, 400);
    assert.equal((await issueResponse.json()).error.code, 'INVALID_ID');
  } finally {
    await closeServer(server);
  }
});

test('document download paths reject malformed IDs before controller access', async (t) => {
  const user = {
    _id: '64b000000000000000000016',
    email: 'document-user@example.test',
    role: 'Law Student',
    isActive: true,
  };
  t.mock.method(User, 'findById', async () => user);

  const app = express();
  app.use('/api/v1/documents', documentRoutes);
  const server = http.createServer(app);
  await new Promise((resolve, reject) => {
    server.once('error', reject);
    server.listen(0, '127.0.0.1', resolve);
  });

  try {
    const { port } = server.address();
    const response = await fetch(
      `http://127.0.0.1:${port}/api/v1/documents/not-an-object-id/download`,
      { headers: { Authorization: `Bearer ${generateAccessToken(user)}` } }
    );
    assert.equal(response.status, 400);
    assert.equal((await response.json()).error.code, 'INVALID_ID');
  } finally {
    await closeServer(server);
  }
});
