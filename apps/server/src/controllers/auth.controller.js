import User from '../models/User.js';
import Session from '../models/Session.js';
import {
  generateAccessToken,
  generateRefreshToken,
  hashToken,
  generateResetToken,
} from '../utils/jwt.util.js';
import { setRefreshTokenCookie, clearRefreshTokenCookie, REFRESH_COOKIE_NAME } from '../utils/cookie.util.js';
import { validatePasswordStrength, normalizeEmail } from '../utils/password.util.js';
import { recordAuditLog } from '../utils/audit.util.js';
import { sendPasswordResetEmail } from '../services/email.service.js';

const REFRESH_DAYS = parseInt(process.env.REFRESH_TOKEN_EXPIRES_DAYS, 10) || 30;

/**
 * POST /api/v1/auth/register
 */
export const register = async (req, res) => {
  try {
    const {
      fullName,
      email,
      password,
      confirmPassword,
      role = 'Citizen',
      termsAcceptance,
      acceptTerms,
      enrollmentNumber,
      barCouncil,
      courtAffiliations,
      institutionName,
      phoneNumber,
      preferredLanguage = 'en',
    } = req.body;

    // 1. Validate required fields
    if (!fullName || typeof fullName !== 'string' || !fullName.trim()) {
      return res.status(400).json({
        success: false,
        error: { code: 'VALIDATION_ERROR', message: 'Full name is required' },
      });
    }

    const normalizedEmail = normalizeEmail(email);
    if (!normalizedEmail || !/\S+@\S+\.\S+/.test(normalizedEmail)) {
      return res.status(400).json({
        success: false,
        error: { code: 'VALIDATION_ERROR', message: 'A valid email address is required' },
      });
    }

    // 2. Validate passwords
    const passwordCheck = validatePasswordStrength(password);
    if (!passwordCheck.isValid) {
      return res.status(400).json({
        success: false,
        error: { code: 'WEAK_PASSWORD', message: passwordCheck.message },
      });
    }

    if (password !== confirmPassword) {
      return res.status(400).json({
        success: false,
        error: { code: 'PASSWORD_MISMATCH', message: 'Password and confirmation password do not match' },
      });
    }

    // 3. Terms acceptance
    const accepted = Boolean(termsAcceptance ?? acceptTerms);
    if (!accepted) {
      return res.status(400).json({
        success: false,
        error: { code: 'TERMS_NOT_ACCEPTED', message: 'You must accept the terms of service and disclaimer' },
      });
    }

    // 4. Role authorization: Public registration CANNOT register as Admin
    const canonicalRoleMap = {
      citizen: 'Citizen',
      'law student': 'Law Student',
      student: 'Law Student',
      lawstudent: 'Law Student',
      lawyer: 'Lawyer',
      advocate: 'Lawyer',
      admin: 'Admin',
    };

    const targetRole = canonicalRoleMap[role?.toLowerCase()?.trim()] || role;

    if (targetRole === 'Admin') {
      await recordAuditLog({
        req,
        action: 'PRIVILEGE_ESCALATION_ATTEMPT',
        resourceType: 'auth',
        metadata: { attemptedEmail: normalizedEmail, attemptedRole: 'Admin' },
      });

      return res.status(403).json({
        success: false,
        error: {
          code: 'ADMIN_REGISTRATION_FORBIDDEN',
          message: 'Administrator accounts cannot be created via public registration. Contact a system administrator.',
        },
      });
    }

    if (!['Citizen', 'Law Student', 'Lawyer'].includes(targetRole)) {
      return res.status(400).json({
        success: false,
        error: {
          code: 'INVALID_ROLE',
          message: `Role '${role}' is not valid for public registration. Allowed: Citizen, Law Student, Lawyer`,
        },
      });
    }

    // 5. Check duplicate email
    const existingUser = await User.findOne({ email: normalizedEmail });
    if (existingUser) {
      return res.status(409).json({
        success: false,
        error: {
          code: 'EMAIL_ALREADY_EXISTS',
          message: 'An account with this email address already exists. Please sign in or reset your password.',
        },
      });
    }

    // 6. Hash password
    const passwordHash = await User.hashPassword(password);

    // 7. Create user document
    const user = await User.create({
      fullName: fullName.trim(),
      email: normalizedEmail,
      passwordHash,
      role: targetRole,
      enrollmentNumber: enrollmentNumber ? enrollmentNumber.trim() : undefined,
      barCouncil: barCouncil ? barCouncil.trim() : undefined,
      courtAffiliations: Array.isArray(courtAffiliations) ? courtAffiliations : [],
      institutionName: institutionName ? institutionName.trim() : undefined,
      phoneNumber: phoneNumber ? phoneNumber.trim() : undefined,
      preferredLanguage: ['en', 'hi', 'mr'].includes(preferredLanguage) ? preferredLanguage : 'en',
      isActive: true,
      isVerified: false,
    });

    // 8. Generate session tokens
    const accessToken = generateAccessToken(user);
    const rawRefreshToken = generateRefreshToken();
    const refreshTokenHash = hashToken(rawRefreshToken);
    const expiresAt = new Date(Date.now() + REFRESH_DAYS * 24 * 60 * 60 * 1000);

    await Session.create({
      userId: user._id,
      refreshTokenHash,
      userAgent: req.headers['user-agent'] || null,
      ipAddress: req.ip || '127.0.0.1',
      expiresAt,
    });

    // 9. Set HTTP-only cookie
    setRefreshTokenCookie(res, rawRefreshToken);

    // 10. Audit log
    await recordAuditLog({
      req,
      userId: user._id,
      action: 'AUTH_REGISTER',
      resourceType: 'user',
      resourceId: user._id.toString(),
      metadata: { role: user.role, email: user.email },
    });

    return res.status(201).json({
      success: true,
      data: {
        user: user.toSafeObject(),
        accessToken,
      },
      message: 'Account created successfully',
    });
  } catch (error) {
    console.error('[Register Error]', error);
    return res.status(500).json({
      success: false,
      error: { code: 'SERVER_ERROR', message: 'Failed to complete registration: ' + error.message },
    });
  }
};

