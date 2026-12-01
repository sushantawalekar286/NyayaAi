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
  validateCaseResourceId,
} from '../middleware/caseAccess.middleware.js';
import { requireFeaturePermission } from '../middleware/role.middleware.js';

const router = Router();
const requireCaseWorkspace = requireFeaturePermission('caseWorkspace');
const requireCaseSelfService = requireFeaturePermission('caseSelfService');
const requireDocumentStorage = requireFeaturePermission('documentStorage');

// All case workspace operations require valid user authentication
router.use(authMiddleware);

for (const paramName of [
  'memberId',
  'evidenceId',
  'eventId',
  'partyId',
  'issueId',
  'precedentId',
  'reportId',
]) {
  router.param(paramName, validateCaseResourceId);
}

// ==========================================
// 1. Core Case Matter CRUD
// ==========================================
router.post('/', requireCaseSelfService, createCase);
router.get('/', requireCaseSelfService, listCases);
router.get(
  '/:caseId',
  requireCaseSelfService,
  verifyCaseAccess,
  requireCasePermission(['view_documents', 'view_research']),
  getCaseById
);
router.put(
  '/:caseId',
  requireCaseSelfService,
  verifyCaseAccess,
  requireCasePermission('edit_strategy'),
  updateCase
);
router.delete('/:caseId', requireCaseSelfService, verifyCaseAccess, requireCaseOwner, archiveCase);

// ==========================================
// 2. Case Collaboration & Member Matrix
// ==========================================
router.get(
  '/:caseId/members',
  requireCaseWorkspace,
  verifyCaseAccess,
  requireCasePermission('invite_members'),
  listMembers
);
router.post(
  '/:caseId/members',
  requireCaseWorkspace,
  verifyCaseAccess,
  requireCasePermission('invite_members'),
  addMember
);
router.put(
  '/:caseId/members/:memberId',
  requireCaseWorkspace,
  verifyCaseAccess,
  requireCasePermission('invite_members'),
  updateMember
);
router.delete(
  '/:caseId/members/:memberId',
  requireCaseWorkspace,
  verifyCaseAccess,
  requireCasePermission('invite_members'),
  removeMember
);

// ==========================================
// 3. Case Documents (Metadata & Presigned Intent)
// ==========================================
router.get(
  '/:caseId/documents',
  requireCaseSelfService,
  requireDocumentStorage,
  verifyCaseAccess,
  requireCasePermission('view_documents'),
  listDocuments
);
router.post(
  '/:caseId/documents/upload-intent',
  requireCaseSelfService,
  requireDocumentStorage,
  verifyCaseAccess,
  requireCasePermission('manage_documents'),
  registerUploadIntent
);
router.post(
  '/:caseId/documents',
  requireCaseSelfService,
  requireDocumentStorage,
  verifyCaseAccess,
  requireCasePermission('manage_documents'),
  registerUploadIntent
);

// ==========================================
// 4. Evidence Exhibits (Bharatiya Sakshya Adhiniyam)
// ==========================================
router.get(
  '/:caseId/evidence',
  requireCaseWorkspace,
  verifyCaseAccess,
  requireCasePermission('view_documents'),
  listEvidence
);
router.post(
  '/:caseId/evidence',
  requireCaseWorkspace,
  verifyCaseAccess,
  requireCasePermission('view_documents'),
  requireCasePermission('manage_evidence'),
  createEvidence
);
router.get(
  '/:caseId/evidence/:evidenceId',
  requireCaseWorkspace,
  verifyCaseAccess,
  requireCasePermission('view_documents'),
  getEvidenceById
);
router.put(
  '/:caseId/evidence/:evidenceId',
  requireCaseWorkspace,
  verifyCaseAccess,
  requireCasePermission('view_documents'),
  requireCasePermission('manage_evidence'),
  updateEvidence
);
router.delete(
  '/:caseId/evidence/:evidenceId',
  requireCaseWorkspace,
  verifyCaseAccess,
  requireCasePermission('view_documents'),
  requireCasePermission('manage_evidence'),
  deleteEvidence
);

// ==========================================
// 5. Case Hearing Milestones & Timeline
// ==========================================
router.get(
  '/:caseId/timeline',
  requireCaseWorkspace,
  verifyCaseAccess,
  requireCasePermission('view_research'),
  requireCasePermission('view_documents'),
  listTimelineEvents
);
router.post(
  '/:caseId/timeline',
  requireCaseWorkspace,
  verifyCaseAccess,
  requireCasePermission('view_documents'),
  requireCasePermission('edit_strategy'),
  createTimelineEvent
);
router.put(
  '/:caseId/timeline/:eventId',
  requireCaseWorkspace,
  verifyCaseAccess,
  requireCasePermission('view_documents'),
  requireCasePermission('edit_strategy'),
  updateTimelineEvent
);
router.delete(
  '/:caseId/timeline/:eventId',
  requireCaseWorkspace,
  verifyCaseAccess,
  requireCasePermission('view_documents'),
  requireCasePermission('edit_strategy'),
  deleteTimelineEvent
);
router.post(
  '/:caseId/timeline/:eventId/verify',
  requireCaseWorkspace,
  verifyCaseAccess,
  requireCasePermission('view_documents'),
  requireCasePermission('edit_strategy'),
  verifyTimelineEvent
);

