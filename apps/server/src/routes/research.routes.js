import { Router } from 'express';
import { synthesizeResearch } from '../controllers/research.controller.js';
import { authMiddleware } from '../middleware/auth.middleware.js';

const router = Router();

// All legal research assistant endpoints require authenticated access
router.use(authMiddleware);

// 1. Unified Legal Research Assistant endpoint
router.post('/assistant', synthesizeResearch);

// 2. Alias endpoint for research synthesis
router.post('/synthesize', synthesizeResearch);

export default router;