/**
 * POST /api/v1/auth/login
 */
export const login = async (req, res) => {
  try {
    const { email, password } = req.body;

    if (!email || !password) {
      return res.status(400).json({
        success: false,
        error: { code: 'VALIDATION_ERROR', message: 'Email and password are both required' },
      });
    }

    const normalizedEmail = normalizeEmail(email);
    const user = await User.findOne({ email: normalizedEmail });

    if (!user) {
      await recordAuditLog({
        req,
        action: 'AUTH_LOGIN_FAILED',
        resourceType: 'auth',
        metadata: { attemptedEmail: normalizedEmail, reason: 'user_not_found' },
      });

      return res.status(401).json({
        success: false,
        error: { code: 'INVALID_CREDENTIALS', message: 'Invalid email or password' },
      });
    }

    // Verify password
    const isMatch = await user.comparePassword(password);
    if (!isMatch) {
      await recordAuditLog({
        req,
        userId: user._id,
        action: 'AUTH_LOGIN_FAILED',
        resourceType: 'auth',
        metadata: { reason: 'incorrect_password' },
      });

      return res.status(401).json({
        success: false,
        error: { code: 'INVALID_CREDENTIALS', message: 'Invalid email or password' },
      });
    }

    // Check account status
    if (!user.isActive) {
      await recordAuditLog({
        req,
        userId: user._id,
        action: 'AUTH_LOGIN_BLOCKED',
        resourceType: 'user',
        resourceId: user._id.toString(),
        metadata: { reason: 'account_disabled' },
      });

      return res.status(403).json({
        success: false,
        error: {
          code: 'ACCOUNT_DISABLED',
          message: 'Your account has been deactivated. Please contact an administrator.',
        },
      });
    }

    // Issue tokens
    const accessToken = generateAccessToken(user);
    const rawRefreshToken = generateRefreshToken();
    const refreshTokenHash = hashToken(rawRefreshToken);
    const expiresAt = new Date(Date.now() + REFRESH_DAYS * 24 * 60 * 60 * 1000);

    await Session.create({
      userId: user._id,
      refreshTokenHash,
      userAgent: req.headers['user-agent'] || null,
      ipAddress: req.ip || '127.0.0.1',
      expiresAt,
    });

    // Set secure HTTP-only cookie
    setRefreshTokenCookie(res, rawRefreshToken);

    // Record login audit log
    await recordAuditLog({
      req,
      userId: user._id,
      action: 'AUTH_LOGIN_SUCCESS',
      resourceType: 'user',
      resourceId: user._id.toString(),
      metadata: { role: user.role },
    });

    return res.status(200).json({
      success: true,
      data: {
        user: user.toSafeObject(),
        accessToken,
      },
      message: 'Authentication successful',
    });
  } catch (error) {
    console.error('[Login Error]', error);
    return res.status(500).json({
      success: false,
      error: { code: 'SERVER_ERROR', message: 'Failed to process login: ' + error.message },
    });
  }
};

/**
 * POST /api/v1/auth/refresh
 * Refresh Token Rotation & Session Renewal
 */
