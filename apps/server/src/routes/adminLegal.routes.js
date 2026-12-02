import { Router } from 'express';
import {
  listAdminLegalSources,
  getAdminLegalSourceDetails,
  triggerCorpusIngestion,
  getCorpusIngestionStatus,
  retryCorpusIngestion,
  getCorpusStatistics,
  syncCorpusToDatabase,
  getKnowledgeBaseOverview,
  triggerKnowledgeBaseDiscovery,
  updateKnowledgeBaseLicenseApproval,
  triggerKnowledgeBaseBatchIngestion,
  pauseKnowledgeBaseIngestion,
  triggerIndicQAIngestion,
  listKnowledgeBaseDocuments,
  syncKnowledgeBaseToMongo,
  triggerKnowledgeBaseMigration,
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

// Phase 18: Supreme Court & IndicLegalQA Knowledge Base Management Routes (Admin-only)
router.get('/kb/overview', requirePlatformManagement, getKnowledgeBaseOverview);
router.post('/kb/discover', requirePlatformManagement, triggerKnowledgeBaseDiscovery);
router.post('/kb/license-approval', requirePlatformManagement, updateKnowledgeBaseLicenseApproval);
router.post('/kb/ingest-batch', requirePlatformManagement, triggerKnowledgeBaseBatchIngestion);
router.post('/kb/pause', requirePlatformManagement, pauseKnowledgeBaseIngestion);
router.post('/kb/qa/ingest', requirePlatformManagement, triggerIndicQAIngestion);
router.get('/kb/documents', requirePlatformManagement, listKnowledgeBaseDocuments);
router.post('/kb/sync', requirePlatformManagement, syncKnowledgeBaseToMongo);
router.post('/kb/migrate', requirePlatformManagement, triggerKnowledgeBaseMigration);

export default router;
