import { Router } from 'express';
import { synthesizeResearch } from '../controllers/research.controller.js';
import { analyzeSituation } from '../controllers/situationResearch.controller.js';
import { authMiddleware } from '../middleware/auth.middleware.js';
import { requireFeaturePermission } from '../middleware/role.middleware.js';

const router = Router();
const requireCaseResearch = requireFeaturePermission('caseResearch');

// All legal research assistant endpoints require authenticated access
router.use(authMiddleware);

// 1. Unified Legal Research Assistant endpoint
router.post('/assistant', requireCaseResearch, synthesizeResearch);

// 2. Alias endpoint for research synthesis
router.post('/synthesize', requireCaseResearch, synthesizeResearch);

// Situation-based research reuses the authenticated research area and internal AI gateway.
router.post('/situation', requireCaseResearch, analyzeSituation);

export default router;