export const refresh = async (req, res) => {
  try {
    // Read token from HTTP-only cookie or fallback body
    const rawRefreshToken = req.cookies?.[REFRESH_COOKIE_NAME] || req.body?.refreshToken;

    if (!rawRefreshToken) {
      return res.status(401).json({
        success: false,
        error: { code: 'NO_REFRESH_TOKEN', message: 'Refresh token cookie is missing' },
      });
    }

    const tokenHash = hashToken(rawRefreshToken);
    const session = await Session.findOne({ refreshTokenHash: tokenHash });

    if (!session) {
      return res.status(401).json({
        success: false,
        error: { code: 'INVALID_SESSION', message: 'Session not found or token has expired' },
      });
    }

    // Token reuse detection: if already revoked, potential token hijacking
    if (session.revokedAt) {
      // Revoke all sessions for this compromised user
      await Session.updateMany({ userId: session.userId }, { revokedAt: new Date() });

      await recordAuditLog({
        req,
        userId: session.userId,
        action: 'SECURITY_TOKEN_REUSE_DETECTED',
        resourceType: 'session',
        resourceId: session._id.toString(),
        metadata: { warning: 'Revoked refresh token was presented; invalidating all sessions' },
      });

      clearRefreshTokenCookie(res);

      return res.status(401).json({
        success: false,
        error: {
          code: 'TOKEN_REUSE_DETECTED',
          message: 'Security warning: Revoked token was reused. All active sessions have been terminated.',
        },
      });
    }

    // Check expiry
    if (new Date() > session.expiresAt) {
      await Session.deleteOne({ _id: session._id });
      clearRefreshTokenCookie(res);

      return res.status(401).json({
        success: false,
        error: { code: 'SESSION_EXPIRED', message: 'Refresh session has expired. Please log in again.' },
      });
    }

    // Check user exists and active
    const user = await User.findById(session.userId);
    if (!user || !user.isActive) {
      await Session.deleteOne({ _id: session._id });
      clearRefreshTokenCookie(res);

      return res.status(403).json({
        success: false,
        error: { code: 'ACCOUNT_DISABLED', message: 'User account is inactive or no longer exists' },
      });
    }

    // Refresh Token Rotation: Generate new token & replace hash
    const newRawRefreshToken = generateRefreshToken();
    const newRefreshTokenHash = hashToken(newRawRefreshToken);
    const newExpiresAt = new Date(Date.now() + REFRESH_DAYS * 24 * 60 * 60 * 1000);

    session.refreshTokenHash = newRefreshTokenHash;
    session.expiresAt = newExpiresAt;
    session.userAgent = req.headers['user-agent'] || session.userAgent;
    session.ipAddress = req.ip || session.ipAddress;
    await session.save();

    // Set rotated cookie
    setRefreshTokenCookie(res, newRawRefreshToken);

    // Generate fresh access token
    const accessToken = generateAccessToken(user);

    await recordAuditLog({
      req,
      userId: user._id,
      action: 'AUTH_REFRESH_SUCCESS',
      resourceType: 'session',
      resourceId: session._id.toString(),
    });

    return res.status(200).json({
      success: true,
      data: {
        user: user.toSafeObject(),
        accessToken,
      },
      message: 'Token refreshed successfully',
    });
  } catch (error) {
    console.error('[Refresh Error]', error);
    return res.status(500).json({
      success: false,
      error: { code: 'SERVER_ERROR', message: 'Failed to refresh token: ' + error.message },
    });
  }
};

/**
 * POST /api/v1/auth/logout
 */
export const logout = async (req, res) => {
  try {
    const rawRefreshToken = req.cookies?.[REFRESH_COOKIE_NAME] || req.body?.refreshToken;

    if (rawRefreshToken) {
      const tokenHash = hashToken(rawRefreshToken);
      await Session.deleteOne({ refreshTokenHash: tokenHash });
    }

    clearRefreshTokenCookie(res);

    await recordAuditLog({
      req,
      userId: req.user?._id || null,
      action: 'AUTH_LOGOUT',
      resourceType: 'session',
    });

    return res.status(200).json({
      success: true,
      message: 'Logged out successfully',
    });
  } catch (error) {
    console.error('[Logout Error]', error);
    return res.status(500).json({
      success: false,
      error: { code: 'SERVER_ERROR', message: 'Failed to complete logout: ' + error.message },
    });
  }
};

/**
 * POST /api/v1/auth/logout-all
 */
export const logoutAll = async (req, res) => {
  try {
    const userId = req.user._id;

    // Remove or revoke all sessions for this user
    await Session.deleteMany({ userId });
    clearRefreshTokenCookie(res);

    await recordAuditLog({
      req,
      userId,
      action: 'AUTH_LOGOUT_ALL_SESSIONS',
      resourceType: 'user',
      resourceId: userId.toString(),
    });

    return res.status(200).json({
      success: true,
      message: 'Logged out from all active sessions successfully',
    });
  } catch (error) {
    console.error('[Logout All Error]', error);
    return res.status(500).json({
      success: false,
      error: { code: 'SERVER_ERROR', message: 'Failed to revoke sessions: ' + error.message },
    });
  }
};

