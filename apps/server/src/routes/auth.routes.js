import { Router } from 'express';
import {
  register,
  login,
  refresh,
  logout,
  logoutAll,
  getMe,
  forgotPassword,
  resetPassword,
} from '../controllers/auth.controller.js';
import { authMiddleware } from '../middleware/auth.middleware.js';
import { authRateLimiter, passwordResetRateLimiter } from '../middleware/rateLimiter.middleware.js';

const router = Router();

// Public Authentication Endpoints
router.post('/register', authRateLimiter, register);
router.post('/login', authRateLimiter, login);
router.post('/refresh', refresh);
router.post('/logout', logout);
router.post('/forgot-password', passwordResetRateLimiter, forgotPassword);
router.post('/reset-password', resetPassword);

// Authenticated Endpoints
router.get('/me', authMiddleware, getMe);
router.post('/logout-all', authMiddleware, logoutAll);

export default router;
