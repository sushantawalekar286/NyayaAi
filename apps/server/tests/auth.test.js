import { describe, it, before, after } from 'node:test';
import assert from 'node:assert/strict';
import mongoose from 'mongoose';
import http from 'node:http';
import app from '../src/app.js';
import User from '../src/models/User.js';
import Session from '../src/models/Session.js';
import AuditLog from '../src/models/AuditLog.js';
import { hashToken } from '../src/utils/jwt.util.js';

const TEST_PORT = 5055;
const BASE_URL = `http://localhost:${TEST_PORT}/api/v1`;
const TEST_DB_URI = 'mongodb://localhost:27017/nyaya_ai_test';

let server;

// Helper function to extract cookie value
function parseCookie(response, name) {
  const setCookie = response.headers.get('set-cookie');
  if (!setCookie) return null;
  const match = setCookie.match(new RegExp(`${name}=([^;]+)`));
  return match ? match[1] : null;
}

describe('NyayaAI Phase 3: Authentication, Authorization & User Management Test Suite', () => {
  before(async () => {
    process.env.NODE_ENV = 'test';
    process.env.JWT_SECRET = 'test-suite-super-secret-jwt-key-min-32-chars-long';
    process.env.COOKIE_SECRET = 'test-suite-cookie-secret-min-32-chars-long';

    if (mongoose.connection.readyState === 0) {
      await mongoose.connect(TEST_DB_URI, { serverSelectionTimeoutMS: 5000 });
    }

    // Clean up test collections
    await User.deleteMany({});
    await Session.deleteMany({});
    await AuditLog.deleteMany({});

    // Start HTTP test server
    await new Promise((resolve) => {
      server = http.createServer(app).listen(TEST_PORT, resolve);
    });
  });

  after(async () => {
    if (server) {
      await new Promise((resolve) => server.close(resolve));
    }
    // Clean up test collections
    await User.deleteMany({});
    await Session.deleteMany({});
    await AuditLog.deleteMany({});
    await mongoose.connection.close();
  });

  // ==========================================
  // 1. REGISTRATION TESTS
  // ==========================================
  describe('1. User Registration (POST /api/v1/auth/register)', () => {
    it('should successfully register a valid Citizen', async () => {
      const res = await fetch(`${BASE_URL}/auth/register`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          fullName: 'Kavita Sharma',
          email: 'kavita.sharma@example.com',
          password: 'Password@123',
          confirmPassword: 'Password@123',
          role: 'Citizen',
          acceptTerms: true,
        }),
      });

      const body = await res.json();
      assert.equal(res.status, 201);
      assert.equal(body.success, true);
      assert.equal(body.data.user.role, 'Citizen');
      assert.equal(body.data.user.email, 'kavita.sharma@example.com');
      assert.ok(body.data.accessToken);
      assert.equal(body.data.user.passwordHash, undefined); // Never return password hash

      // Verify cookie was set
      const cookie = parseCookie(res, 'refreshToken');
      assert.ok(cookie, 'Refresh token cookie should be set');
    });

    it('should successfully register a Lawyer with legal credentials', async () => {
      const res = await fetch(`${BASE_URL}/auth/register`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          fullName: 'Adv. Rajeshwar Sharma',
          email: 'r.sharma@delhibar.org.in',
          password: 'Password@123',
          confirmPassword: 'Password@123',
          role: 'Lawyer',
          enrollmentNumber: 'D/1482/2016',
          barCouncil: 'Bar Council of Delhi',
          courtAffiliations: ['High Court of Delhi'],
          acceptTerms: true,
        }),
      });

      const body = await res.json();
      assert.equal(res.status, 201);
      assert.equal(body.data.user.role, 'Lawyer');
      assert.equal(body.data.user.enrollmentNumber, 'D/1482/2016');
    });

    it('should reject registration with duplicate email (409 Conflict)', async () => {
      const res = await fetch(`${BASE_URL}/auth/register`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          fullName: 'Duplicate User',
          email: 'Kavita.Sharma@example.com', // Test case-insensitivity
          password: 'Password@123',
          confirmPassword: 'Password@123',
          role: 'Citizen',
          acceptTerms: true,
        }),
      });

      const body = await res.json();
      assert.equal(res.status, 409);
      assert.equal(body.success, false);
      assert.equal(body.error.code, 'EMAIL_ALREADY_EXISTS');
    });

    it('should reject invalid email format (400)', async () => {
      const res = await fetch(`${BASE_URL}/auth/register`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          fullName: 'Invalid Email',
          email: 'not-an-email',
          password: 'Password@123',
          confirmPassword: 'Password@123',
          role: 'Citizen',
          acceptTerms: true,
        }),
      });

      const body = await res.json();
      assert.equal(res.status, 400);
      assert.equal(body.success, false);
    });

    it('should reject weak password missing digits or uppercase (400)', async () => {
      const res = await fetch(`${BASE_URL}/auth/register`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          fullName: 'Weak Password',
          email: 'weak@example.com',
          password: 'simplelowercase',
          confirmPassword: 'simplelowercase',
          role: 'Citizen',
          acceptTerms: true,
        }),
      });

      const body = await res.json();
      assert.equal(res.status, 400);
      assert.equal(body.error.code, 'WEAK_PASSWORD');
    });

    it('should reject password confirmation mismatch (400)', async () => {
      const res = await fetch(`${BASE_URL}/auth/register`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          fullName: 'Mismatch User',
          email: 'mismatch@example.com',
          password: 'Password@123',
          confirmPassword: 'DifferentPassword@123',
          role: 'Citizen',
          acceptTerms: true,
        }),
      });

      const body = await res.json();
      assert.equal(res.status, 400);
      assert.equal(body.error.code, 'PASSWORD_MISMATCH');
    });

    it('should strictly reject public Admin registration attempts (403 Forbidden)', async () => {
      const res = await fetch(`${BASE_URL}/auth/register`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          fullName: 'Fake Admin',
          email: 'hacker@example.com',
          password: 'Password@123',
          confirmPassword: 'Password@123',
          role: 'Admin',
          acceptTerms: true,
        }),
      });

      const body = await res.json();
      assert.equal(res.status, 403);
      assert.equal(body.success, false);
      assert.equal(body.error.code, 'ADMIN_REGISTRATION_FORBIDDEN');
    });

    it('should reject invalid non-existent roles (400)', async () => {
      const res = await fetch(`${BASE_URL}/auth/register`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          fullName: 'Super User',
          email: 'superuser@example.com',
          password: 'Password@123',
          confirmPassword: 'Password@123',
          role: 'SupremeCourtChiefJustice',
          acceptTerms: true,
        }),
      });

      const body = await res.json();
      assert.equal(res.status, 400);
      assert.equal(body.error.code, 'INVALID_ROLE');
    });
  });

  // ==========================================
  // 2. LOGIN TESTS
  // ==========================================
  describe('2. User Login (POST /api/v1/auth/login)', () => {
    it('should authenticate with correct credentials and return access token + cookie', async () => {
      const res = await fetch(`${BASE_URL}/auth/login`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          email: 'kavita.sharma@example.com',
          password: 'Password@123',
        }),
      });

      const body = await res.json();
      assert.equal(res.status, 200);
      assert.equal(body.success, true);
      assert.ok(body.data.accessToken);
      assert.equal(body.data.user.email, 'kavita.sharma@example.com');
      assert.equal(body.data.refreshToken, undefined); // Not exposed in JSON

      const cookie = parseCookie(res, 'refreshToken');
      assert.ok(cookie, 'Refresh token must be delivered via HTTP-only cookie');
    });

    it('should reject wrong password with 401 Unauthorized', async () => {
      const res = await fetch(`${BASE_URL}/auth/login`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          email: 'kavita.sharma@example.com',
          password: 'WrongPassword@123',
        }),
      });

      const body = await res.json();
      assert.equal(res.status, 401);
      assert.equal(body.error.code, 'INVALID_CREDENTIALS');
    });

    it('should reject unknown email with 401 Unauthorized', async () => {
      const res = await fetch(`${BASE_URL}/auth/login`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          email: 'nonexistent@example.com',
          password: 'Password@123',
        }),
      });

      const body = await res.json();
      assert.equal(res.status, 401);
      assert.equal(body.error.code, 'INVALID_CREDENTIALS');
    });

    it('should reject login for disabled/deactivated accounts (403)', async () => {
      // Deactivate user directly
      await User.updateOne({ email: 'kavita.sharma@example.com' }, { isActive: false });

      const res = await fetch(`${BASE_URL}/auth/login`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          email: 'kavita.sharma@example.com',
          password: 'Password@123',
        }),
      });

      const body = await res.json();
      assert.equal(res.status, 403);
      assert.equal(body.error.code, 'ACCOUNT_DISABLED');

      // Re-activate for further tests
      await User.updateOne({ email: 'kavita.sharma@example.com' }, { isActive: true });
    });
  });

  // ==========================================
  // 3. SESSIONS & REFRESH TOKEN TESTS
  // ==========================================
  describe('3. Sessions & Refresh Token Lifecycle (POST /api/v1/auth/refresh & logout)', () => {
    let refreshCookie = null;
    let initialAccessToken = null;

    before(async () => {
      // Perform clean login to acquire cookie
      const res = await fetch(`${BASE_URL}/auth/login`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          email: 'kavita.sharma@example.com',
          password: 'Password@123',
        }),
      });
      const body = await res.json();
      initialAccessToken = body.data.accessToken;
      refreshCookie = parseCookie(res, 'refreshToken');
    });

    it('should exchange valid refresh token cookie for new access token & rotate refresh token', async () => {
      const res = await fetch(`${BASE_URL}/auth/refresh`, {
        method: 'POST',
        headers: {
          Cookie: `refreshToken=${refreshCookie}`,
        },
      });

      const body = await res.json();
      assert.equal(res.status, 200);
      assert.equal(body.success, true);
      assert.ok(body.data.accessToken);

      const newCookie = parseCookie(res, 'refreshToken');
      assert.ok(newCookie, 'Rotated refresh token cookie must be present');
      assert.notEqual(newCookie, refreshCookie, 'Refresh token must be rotated to a new secret');

      // Update test cookie to the rotated one
      refreshCookie = newCookie;
    });

    it('should reject refresh when session has expired (401)', async () => {
      // Manually expire the current session
      const tokenHash = hashToken(refreshCookie);
      await Session.updateOne({ refreshTokenHash: tokenHash }, { expiresAt: new Date(Date.now() - 1000) });

      const res = await fetch(`${BASE_URL}/auth/refresh`, {
        method: 'POST',
        headers: {
          Cookie: `refreshToken=${refreshCookie}`,
        },
      });

      const body = await res.json();
      assert.equal(res.status, 401);
      assert.equal(body.error.code, 'SESSION_EXPIRED');
    });

    it('should detect token reuse on revoked session and invalidate all user sessions (401)', async () => {
      // Create a new login session
      const loginRes = await fetch(`${BASE_URL}/auth/login`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          email: 'kavita.sharma@example.com',
          password: 'Password@123',
        }),
      });
      const validCookie = parseCookie(loginRes, 'refreshToken');

      // Mark session as revoked
      const hash = hashToken(validCookie);
      await Session.updateOne({ refreshTokenHash: hash }, { revokedAt: new Date() });

      // Attempt reuse
      const reuseRes = await fetch(`${BASE_URL}/auth/refresh`, {
        method: 'POST',
        headers: {
          Cookie: `refreshToken=${validCookie}`,
        },
      });

      const reuseBody = await reuseRes.json();
      assert.equal(reuseRes.status, 401);
      assert.equal(reuseBody.error.code, 'TOKEN_REUSE_DETECTED');
    });

    it('should successfully log out and clear cookie (POST /api/v1/auth/logout)', async () => {
      const loginRes = await fetch(`${BASE_URL}/auth/login`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          email: 'kavita.sharma@example.com',
          password: 'Password@123',
        }),
      });
      const logoutCookie = parseCookie(loginRes, 'refreshToken');

      const logoutRes = await fetch(`${BASE_URL}/auth/logout`, {
        method: 'POST',
        headers: {
          Cookie: `refreshToken=${logoutCookie}`,
        },
      });

      const logoutBody = await logoutRes.json();
      assert.equal(logoutRes.status, 200);
      assert.equal(logoutBody.success, true);

      // Verify session was deleted from DB
      const hash = hashToken(logoutCookie);
      const session = await Session.findOne({ refreshTokenHash: hash });
      assert.equal(session, null);
    });

    it('should successfully log out from all sessions (POST /api/v1/auth/logout-all)', async () => {
      const loginRes = await fetch(`${BASE_URL}/auth/login`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          email: 'kavita.sharma@example.com',
          password: 'Password@123',
        }),
      });
      const { data } = await loginRes.json();

      const logoutAllRes = await fetch(`${BASE_URL}/auth/logout-all`, {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${data.accessToken}`,
        },
      });

      const logoutAllBody = await logoutAllRes.json();
      assert.equal(logoutAllRes.status, 200);
      assert.equal(logoutAllBody.success, true);

      // Verify all sessions were purged for this user
      const user = await User.findOne({ email: 'kavita.sharma@example.com' });
      const remainingSessions = await Session.countDocuments({ userId: user._id });
      assert.equal(remainingSessions, 0);
    });
  });

  // ==========================================
  // 4. AUTHORIZATION & RBAC TESTS
  // ==========================================
  describe('4. Role-Based Access Control & Privilege Escalation', () => {
    let citizenToken = null;
    let lawyerToken = null;
    let adminToken = null;
    let adminUser = null;

    before(async () => {
      // 1. Citizen token
      const cRes = await fetch(`${BASE_URL}/auth/login`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email: 'kavita.sharma@example.com', password: 'Password@123' }),
      });
      citizenToken = (await cRes.json()).data.accessToken;

      // 2. Lawyer token
      const lRes = await fetch(`${BASE_URL}/auth/login`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email: 'r.sharma@delhibar.org.in', password: 'Password@123' }),
      });
      lawyerToken = (await lRes.json()).data.accessToken;

      // 3. Admin user provisioned safely through controlled internal process
      const passHash = await User.hashPassword('AdminMaster@2024');
      adminUser = await User.create({
        fullName: 'System Administrator',
        email: 'admin@nyaya-ai.gov.in',
        passwordHash: passHash,
        role: 'Admin',
        isActive: true,
      });

      const aRes = await fetch(`${BASE_URL}/auth/login`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email: 'admin@nyaya-ai.gov.in', password: 'AdminMaster@2024' }),
      });
      adminToken = (await aRes.json()).data.accessToken;
    });

    it('should reject unauthenticated requests to protected routes (401)', async () => {
      const res = await fetch(`${BASE_URL}/auth/me`);
      assert.equal(res.status, 401);
      const body = await res.json();
      assert.equal(body.error.code, 'UNAUTHORIZED');
    });

    it('should reject invalid or forged JWT token (401)', async () => {
      const res = await fetch(`${BASE_URL}/auth/me`, {
        headers: { Authorization: 'Bearer forged.token.signature' },
      });
      assert.equal(res.status, 401);
      const body = await res.json();
      assert.equal(body.error.code, 'TOKEN_EXPIRED_OR_INVALID');
    });

    it('should return 200 on /api/v1/auth/me for authenticated user', async () => {
      const res = await fetch(`${BASE_URL}/auth/me`, {
        headers: { Authorization: `Bearer ${citizenToken}` },
      });
      assert.equal(res.status, 200);
      const body = await res.json();
      assert.equal(body.data.user.email, 'kavita.sharma@example.com');
      assert.equal(body.data.user.role, 'Citizen');
    });

    it('should reject Citizen accessing Admin user list (403 Forbidden)', async () => {
      const res = await fetch(`${BASE_URL}/admin/users`, {
        headers: { Authorization: `Bearer ${citizenToken}` },
      });
      assert.equal(res.status, 403);
      const body = await res.json();
      assert.equal(body.error.code, 'FORBIDDEN');
    });

    it('should reject Lawyer accessing Admin user list (403 Forbidden)', async () => {
      const res = await fetch(`${BASE_URL}/admin/users`, {
        headers: { Authorization: `Bearer ${lawyerToken}` },
      });
      assert.equal(res.status, 403);
      const body = await res.json();
      assert.equal(body.error.code, 'FORBIDDEN');
    });

    it('should permit Admin accessing Admin user list (200 OK)', async () => {
      const res = await fetch(`${BASE_URL}/admin/users`, {
        headers: { Authorization: `Bearer ${adminToken}` },
      });
      assert.equal(res.status, 200);
      const body = await res.json();
      assert.equal(body.success, true);
      assert.ok(Array.isArray(body.data.users));
    });
  });

  // ==========================================
  // 5. USER PROFILE TESTS
  // ==========================================
  describe('5. User Profile Management (GET & PATCH /api/v1/users/me)', () => {
    let citizenToken = null;

    before(async () => {
      const res = await fetch(`${BASE_URL}/auth/login`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email: 'kavita.sharma@example.com', password: 'Password@123' }),
      });
      citizenToken = (await res.json()).data.accessToken;
    });

    it('should fetch own profile details (GET /api/v1/users/me)', async () => {
      const res = await fetch(`${BASE_URL}/users/me`, {
        headers: { Authorization: `Bearer ${citizenToken}` },
      });
      assert.equal(res.status, 200);
      const body = await res.json();
      assert.equal(body.data.user.fullName, 'Kavita Sharma');
    });

    it('should update permitted profile fields (PATCH /api/v1/users/me)', async () => {
      const res = await fetch(`${BASE_URL}/users/me`, {
        method: 'PATCH',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${citizenToken}`,
        },
        body: JSON.stringify({
          fullName: 'Kavita S. Sharma',
          phoneNumber: '+919876543210',
          preferredLanguage: 'hi',
        }),
      });

      assert.equal(res.status, 200);
      const body = await res.json();
      assert.equal(body.data.user.fullName, 'Kavita S. Sharma');
      assert.equal(body.data.user.phoneNumber, '+919876543210');
      assert.equal(body.data.user.preferredLanguage, 'hi');
    });

    it('should strictly reject user modifying their own role (403 Forbidden)', async () => {
      const res = await fetch(`${BASE_URL}/users/me`, {
        method: 'PATCH',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${citizenToken}`,
        },
        body: JSON.stringify({
          role: 'Admin', // Privilege escalation attempt
        }),
      });

      assert.equal(res.status, 403);
      const body = await res.json();
      assert.equal(body.error.code, 'ROLE_MODIFICATION_FORBIDDEN');
    });
  });

  // ==========================================
  // 6. ADMIN USER MANAGEMENT & AUDIT LOGS
  // ==========================================
  describe('6. Admin User Management & Audit Logging', () => {
    let adminToken = null;
    let targetUserId = null;

    before(async () => {
      const aRes = await fetch(`${BASE_URL}/auth/login`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email: 'admin@nyaya-ai.gov.in', password: 'AdminMaster@2024' }),
      });
      adminToken = (await aRes.json()).data.accessToken;

      const targetUser = await User.findOne({ email: 'kavita.sharma@example.com' });
      targetUserId = targetUser._id.toString();
    });

    it('should allow Admin to deactivate a user account (PATCH /admin/users/:id/status)', async () => {
      const res = await fetch(`${BASE_URL}/admin/users/${targetUserId}/status`, {
        method: 'PATCH',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${adminToken}`,
        },
        body: JSON.stringify({ isActive: false }),
      });

      assert.equal(res.status, 200);
      const body = await res.json();
      assert.equal(body.data.user.isActive, false);

      // Verify user in DB
      const user = await User.findById(targetUserId);
      assert.equal(user.isActive, false);
    });

    it('should prevent Admin self-lockout (400 Bad Request)', async () => {
      const admin = await User.findOne({ email: 'admin@nyaya-ai.gov.in' });

      const res = await fetch(`${BASE_URL}/admin/users/${admin._id}/status`, {
        method: 'PATCH',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${adminToken}`,
        },
        body: JSON.stringify({ isActive: false }),
      });

      assert.equal(res.status, 400);
      const body = await res.json();
      assert.equal(body.error.code, 'SELF_LOCKOUT_FORBIDDEN');
    });

    it('should allow Admin to update a user role (PATCH /admin/users/:id/role)', async () => {
      const res = await fetch(`${BASE_URL}/admin/users/${targetUserId}/role`, {
        method: 'PATCH',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${adminToken}`,
        },
        body: JSON.stringify({ role: 'Law Student' }),
      });

      assert.equal(res.status, 200);
      const body = await res.json();
      assert.equal(body.data.user.role, 'Law Student');
    });

    it('should provide audit logs of administrative actions (GET /admin/audit-logs)', async () => {
      const res = await fetch(`${BASE_URL}/admin/audit-logs`, {
        headers: { Authorization: `Bearer ${adminToken}` },
      });

      assert.equal(res.status, 200);
      const body = await res.json();
      assert.ok(Array.isArray(body.data.logs));
      assert.ok(body.data.logs.length > 0, 'Audit logs must be populated');

      const actions = body.data.logs.map((l) => l.action);
      assert.ok(actions.includes('ADMIN_USER_STATUS_CHANGE'));
      assert.ok(actions.includes('ADMIN_USER_ROLE_CHANGE'));
    });
  });

  // ==========================================
  // 7. PASSWORD RESET WORKFLOW
  // ==========================================
  describe('7. Password Recovery & Reset Flow', () => {
    it('should initiate forgot password and return success without leaking existence', async () => {
      const res = await fetch(`${BASE_URL}/auth/forgot-password`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email: 'r.sharma@delhibar.org.in' }),
      });

      assert.equal(res.status, 200);
      const body = await res.json();
      assert.equal(body.success, true);
      assert.ok(body.message.includes('password recovery instructions'));
    });

    it('should reset password using valid token (POST /auth/reset-password)', async () => {
      // In dev mode, fetch returned token or retrieve from DB hash
      const user = await User.findOne({ email: 'r.sharma@delhibar.org.in' });
      assert.ok(user.resetPasswordTokenHash, 'Reset token hash must be stored');

      // Test reset with valid token
      // We can generate a token and assign its hash to test
      const testToken = 'abc12345678901234567890123456789';
      user.resetPasswordTokenHash = hashToken(testToken);
      user.resetPasswordExpires = new Date(Date.now() + 3600000);
      await user.save();

      const resetRes = await fetch(`${BASE_URL}/auth/reset-password`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          token: testToken,
          password: 'NewAdvocatePassword@2025',
          confirmPassword: 'NewAdvocatePassword@2025',
        }),
      });

      assert.equal(resetRes.status, 200);
      const resetBody = await resetRes.json();
      assert.equal(resetBody.success, true);

      // Verify login with new password
      const loginRes = await fetch(`${BASE_URL}/auth/login`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          email: 'r.sharma@delhibar.org.in',
          password: 'NewAdvocatePassword@2025',
        }),
      });

      assert.equal(loginRes.status, 200);
    });
  });
});
