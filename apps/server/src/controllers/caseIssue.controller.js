import mongoose from 'mongoose';
import CaseIssue, {
  CASE_ISSUE_CATEGORIES,
  CASE_ISSUE_STATUSES,
  CASE_ISSUE_PRIORITIES,
} from '../models/CaseIssue.js';
import Document from '../models/Document.js';
import CaseParty from '../models/CaseParty.js';
import { recordAuditLog } from '../utils/audit.util.js';

const isValidObjectIdString = (value) =>
  typeof value === 'string' &&
  /^[a-f\d]{24}$/i.test(value) &&
  mongoose.Types.ObjectId.isValid(value);

/**
 * GET /api/v1/cases/:caseId/issues
 * List all framed legal issues for a case with filtering.
 */
export const listIssues = async (req, res) => {
  const caseDoc = req.case;
  const { category, status, priority, source, isVerified, search } = req.query;

  try {
    const filter = { caseId: caseDoc._id };

    if (category && CASE_ISSUE_CATEGORIES.includes(category)) {
      filter.issueCategory = category;
    }

    if (status && CASE_ISSUE_STATUSES.includes(status)) {
      filter.status = status;
    }

    if (priority && CASE_ISSUE_PRIORITIES.includes(priority)) {
      filter.priority = priority;
    }

    if (source) {
      filter.source = source;
    }

    if (isVerified !== undefined) {
      filter.isVerified = isVerified === 'true';
    }

    if (search && search.trim()) {
      filter.title = { $regex: search.trim(), $options: 'i' };
    }

    const issues = await CaseIssue.find(filter)
      .populate('relatedPartyIds', 'name role')
      .populate('relatedDocumentIds', 'fileName documentCategory')
      .populate('verifiedBy', 'fullName email')
      .sort({ isVerified: 1, priority: 1, createdAt: 1 });

    return res.status(200).json({
      success: true,
      data: {
        issues,
        count: issues.length,
      },
      message: 'Legal issues retrieved successfully.',
    });
  } catch (err) {
    console.error('[List Legal Issues Error]', err);
    return res.status(500).json({
      success: false,
      error: { code: 'SERVER_ERROR', message: 'Failed to retrieve legal issues: ' + err.message },
    });
  }
};

/**
 * POST /api/v1/cases/:caseId/issues
 * Create a new legal issue manually.
 */
