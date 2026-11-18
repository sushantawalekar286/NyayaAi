import { Router } from 'express';
import {
  searchJudgments,
  getJudgmentById,
  getJudgmentSummary,
  getJudgmentsByStatute,
  compareJudgments,
  semanticSearchJudgments,
  findPrecedents,
} from '../controllers/judgment.controller.js';
import { authMiddleware } from '../middleware/auth.middleware.js';

const router = Router();

// All judgment research endpoints require authenticated access
router.use(authMiddleware);

// 1. Search judgments with filters (court, judge, year, citation, act, section)
router.get('/search', searchJudgments);

// 2. Semantic vector search (dense or fallback)
router.post('/semantic-search', semanticSearchJudgments);

// 3. Precedent finder & authority synthesis
router.post('/precedent-finder', findPrecedents);

// 4. Statute-to-case linkage queries
router.get('/by-statute', getJudgmentsByStatute);

// 5. Side-by-side judgment comparison matrix
router.post('/compare', compareJudgments);

// 6. Retrieve structured judgment summary & headnote
router.get('/:id/summary', getJudgmentSummary);

// 7. Retrieve single judgment by ID
router.get('/:id', getJudgmentById);

export default router;