/**
 * GET /api/v1/auth/me
 */
export const getMe = async (req, res) => {
  return res.status(200).json({
    success: true,
    data: {
      user: req.user.toSafeObject(),
    },
    message: 'Current authenticated user profile',
  });
};

/**
 * POST /api/v1/auth/forgot-password
 */
export const forgotPassword = async (req, res) => {
  try {
    const { email } = req.body;

    if (!email) {
      return res.status(400).json({
        success: false,
        error: { code: 'VALIDATION_ERROR', message: 'Email address is required' },
      });
    }

    const normalizedEmail = normalizeEmail(email);
    const user = await User.findOne({ email: normalizedEmail });

    // Consistent response whether user exists or not (prevents user enumeration)
    const successResponse = {
      success: true,
      message: 'If an account exists for this email, password recovery instructions have been dispatched.',
    };

    if (!user || !user.isActive) {
      await recordAuditLog({
        req,
        action: 'AUTH_FORGOT_PASSWORD_REQUEST_UNKNOWN',
        resourceType: 'auth',
        metadata: { email: normalizedEmail },
      });
      return res.status(200).json(successResponse);
    }

    // Generate single-use reset token and store hash
    const resetToken = generateResetToken();
    const resetTokenHash = hashToken(resetToken);
    const resetExpires = new Date(Date.now() + 60 * 60 * 1000); // 1 hour

    user.resetPasswordTokenHash = resetTokenHash;
    user.resetPasswordExpires = resetExpires;
    await user.save();

    // Call email abstraction
    const emailResult = await sendPasswordResetEmail({
      email: user.email,
      fullName: user.fullName,
      resetToken,
    });

    await recordAuditLog({
      req,
      userId: user._id,
      action: 'AUTH_FORGOT_PASSWORD_DISPATCHED',
      resourceType: 'user',
      resourceId: user._id.toString(),
      metadata: { provider: emailResult.provider },
    });

    // In development mode only, provide debug info in response if SMTP is not configured
    if (process.env.NODE_ENV === 'development' && emailResult.resetUrl) {
      return res.status(200).json({
        ...successResponse,
        _devOnly: {
          note: 'SMTP not configured. Token generated for local development testing.',
          token: resetToken,
          resetUrl: emailResult.resetUrl,
        },
      });
    }

    return res.status(200).json(successResponse);
  } catch (error) {
    console.error('[Forgot Password Error]', error);
    return res.status(500).json({
      success: false,
      error: { code: 'SERVER_ERROR', message: 'Failed to process password recovery request' },
    });
  }
};

/**
 * POST /api/v1/auth/reset-password
 */
export const resetPassword = async (req, res) => {
  try {
    const { token, password, confirmPassword } = req.body;

    if (!token) {
      return res.status(400).json({
        success: false,
        error: { code: 'VALIDATION_ERROR', message: 'Reset token is required' },
      });
    }

    const passwordCheck = validatePasswordStrength(password);
    if (!passwordCheck.isValid) {
      return res.status(400).json({
        success: false,
        error: { code: 'WEAK_PASSWORD', message: passwordCheck.message },
      });
    }

    if (password !== confirmPassword) {
      return res.status(400).json({
        success: false,
        error: { code: 'PASSWORD_MISMATCH', message: 'Password and confirmation password do not match' },
      });
    }

    const tokenHash = hashToken(token);
    const user = await User.findOne({
      resetPasswordTokenHash: tokenHash,
      resetPasswordExpires: { $gt: new Date() },
    });

    if (!user) {
      return res.status(400).json({
        success: false,
        error: {
          code: 'INVALID_OR_EXPIRED_TOKEN',
          message: 'Password reset link is invalid or has expired. Please request a new link.',
        },
      });
    }

    // Hash new password and clear reset fields
    user.passwordHash = await User.hashPassword(password);
    user.resetPasswordTokenHash = null;
    user.resetPasswordExpires = null;
    await user.save();

    // Invalidate all active sessions for security
    await Session.deleteMany({ userId: user._id });
    clearRefreshTokenCookie(res);

    await recordAuditLog({
      req,
      userId: user._id,
      action: 'AUTH_PASSWORD_RESET_SUCCESS',
      resourceType: 'user',
      resourceId: user._id.toString(),
    });

    return res.status(200).json({
      success: true,
      message: 'Password has been updated successfully. Please log in with your new credentials.',
    });
  } catch (error) {
    console.error('[Reset Password Error]', error);
    return res.status(500).json({
      success: false,
      error: { code: 'SERVER_ERROR', message: 'Failed to reset password: ' + error.message },
    });
  }
};
