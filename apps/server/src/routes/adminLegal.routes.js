import { Router } from 'express';
import {
  listAdminLegalSources,
  getAdminLegalSourceDetails,
  triggerCorpusIngestion,
  getCorpusIngestionStatus,
  retryCorpusIngestion,
  getCorpusStatistics,
  syncCorpusToDatabase,
} from '../controllers/adminLegal.controller.js';
import { authMiddleware } from '../middleware/auth.middleware.js';
import { roleMiddleware } from '../middleware/role.middleware.js';

const router = Router();

// Strict Admin Gate: Every route requires valid JWT authentication AND 'Admin' role
router.use(authMiddleware);
router.use(roleMiddleware(['Admin']));

// Admin Legal Corpus Management Routes
router.get('/sources', listAdminLegalSources);
router.get('/sources/:id', getAdminLegalSourceDetails);
router.post('/ingest', triggerCorpusIngestion);
router.get('/status', getCorpusIngestionStatus);
router.post('/retry', retryCorpusIngestion);
router.get('/statistics', getCorpusStatistics);
router.post('/sync-db', syncCorpusToDatabase);

export default router;
