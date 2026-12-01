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
import {
  requireFeaturePermission,
  roleMiddleware,
} from '../middleware/role.middleware.js';

const router = Router();
const requirePlatformManagement = requireFeaturePermission('adminPlatform');

// Strict Admin Gate: Every route requires valid JWT authentication AND 'Admin' role
router.use(authMiddleware);
router.use(roleMiddleware(['Admin']));

// Admin Legal Corpus Management Routes
router.get('/sources', requirePlatformManagement, listAdminLegalSources);
router.get('/sources/:id', requirePlatformManagement, getAdminLegalSourceDetails);
router.post('/ingest', requirePlatformManagement, triggerCorpusIngestion);
router.get('/status', requirePlatformManagement, getCorpusIngestionStatus);
router.post('/retry', requirePlatformManagement, retryCorpusIngestion);
router.get('/statistics', requirePlatformManagement, getCorpusStatistics);
router.post('/sync-db', requirePlatformManagement, syncCorpusToDatabase);

export default router;