// ==========================================
// 6. Case Parties & Litigation Participants
// ==========================================
router.get(
  '/:caseId/parties',
  requireCaseWorkspace,
  verifyCaseAccess,
  requireCasePermission('view_research'),
  requireCasePermission('view_documents'),
  listParties
);
router.post(
  '/:caseId/parties',
  requireCaseWorkspace,
  verifyCaseAccess,
  requireCasePermission('view_documents'),
  requireCasePermission('edit_strategy'),
  createParty
);
router.get(
  '/:caseId/parties/:partyId',
  requireCaseWorkspace,
  verifyCaseAccess,
  requireCasePermission('view_research'),
  requireCasePermission('view_documents'),
  getPartyById
);
router.put(
  '/:caseId/parties/:partyId',
  requireCaseWorkspace,
  verifyCaseAccess,
  requireCasePermission('view_documents'),
  requireCasePermission('edit_strategy'),
  updateParty
);
router.delete(
  '/:caseId/parties/:partyId',
  requireCaseWorkspace,
  verifyCaseAccess,
  requireCasePermission('view_documents'),
  requireCasePermission('edit_strategy'),
  deleteParty
);
router.post(
  '/:caseId/parties/:partyId/verify',
  requireCaseWorkspace,
  verifyCaseAccess,
  requireCasePermission('view_documents'),
  requireCasePermission('edit_strategy'),
  verifyParty
);

// ==========================================
// 7. Case Legal Issues & Statutory Provisions
// ==========================================
router.get(
  '/:caseId/issues',
  requireCaseWorkspace,
  verifyCaseAccess,
  requireCasePermission('view_research'),
  requireCasePermission('view_documents'),
  listIssues
);
router.post(
  '/:caseId/issues',
  requireCaseWorkspace,
  verifyCaseAccess,
  requireCasePermission('view_documents'),
  requireCasePermission('edit_strategy'),
  createIssue
);
router.get(
  '/:caseId/issues/:issueId',
  requireCaseWorkspace,
  verifyCaseAccess,
  requireCasePermission('view_research'),
  requireCasePermission('view_documents'),
  getIssueById
);
router.put(
  '/:caseId/issues/:issueId',
  requireCaseWorkspace,
  verifyCaseAccess,
  requireCasePermission('view_documents'),
  requireCasePermission('edit_strategy'),
  updateIssue
);
router.delete(
  '/:caseId/issues/:issueId',
  requireCaseWorkspace,
  verifyCaseAccess,
  requireCasePermission('view_documents'),
  requireCasePermission('edit_strategy'),
  deleteIssue
);
router.post(
  '/:caseId/issues/:issueId/verify',
  requireCaseWorkspace,
  verifyCaseAccess,
  requireCasePermission('view_documents'),
  requireCasePermission('edit_strategy'),
  verifyIssue
);

// ==========================================
// 8. Case Intelligence Orchestration & Reports
// ==========================================
router.post(
  '/:caseId/intelligence/generate',
  requireCaseWorkspace,
  verifyCaseAccess,
  requireCasePermission('view_documents'),
  requireCasePermission('edit_strategy'),
  generateCaseIntelligenceHandler
);
router.get(
  '/:caseId/intelligence/status',
  requireCaseWorkspace,
  verifyCaseAccess,
  requireCasePermission('view_research'),
  getIntelligenceStatusHandler
);
router.get(
  '/:caseId/intelligence',
  requireCaseWorkspace,
  verifyCaseAccess,
  requireCasePermission('view_research'),
  requireCasePermission('view_documents'),
  getActiveIntelligenceReportHandler
);
router.get(
  '/:caseId/intelligence/history',
  requireCaseWorkspace,
  verifyCaseAccess,
  requireCasePermission('view_research'),
  requireCasePermission('view_documents'),
  getIntelligenceHistoryHandler
);
router.get(
  '/:caseId/intelligence/reports/:reportId',
  requireCaseWorkspace,
  verifyCaseAccess,
  requireCasePermission('view_research'),
  requireCasePermission('view_documents'),
  getReportVersionHandler
);
router.get(
  '/:caseId/intelligence/versions/:version',
  requireCaseWorkspace,
  verifyCaseAccess,
  requireCasePermission('view_research'),
  requireCasePermission('view_documents'),
  getReportVersionHandler
);
router.post(
  '/:caseId/intelligence/retry',
  requireCaseWorkspace,
  verifyCaseAccess,
  requireCasePermission('view_documents'),
  requireCasePermission('edit_strategy'),
  retryIntelligenceHandler
);

// ==========================================
// 9. Case Precedents & Legal Authorities
// ==========================================
router.post(
  '/:caseId/precedents',
  requireCaseWorkspace,
  verifyCaseAccess,
  requireCasePermission('view_research'),
  requireCasePermission('edit_strategy'),
  attachCasePrecedent
);
router.get(
  '/:caseId/precedents',
  requireCaseWorkspace,
  verifyCaseAccess,
  requireCasePermission('view_research'),
  getCasePrecedents
);
router.get(
  '/:caseId/precedents/:precedentId',
  requireCaseWorkspace,
  verifyCaseAccess,
  requireCasePermission('view_research'),
  getCasePrecedentById
);
router.patch(
  '/:caseId/precedents/:precedentId',
  requireCaseWorkspace,
  verifyCaseAccess,
  requireCasePermission('view_research'),
  requireCasePermission('edit_strategy'),
  updateCasePrecedent
);
router.delete(
  '/:caseId/precedents/:precedentId',
  requireCaseWorkspace,
  verifyCaseAccess,
  requireCasePermission('view_research'),
  requireCasePermission('edit_strategy'),
  deleteCasePrecedent
);

export default router;
