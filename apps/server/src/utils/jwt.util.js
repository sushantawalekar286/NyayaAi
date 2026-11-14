import jwt from 'jsonwebtoken';
import crypto from 'crypto';

const JWT_SECRET = process.env.JWT_SECRET || 'dev-fallback-secret-key-32-chars-nyaya';
const JWT_EXPIRES_IN = process.env.JWT_EXPIRES_IN || '15m';

/**
 * Generate a short-lived signed JWT access token (15 minutes).
 * Contains only safe claims: userId, role, email.
 */
export const generateAccessToken = (user) => {
  const payload = {
    userId: user._id ? user._id.toString() : user.id,
    email: user.email,
    role: user.role,
  };

  return jwt.sign(payload, JWT_SECRET, {
    expiresIn: JWT_EXPIRES_IN,
    algorithm: 'HS256',
  });
};

/**
 * Verify JWT access token.
 */
export const verifyAccessToken = (token) => {
  try {
    return jwt.verify(token, JWT_SECRET, { algorithms: ['HS256'] });
  } catch (error) {
    return null;
  }
};

/**
 * Generate a cryptographically random, unguessable refresh token string.
 */
export const generateRefreshToken = () => {
  return crypto.randomBytes(40).toString('hex');
};

/**
 * Compute SHA-256 hash of a token for secure database storage.
 * Plaintext refresh tokens or reset tokens are NEVER stored in MongoDB.
 */
export const hashToken = (rawToken) => {
  if (!rawToken || typeof rawToken !== 'string') return '';
  return crypto.createHash('sha256').update(rawToken).digest('hex');
};

/**
 * Generate a cryptographically secure password reset token (32 bytes hex).
 */
export const generateResetToken = () => {
  return crypto.randomBytes(32).toString('hex');
};