export const createIssue = async (req, res) => {
  const caseDoc = req.case;
  const userId = req.user._id;
  const {
    title,
    description,
    issueCategory,
    status,
    priority,
    supportingFacts,
    relatedPartyIds,
    relatedDocumentIds,
    relatedStatutoryProvisions,
    uncertaintyNotes,
  } = req.body;

  if (!title || typeof title !== 'string' || !title.trim()) {
    return res.status(400).json({
      success: false,
      error: { code: 'VALIDATION_ERROR', message: 'Issue title is required' },
    });
  }

  if (!description || typeof description !== 'string' || !description.trim()) {
    return res.status(400).json({
      success: false,
      error: { code: 'VALIDATION_ERROR', message: 'Issue description is required' },
    });
  }

  if (!issueCategory || !CASE_ISSUE_CATEGORIES.includes(issueCategory)) {
    return res.status(400).json({
      success: false,
      error: {
        code: 'INVALID_CATEGORY',
        message: `Valid issueCategory is required. Allowed: ${CASE_ISSUE_CATEGORIES.join(', ')}`,
      },
    });
  }

  const partyIdsInput = relatedPartyIds == null ? [] : relatedPartyIds;
  const documentIdsInput = relatedDocumentIds == null ? [] : relatedDocumentIds;
  if (!Array.isArray(partyIdsInput) || !Array.isArray(documentIdsInput)) {
    return res.status(400).json({
      success: false,
      error: { code: 'VALIDATION_ERROR', message: 'Related party and document IDs must be arrays' },
    });
  }
  if (
    partyIdsInput.some((id) => !isValidObjectIdString(id)) ||
    documentIdsInput.some((id) => !isValidObjectIdString(id)) ||
    (Array.isArray(supportingFacts) &&
      supportingFacts.some(
        (fact) => fact?.documentId && !isValidObjectIdString(fact.documentId)
      ))
  ) {
    return res.status(400).json({
      success: false,
      error: { code: 'INVALID_ID', message: 'Invalid case issue reference identifier format' },
    });
  }

  try {
    const validPartyIds = partyIdsInput;
    const validDocIds = documentIdsInput;

    // Tenancy guard: verify referenced parties and documents belong to this case
    if (validPartyIds.length > 0) {
      const matchingParties = await CaseParty.find({ _id: { $in: validPartyIds }, caseId: caseDoc._id });
      if (matchingParties.length !== validPartyIds.length) {
        return res.status(400).json({
          success: false,
          error: {
            code: 'CROSS_CASE_REFERENCE_FORBIDDEN',
            message: 'One or more referenced parties do not belong to this legal matter',
          },
        });
      }
    }

    if (validDocIds.length > 0) {
      const matchingDocs = await Document.find({ _id: { $in: validDocIds }, caseId: caseDoc._id });
      if (matchingDocs.length !== validDocIds.length) {
        return res.status(400).json({
          success: false,
          error: {
            code: 'CROSS_CASE_REFERENCE_FORBIDDEN',
            message: 'One or more referenced documents do not belong to this legal matter',
          },
        });
      }
    }

    const facts = Array.isArray(supportingFacts)
      ? supportingFacts.map((f) => ({
          fact: String(f.fact || '').trim(),
          sourceType: f.sourceType || 'pleading',
          documentId: f.documentId && isValidObjectIdString(f.documentId)
            ? new mongoose.Types.ObjectId(f.documentId)
            : null,
          pageNumber: f.pageNumber || null,
          excerpt: f.excerpt || null,
        }))
      : [];

    const provisions = Array.isArray(relatedStatutoryProvisions)
      ? relatedStatutoryProvisions.map((pr) => ({
          statute: String(pr.statute || '').trim(),
          section: String(pr.section || '').trim(),
          title: pr.title || null,
          statutoryVersion: pr.statutoryVersion || 'MODERN_CODE',
          crossReference: pr.crossReference || null,
          applicabilityRationale: pr.applicabilityRationale || null,
        }))
      : [];

    const issue = await CaseIssue.create({
      caseId: caseDoc._id,
      ownerId: caseDoc.ownerId,
      title: title.trim(),
      description: description.trim(),
      issueCategory,
      status: status && CASE_ISSUE_STATUSES.includes(status) ? status : 'Framed',
      priority: priority && CASE_ISSUE_PRIORITIES.includes(priority) ? priority : 'Medium',
      supportingFacts: facts,
      relatedPartyIds: validPartyIds,
      relatedDocumentIds: validDocIds,
      relatedStatutoryProvisions: provisions,
      legalProvisions: provisions,
      uncertaintyNotes: uncertaintyNotes ? uncertaintyNotes.trim() : null,
      source: 'manual',
      isVerified: true,
      verifiedBy: userId,
      verifiedAt: new Date(),
    });

    await recordAuditLog({
      req,
      userId,
      action: 'CASE_ISSUE_CREATE',
      resourceType: 'case_issue',
      resourceId: issue._id.toString(),
      metadata: { title: issue.title, category: issue.issueCategory },
    });

    return res.status(201).json({
      success: true,
      data: { issue },
      message: 'Legal issue created successfully.',
    });
  } catch (err) {
    console.error('[Create Case Issue Error]', err);
    return res.status(500).json({
      success: false,
      error: { code: 'SERVER_ERROR', message: 'Failed to create legal issue: ' + err.message },
    });
  }
};

/**
 * GET /api/v1/cases/:caseId/issues/:issueId
 */
