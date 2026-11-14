import { Router } from 'express';
import { getProfile, updateProfile } from '../controllers/user.controller.js';
import { authMiddleware } from '../middleware/auth.middleware.js';

const router = Router();

// User profile endpoints (all require valid JWT authentication)
router.get('/me', authMiddleware, getProfile);
router.patch('/me', authMiddleware, updateProfile);

// Aliases matching api-contracts.md Module 2
router.get('/profile', authMiddleware, getProfile);
router.put('/profile', authMiddleware, updateProfile);

export default router;
