import { Router } from 'express';
import {
  listLegalSources,
  getLegalSourceById,
  listLegalProvisions,
  getLegalProvisionById,
  listJudgments,
  getJudgmentById,
} from '../controllers/legalKnowledge.controller.js';
import { authMiddleware } from '../middleware/auth.middleware.js';

const router = Router();

// Read access for authenticated legal research
router.use(authMiddleware);

// Sources endpoints
router.get('/sources', listLegalSources);
router.get('/sources/:id', getLegalSourceById);

// Statutory Provisions endpoints
router.get('/provisions', listLegalProvisions);
router.get('/provisions/:id', getLegalProvisionById);

// Judgments endpoints
router.get('/judgments', listJudgments);
router.get('/judgments/:id', getJudgmentById);

export default router;