export const getIssueById = async (req, res) => {
  const caseDoc = req.case;
  const { issueId } = req.params;

  if (!mongoose.Types.ObjectId.isValid(issueId)) {
    return res.status(400).json({
      success: false,
      error: { code: 'INVALID_ID', message: 'Invalid issue identifier format' },
    });
  }

  try {
    const issue = await CaseIssue.findById(issueId)
      .populate('relatedPartyIds', 'name role')
      .populate('relatedDocumentIds', 'fileName documentCategory')
      .populate('verifiedBy', 'fullName email');

    if (!issue || !issue.caseId.equals(caseDoc._id)) {
      return res.status(404).json({
        success: false,
        error: { code: 'ISSUE_NOT_FOUND', message: 'Legal issue not found in this case matter' },
      });
    }

    return res.status(200).json({
      success: true,
      data: { issue },
    });
  } catch (err) {
    return res.status(500).json({
      success: false,
      error: { code: 'SERVER_ERROR', message: err.message },
    });
  }
};

/**
 * PUT /api/v1/cases/:caseId/issues/:issueId
 */
export const updateIssue = async (req, res) => {
  const caseDoc = req.case;
  const { issueId } = req.params;

  if (!mongoose.Types.ObjectId.isValid(issueId)) {
    return res.status(400).json({
      success: false,
      error: { code: 'INVALID_ID', message: 'Invalid issue identifier format' },
    });
  }

  try {
    const issue = await CaseIssue.findById(issueId);
    if (!issue || !issue.caseId.equals(caseDoc._id)) {
      return res.status(404).json({
        success: false,
        error: { code: 'ISSUE_NOT_FOUND', message: 'Legal issue not found in this case matter' },
      });
    }

    const {
      title,
      description,
      issueCategory,
      status,
      priority,
      relatedPartyIds,
      relatedDocumentIds,
      uncertaintyNotes,
    } = req.body;

    if (relatedPartyIds !== undefined && relatedPartyIds !== null) {
      if (
        !Array.isArray(relatedPartyIds) ||
        relatedPartyIds.some((id) => !isValidObjectIdString(id))
      ) {
        return res.status(400).json({
          success: false,
          error: { code: 'INVALID_ID', message: 'Invalid related party identifier format' },
        });
      }

      const validPartyIds = relatedPartyIds;
      if (validPartyIds.length > 0) {
        const matchingParties = await CaseParty.find({ _id: { $in: validPartyIds }, caseId: caseDoc._id });
        if (matchingParties.length !== validPartyIds.length) {
          return res.status(400).json({
            success: false,
            error: {
              code: 'CROSS_CASE_REFERENCE_FORBIDDEN',
              message: 'One or more referenced parties do not belong to this legal matter',
            },
          });
        }
      }
      issue.relatedPartyIds = validPartyIds;
    }

    if (relatedDocumentIds !== undefined && relatedDocumentIds !== null) {
      if (
        !Array.isArray(relatedDocumentIds) ||
        relatedDocumentIds.some((id) => !isValidObjectIdString(id))
      ) {
        return res.status(400).json({
          success: false,
          error: { code: 'INVALID_ID', message: 'Invalid related document identifier format' },
        });
      }

      const validDocIds = relatedDocumentIds;
      if (validDocIds.length > 0) {
        const matchingDocs = await Document.find({ _id: { $in: validDocIds }, caseId: caseDoc._id });
        if (matchingDocs.length !== validDocIds.length) {
          return res.status(400).json({
            success: false,
            error: {
              code: 'CROSS_CASE_REFERENCE_FORBIDDEN',
              message: 'One or more referenced documents do not belong to this legal matter',
            },
          });
        }
      }
      issue.relatedDocumentIds = validDocIds;
    }

    if (title && title.trim()) issue.title = title.trim();
    if (description && description.trim()) issue.description = description.trim();
    if (issueCategory && CASE_ISSUE_CATEGORIES.includes(issueCategory)) issue.issueCategory = issueCategory;
    if (status && CASE_ISSUE_STATUSES.includes(status)) issue.status = status;
    if (priority && CASE_ISSUE_PRIORITIES.includes(priority)) issue.priority = priority;
    if (uncertaintyNotes !== undefined) issue.uncertaintyNotes = uncertaintyNotes ? uncertaintyNotes.trim() : null;

    await issue.save();

    await recordAuditLog({
      req,
      userId: req.user._id,
      action: issue.source === 'ai_identified' ? 'CASE_ISSUE_CORRECTION' : 'CASE_ISSUE_UPDATE',
      resourceType: 'case_issue',
      resourceId: issue._id.toString(),
      metadata: { title: issue.title, status: issue.status },
    });

    return res.status(200).json({
      success: true,
      data: { issue },
      message: 'Legal issue updated successfully.',
    });
  } catch (err) {
    return res.status(500).json({
      success: false,
      error: { code: 'SERVER_ERROR', message: 'Failed to update legal issue: ' + err.message },
    });
  }
};

