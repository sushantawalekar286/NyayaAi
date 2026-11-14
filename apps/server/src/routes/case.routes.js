import { Router } from 'express';
import {
  createCase,
  listCases,
  getCaseById,
  updateCase,
  archiveCase,
} from '../controllers/case.controller.js';
import {
  listMembers,
  addMember,
  updateMember,
  removeMember,
} from '../controllers/caseMember.controller.js';
import {
  listDocuments,
  registerUploadIntent,
} from '../controllers/document.controller.js';
import {
  listEvidence,
  createEvidence,
  getEvidenceById,
  updateEvidence,
  deleteEvidence,
} from '../controllers/evidence.controller.js';
import {
  listTimelineEvents,
  createTimelineEvent,
} from '../controllers/timeline.controller.js';
import { authMiddleware } from '../middleware/auth.middleware.js';
import {
  verifyCaseAccess,
  requireCasePermission,
  requireCaseOwner,
} from '../middleware/caseAccess.middleware.js';

const router = Router();

// All case workspace operations require valid user authentication
router.use(authMiddleware);

// ==========================================
// 1. Core Case Matter CRUD
// ==========================================
router.post('/', createCase);
router.get('/', listCases);
router.get('/:caseId', verifyCaseAccess, getCaseById);
router.put('/:caseId', verifyCaseAccess, updateCase);
router.delete('/:caseId', verifyCaseAccess, requireCaseOwner, archiveCase);

// ==========================================
// 2. Case Collaboration & Member Matrix
// ==========================================
router.get('/:caseId/members', verifyCaseAccess, listMembers);
router.post(
  '/:caseId/members',
  verifyCaseAccess,
  requireCasePermission('invite_members'),
  addMember
);
router.put(
  '/:caseId/members/:memberId',
  verifyCaseAccess,
  requireCasePermission('invite_members'),
  updateMember
);
router.delete(
  '/:caseId/members/:memberId',
  verifyCaseAccess,
  requireCasePermission('invite_members'),
  removeMember
);

// ==========================================
// 3. Case Documents (Metadata & Presigned Intent)
// ==========================================
router.get(
  '/:caseId/documents',
  verifyCaseAccess,
  requireCasePermission('view_documents'),
  listDocuments
);
router.post(
  '/:caseId/documents/upload-intent',
  verifyCaseAccess,
  requireCasePermission('manage_documents'),
  registerUploadIntent
);
router.post(
  '/:caseId/documents',
  verifyCaseAccess,
  requireCasePermission('manage_documents'),
  registerUploadIntent
);

// ==========================================
// 4. Evidence Exhibits (Bharatiya Sakshya Adhiniyam)
// ==========================================
router.get('/:caseId/evidence', verifyCaseAccess, listEvidence);
router.post(
  '/:caseId/evidence',
  verifyCaseAccess,
  requireCasePermission('manage_evidence'),
  createEvidence
);
router.get('/:caseId/evidence/:evidenceId', verifyCaseAccess, getEvidenceById);
router.put(
  '/:caseId/evidence/:evidenceId',
  verifyCaseAccess,
  requireCasePermission('manage_evidence'),
  updateEvidence
);
router.delete(
  '/:caseId/evidence/:evidenceId',
  verifyCaseAccess,
  requireCasePermission('manage_evidence'),
  deleteEvidence
);

// ==========================================
// 5. Case Hearing Milestones & Timeline
// ==========================================
router.get('/:caseId/timeline', verifyCaseAccess, listTimelineEvents);
router.post(
  '/:caseId/timeline',
  verifyCaseAccess,
  requireCasePermission('edit_strategy'),
  createTimelineEvent
);

export default router;
