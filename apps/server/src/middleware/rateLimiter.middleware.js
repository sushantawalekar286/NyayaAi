import rateLimit from 'express-rate-limit';

/**
 * Rate Limiter for Authentication Attempts (Login & Register)
 * Limits each IP to 30 requests per 15-minute window
 */
export const authRateLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 30,
  standardHeaders: true,
  legacyHeaders: false,
  message: {
    success: false,
    error: {
      code: 'AUTH_RATE_LIMIT_EXCEEDED',
      message: 'Too many authentication attempts from this IP address. Please try again after 15 minutes.',
    },
  },
});

/**
 * Strict Rate Limiter for Password Reset Requests
 * Limits each IP to 5 requests per 15-minute window to avoid abuse
 */
export const passwordResetRateLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 5,
  standardHeaders: true,
  legacyHeaders: false,
  message: {
    success: false,
    error: {
      code: 'RESET_RATE_LIMIT_EXCEEDED',
      message: 'Too many password recovery requests. Please wait 15 minutes before retrying.',
    },
  },
});