/**
 * DELETE /api/v1/cases/:caseId/issues/:issueId
 */
export const deleteIssue = async (req, res) => {
  const caseDoc = req.case;
  const { issueId } = req.params;

  if (!mongoose.Types.ObjectId.isValid(issueId)) {
    return res.status(400).json({
      success: false,
      error: { code: 'INVALID_ID', message: 'Invalid issue identifier format' },
    });
  }

  try {
    const issue = await CaseIssue.findById(issueId);
    if (!issue || !issue.caseId.equals(caseDoc._id)) {
      return res.status(404).json({
        success: false,
        error: { code: 'ISSUE_NOT_FOUND', message: 'Legal issue not found in this case matter' },
      });
    }

    await CaseIssue.findByIdAndDelete(issueId);

    await recordAuditLog({
      req,
      userId: req.user._id,
      action: issue.source === 'ai_identified' ? 'CASE_ISSUE_REJECT' : 'CASE_ISSUE_DELETE',
      resourceType: 'case_issue',
      resourceId: String(issueId),
      metadata: { deletedTitle: issue.title, category: issue.issueCategory },
    });

    return res.status(200).json({
      success: true,
      data: { deletedIssueId: issueId },
      message: 'Legal issue removed successfully.',
    });
  } catch (err) {
    return res.status(500).json({
      success: false,
      error: { code: 'SERVER_ERROR', message: 'Failed to delete legal issue: ' + err.message },
    });
  }
};

/**
 * POST /api/v1/cases/:caseId/issues/:issueId/verify
 */
export const verifyIssue = async (req, res) => {
  const caseDoc = req.case;
  const userId = req.user._id;
  const { issueId } = req.params;

  if (!mongoose.Types.ObjectId.isValid(issueId)) {
    return res.status(400).json({
      success: false,
      error: { code: 'INVALID_ID', message: 'Invalid issue identifier format' },
    });
  }

  try {
    const issue = await CaseIssue.findById(issueId);
    if (!issue || !issue.caseId.equals(caseDoc._id)) {
      return res.status(404).json({
        success: false,
        error: { code: 'ISSUE_NOT_FOUND', message: 'Legal issue not found in this case matter' },
      });
    }

    issue.isVerified = true;
    issue.verifiedBy = userId;
    issue.verifiedAt = new Date();
    await issue.save();

    await recordAuditLog({
      req,
      userId,
      action: 'CASE_ISSUE_VERIFY',
      resourceType: 'case_issue',
      resourceId: issue._id.toString(),
      metadata: { issueTitle: issue.title },
    });

    return res.status(200).json({
      success: true,
      data: { issue },
      message: `Legal issue '${issue.title}' verified successfully.`,
    });
  } catch (err) {
    return res.status(500).json({
      success: false,
      error: { code: 'SERVER_ERROR', message: 'Failed to verify legal issue: ' + err.message },
    });
  }
};

export default {
  listIssues,
  createIssue,
  getIssueById,
  updateIssue,
  deleteIssue,
  verifyIssue,
};
