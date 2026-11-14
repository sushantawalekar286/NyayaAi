import { verifyAccessToken } from '../utils/jwt.util.js';
import User from '../models/User.js';

/**
 * Mandatory Authentication Middleware
 * Reads Bearer JWT from Authorization header, validates signature and account status.
 */
export const authMiddleware = async (req, res, next) => {
  try {
    const authHeader = req.headers.authorization;

    if (!authHeader || !authHeader.startsWith('Bearer ')) {
      return res.status(401).json({
        success: false,
        error: {
          code: 'UNAUTHORIZED',
          message: 'Authentication token required. Please sign in.',
        },
      });
    }

    const token = authHeader.substring(7).trim();
    if (!token) {
      return res.status(401).json({
        success: false,
        error: {
          code: 'UNAUTHORIZED',
          message: 'Malformed authorization token format.',
        },
      });
    }

    const decoded = verifyAccessToken(token);
    if (!decoded || !decoded.userId) {
      return res.status(401).json({
        success: false,
        error: {
          code: 'TOKEN_EXPIRED_OR_INVALID',
          message: 'Authentication token is invalid or has expired. Please refresh your session.',
        },
      });
    }

    const user = await User.findById(decoded.userId);
    if (!user) {
      return res.status(401).json({
        success: false,
        error: {
          code: 'USER_NOT_FOUND',
          message: 'Authenticated user account no longer exists.',
        },
      });
    }

    if (!user.isActive) {
      return res.status(403).json({
        success: false,
        error: {
          code: 'ACCOUNT_DISABLED',
          message: 'This account has been deactivated or suspended by an administrator.',
        },
      });
    }

    // Attach authoritative database user document to request
    req.user = user;
    next();
  } catch (error) {
    return res.status(500).json({
      success: false,
      error: {
        code: 'AUTH_PROCESSING_ERROR',
        message: 'Internal error processing authentication token.',
      },
    });
  }
};

/**
 * Optional Authentication Middleware
 * If valid Bearer token provided, populates req.user; otherwise continues with req.user = null.
 */
export const optionalAuthMiddleware = async (req, res, next) => {
  try {
    const authHeader = req.headers.authorization;
    if (!authHeader || !authHeader.startsWith('Bearer ')) {
      req.user = null;
      return next();
    }

    const token = authHeader.substring(7).trim();
    const decoded = verifyAccessToken(token);

    if (decoded && decoded.userId) {
      const user = await User.findById(decoded.userId);
      if (user && user.isActive) {
        req.user = user;
        return next();
      }
    }

    req.user = null;
    next();
  } catch (error) {
    req.user = null;
    next();
  }
};

export default authMiddleware;
