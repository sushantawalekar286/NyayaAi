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
  updateTimelineEvent,
  deleteTimelineEvent,
  verifyTimelineEvent,
} from '../controllers/timeline.controller.js';
import {
  generateCaseIntelligenceHandler,
  getIntelligenceStatusHandler,
  getActiveIntelligenceReportHandler,
  getIntelligenceHistoryHandler,
  getReportVersionHandler,
  retryIntelligenceHandler,
} from '../controllers/caseIntelligence.controller.js';
import {
  listParties,
  createParty,
  getPartyById,
  updateParty,
  deleteParty,
  verifyParty,
} from '../controllers/caseParty.controller.js';
import {
  listIssues,
  createIssue,
  getIssueById,
  updateIssue,
  deleteIssue,
  verifyIssue,
} from '../controllers/caseIssue.controller.js';
import {
  attachCasePrecedent,
  getCasePrecedents,
  getCasePrecedentById,
  updateCasePrecedent,
  deleteCasePrecedent,
} from '../controllers/casePrecedent.controller.js';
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
router.put(
  '/:caseId/timeline/:eventId',
  verifyCaseAccess,
  requireCasePermission('edit_strategy'),
  updateTimelineEvent
);
router.delete(
  '/:caseId/timeline/:eventId',
  verifyCaseAccess,
  requireCasePermission('edit_strategy'),
  deleteTimelineEvent
);
router.post(
  '/:caseId/timeline/:eventId/verify',
  verifyCaseAccess,
  requireCasePermission('edit_strategy'),
  verifyTimelineEvent
);

// ==========================================
// 6. Case Parties & Litigation Participants
// ==========================================
router.get('/:caseId/parties', verifyCaseAccess, listParties);
router.post(
  '/:caseId/parties',
  verifyCaseAccess,
  requireCasePermission('edit_strategy'),
  createParty
);
router.get('/:caseId/parties/:partyId', verifyCaseAccess, getPartyById);
router.put(
  '/:caseId/parties/:partyId',
  verifyCaseAccess,
  requireCasePermission('edit_strategy'),
  updateParty
);
router.delete(
  '/:caseId/parties/:partyId',
  verifyCaseAccess,
  requireCasePermission('edit_strategy'),
  deleteParty
);
router.post(
  '/:caseId/parties/:partyId/verify',
  verifyCaseAccess,
  requireCasePermission('edit_strategy'),
  verifyParty
);

// ==========================================
// 7. Case Legal Issues & Statutory Provisions
// ==========================================
router.get('/:caseId/issues', verifyCaseAccess, listIssues);
router.post(
  '/:caseId/issues',
  verifyCaseAccess,
  requireCasePermission('edit_strategy'),
  createIssue
);
router.get('/:caseId/issues/:issueId', verifyCaseAccess, getIssueById);
router.put(
  '/:caseId/issues/:issueId',
  verifyCaseAccess,
  requireCasePermission('edit_strategy'),
  updateIssue
);
router.delete(
  '/:caseId/issues/:issueId',
  verifyCaseAccess,
  requireCasePermission('edit_strategy'),
  deleteIssue
);
router.post(
  '/:caseId/issues/:issueId/verify',
  verifyCaseAccess,
  requireCasePermission('edit_strategy'),
  verifyIssue
);

// ==========================================
// 8. Case Intelligence Orchestration & Reports
// ==========================================
router.post(
  '/:caseId/intelligence/generate',
  verifyCaseAccess,
  requireCasePermission('edit_strategy'),
  generateCaseIntelligenceHandler
);
router.get(
  '/:caseId/intelligence/status',
  verifyCaseAccess,
  getIntelligenceStatusHandler
);
router.get(
  '/:caseId/intelligence',
  verifyCaseAccess,
  getActiveIntelligenceReportHandler
);
router.get(
  '/:caseId/intelligence/history',
  verifyCaseAccess,
  getIntelligenceHistoryHandler
);
router.get(
  '/:caseId/intelligence/reports/:reportId',
  verifyCaseAccess,
  getReportVersionHandler
);
router.get(
  '/:caseId/intelligence/versions/:version',
  verifyCaseAccess,
  getReportVersionHandler
);
router.post(
  '/:caseId/intelligence/retry',
  verifyCaseAccess,
  requireCasePermission('edit_strategy'),
  retryIntelligenceHandler
);

// ==========================================
// 9. Case Precedents & Legal Authorities
// ==========================================
router.post(
  '/:caseId/precedents',
  verifyCaseAccess,
  requireCasePermission('edit_strategy'),
  attachCasePrecedent
);
router.get(
  '/:caseId/precedents',
  verifyCaseAccess,
  getCasePrecedents
);
router.get(
  '/:caseId/precedents/:precedentId',
  verifyCaseAccess,
  getCasePrecedentById
);
router.patch(
  '/:caseId/precedents/:precedentId',
  verifyCaseAccess,
  requireCasePermission('edit_strategy'),
  updateCasePrecedent
);
router.delete(
  '/:caseId/precedents/:precedentId',
  verifyCaseAccess,
  requireCasePermission('edit_strategy'),
  deleteCasePrecedent
);

export default router;
