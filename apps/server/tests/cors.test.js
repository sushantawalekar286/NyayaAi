import { describe, it, before, after, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import app, { getAllowedOrigins } from '../src/app.js';

const TEST_PORT = 5069;
const BASE_URL = `http://localhost:${TEST_PORT}/api/v1`;

describe('NyayaAI P0.1: Production CORS Allowlist Security Suite', () => {
  let server;
  const savedEnv = {
    NODE_ENV: process.env.NODE_ENV,
    FRONTEND_URL: process.env.FRONTEND_URL,
    ALLOWED_ORIGINS: process.env.ALLOWED_ORIGINS,
  };

  before(async () => {
    await new Promise((resolve) => {
      server = http.createServer(app).listen(TEST_PORT, resolve);
    });
  });

  afterEach(() => {
    for (const [key, val] of Object.entries(savedEnv)) {
      if (val === undefined) {
        delete process.env[key];
      } else {
        process.env[key] = val;
      }
    }
  });

  after(async () => {
    if (server) {
      await new Promise((resolve) => server.close(resolve));
    }
  });

  it('should allow configured FRONTEND_URL and ALLOWED_ORIGINS in production', async () => {
    process.env.NODE_ENV = 'production';
    process.env.FRONTEND_URL = 'https://nyaya.example.in';
    process.env.ALLOWED_ORIGINS = 'https://app.nyaya.example.in, https://admin.nyaya.example.in';

    const res = await fetch(`${BASE_URL}/health`, {
      headers: { Origin: 'https://app.nyaya.example.in' },
    });

    assert.equal(res.status, 200);
    assert.equal(res.headers.get('access-control-allow-origin'), 'https://app.nyaya.example.in');
    assert.equal(res.headers.get('access-control-allow-credentials'), 'true');
  });

  it('should reject unapproved browser origins with 403 and no ACAO header', async () => {
    process.env.NODE_ENV = 'production';
    process.env.FRONTEND_URL = 'https://nyaya.example.in';
    delete process.env.ALLOWED_ORIGINS;

    const res = await fetch(`${BASE_URL}/health`, {
      headers: { Origin: 'https://evil.attacker.example' },
    });

    assert.equal(res.status, 403);
    assert.equal(res.headers.get('access-control-allow-origin'), null);
    const body = await res.json();
    assert.equal(body.error.code, 'CORS_ORIGIN_DENIED');
  });

  it('should fail safely in production when allowlist is missing (rejects localhost too)', async () => {
    process.env.NODE_ENV = 'production';
    delete process.env.FRONTEND_URL;
    delete process.env.ALLOWED_ORIGINS;

    assert.deepEqual(getAllowedOrigins(), []);

    const res = await fetch(`${BASE_URL}/health`, {
      headers: { Origin: 'http://localhost:5173' },
    });

    assert.equal(res.status, 403);
    assert.equal(res.headers.get('access-control-allow-origin'), null);
  });

  it('should never allow wildcard "*" in allowlist with credentials enabled', async () => {
    process.env.NODE_ENV = 'production';
    process.env.ALLOWED_ORIGINS = '*, https://nyaya.example.in';

    const origins = getAllowedOrigins();
    assert.equal(origins.includes('*'), false);

    const res = await fetch(`${BASE_URL}/health`, {
      headers: { Origin: 'https://unlisted.example' },
    });
    assert.equal(res.status, 403);
  });

  it('should allow requests without an Origin header (server-to-server / CLI)', async () => {
    process.env.NODE_ENV = 'production';
    delete process.env.FRONTEND_URL;
    delete process.env.ALLOWED_ORIGINS;

    const res = await fetch(`${BASE_URL}/health`);
    assert.equal(res.status, 200);
  });

  it('should allow localhost dev origin in non-production while still rejecting unknown origins', async () => {
    process.env.NODE_ENV = 'development';
    delete process.env.ALLOWED_ORIGINS;

    const okRes = await fetch(`${BASE_URL}/health`, {
      headers: { Origin: 'http://localhost:5173' },
    });
    assert.equal(okRes.status, 200);
    assert.equal(okRes.headers.get('access-control-allow-origin'), 'http://localhost:5173');

    const badRes = await fetch(`${BASE_URL}/health`, {
      headers: { Origin: 'http://evil-dev.example' },
    });
    assert.equal(badRes.status, 403);
  });
});
