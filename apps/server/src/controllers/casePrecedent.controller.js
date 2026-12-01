import mongoose from 'mongoose';
import CasePrecedent, { PRECEDENT_TREATMENTS, PRECEDENT_STATUSES } from '../models/CasePrecedent.js';
import Judgment from '../models/Judgment.js';
import CaseIssue from '../models/CaseIssue.js';
import { recordAuditLog } from '../utils/audit.util.js';

const isValidObjectIdString = (value) =>
  typeof value === 'string' &&
  /^[a-f\d]{24}$/i.test(value) &&
  mongoose.Types.ObjectId.isValid(value);

/**
 * Attach a judicial precedent to a case dossier
 * POST /api/v1/cases/:caseId/precedents
 */
export const attachCasePrecedent = async (req, res, next) => {
  try {
    const caseDoc = req.case;
    const userId = req.user._id;
    const {
      judgmentId,
      relatedIssueId,
      relevanceRationale,
      keyParagraphNumbers = [],
      precedentTreatment = 'pending_verification',
    } = req.body;

    // 1. Validate judgmentId format
    if (!isValidObjectIdString(judgmentId)) {
      return res.status(400).json({
        success: false,
        error: {
          code: 'INVALID_ID',
          message: 'A valid judgmentId identifier is required',
        },
      });
    }

    // 2. Verify Judgment exists in canonical repository
    const judgment = await Judgment.findById(judgmentId);
    if (!judgment) {
      return res.status(404).json({
        success: false,
        error: {
          code: 'JUDGMENT_NOT_FOUND',
          message: 'The referenced judgment does not exist in the legal corpus',
        },
      });
    }

    // 3. Verify relatedIssueId if provided
    let issueDoc = null;
    if (relatedIssueId) {
      if (!isValidObjectIdString(relatedIssueId)) {
        return res.status(400).json({
          success: false,
          error: {
            code: 'INVALID_ID',
            message: 'Invalid relatedIssueId identifier format',
          },
        });
      }

      issueDoc = await CaseIssue.findById(relatedIssueId);
      if (!issueDoc) {
        return res.status(404).json({
          success: false,
          error: {
            code: 'ISSUE_NOT_FOUND',
            message: 'The referenced case legal issue does not exist',
          },
        });
      }

      // Cross-case reference guard: issue must belong to the exact same case
      if (!issueDoc.caseId.equals(caseDoc._id)) {
        return res.status(403).json({
          success: false,
          error: {
            code: 'CROSS_CASE_REFERENCE_FORBIDDEN',
            message: 'Cannot attach a precedent to a legal issue belonging to a different case',
          },
        });
      }
    }

    // 4. Validate relevanceRationale
    if (!relevanceRationale || typeof relevanceRationale !== 'string' || relevanceRationale.trim().length < 5) {
      return res.status(400).json({
        success: false,
        error: {
          code: 'VALIDATION_ERROR',
          message: 'Relevance rationale is required and must be at least 5 characters',
        },
      });
    }

    // 5. Validate precedentTreatment
    if (precedentTreatment && !PRECEDENT_TREATMENTS.includes(precedentTreatment)) {
      return res.status(400).json({
        success: false,
        error: {
          code: 'VALIDATION_ERROR',
          message: `Invalid precedent treatment. Must be one of: ${PRECEDENT_TREATMENTS.join(', ')}`,
        },
      });
    }

    // 6. Validate keyParagraphNumbers against Judgment metadata
    let paragraphLimitationDisclosed = false;
    const sanitizedParagraphs = Array.isArray(keyParagraphNumbers)
      ? keyParagraphNumbers.map((n) => parseInt(n, 10)).filter((n) => !isNaN(n) && n >= 0)
      : [];

    if (sanitizedParagraphs.length > 0) {
      const authParas = judgment.authoritativeParagraphs || [];
      if (authParas.length > 0) {
        const availableParaNums = new Set(authParas.map((p) => p.paraNumber));
        // Note: paraNumber 0 represents ratio decidendi chunk
        availableParaNums.add(0);

        const invalidParas = sanitizedParagraphs.filter((pn) => !availableParaNums.has(pn));
        if (invalidParas.length > 0) {
          return res.status(400).json({
            success: false,
            error: {
              code: 'INVALID_PARAGRAPH_REFERENCE',
              message: `Paragraph(s) [${invalidParas.join(', ')}] do not exist in the authoritative metadata of judgment ${judgment.caseName} [${judgment.neutralCitation || judgment.officialCitation}].`,
              availableParagraphs: Array.from(availableParaNums).sort((a, b) => a - b),
            },
          });
        }
      } else {
        paragraphLimitationDisclosed = true;
      }
    }

    // 7. Check for duplicate active attachment
    const duplicateQuery = {
      caseId: caseDoc._id,
      judgmentId: judgment._id,
      relatedIssueId: relatedIssueId || null,
      status: 'Active',
    };

    const existingAttachment = await CasePrecedent.findOne(duplicateQuery);
    if (existingAttachment) {
      return res.status(409).json({
        success: false,
        error: {
          code: 'DUPLICATE_CASE_PRECEDENT',
          message: 'This judgment is already attached to this case dossier under the specified legal issue.',
          existingPrecedentId: existingAttachment._id,
        },
      });
    }

    // 8. Construct CasePrecedent record with trusted IDs
    const newPrecedent = await CasePrecedent.create({
      caseId: caseDoc._id,
      ownerId: caseDoc.ownerId, // Always derived from trusted Case record
      judgmentId: judgment._id,
      relatedIssueId: relatedIssueId || null,
      relevanceRationale: relevanceRationale.trim(),
      precedentTreatment: precedentTreatment || 'pending_verification',
      keyParagraphNumbers: sanitizedParagraphs,
      status: 'Active',
      attachedBy: userId, // Always derived from authenticated session
    });

    // Populate for immediate rich response
    const populated = await CasePrecedent.findById(newPrecedent._id)
      .populate('judgmentId', 'caseName court neutralCitation officialCitation judgmentDate decisionOutcome ratioDecidendi authoritativeParagraphs precedentClassification')
      .populate('relatedIssueId', 'issueTitle issueCategory legalFramework status priority')
      .populate('attachedBy', 'fullName email role');

    // 9. Record Immutable Audit Log
    await recordAuditLog({
      req,
      userId,
      action: 'CASE_PRECEDENT_ATTACH',
      resourceType: 'case_precedent',
      resourceId: String(newPrecedent._id),
      metadata: {
        caseId: String(caseDoc._id),
        judgmentId: String(judgment._id),
        treatment: newPrecedent.precedentTreatment,
        relatedIssueId: relatedIssueId ? String(relatedIssueId) : null,
      },
    });

    return res.status(201).json({
      success: true,
      data: {
        precedent: populated,
        paragraphLimitationDisclosed,
      },
      message: 'Judicial precedent attached to case dossier successfully',
    });
  } catch (error) {
    next(error);
  }
};

/**
 * List all precedents attached to a case with filtering and pagination
 * GET /api/v1/cases/:caseId/precedents
 */
export const getCasePrecedents = async (req, res, next) => {
  try {
    const caseDoc = req.case;
    const {
      status = 'Active',
      treatment,
      relatedIssueId,
      page = 1,
      limit = 20,
    } = req.query;

    const pageNum = Math.max(1, parseInt(page, 10) || 1);
    const limitNum = Math.min(100, Math.max(1, parseInt(limit, 10) || 20));
    const skip = (pageNum - 1) * limitNum;

    const query = { caseId: caseDoc._id };

    // Status filter: default to 'Active', allow 'all' or specific status
    if (status && status.toLowerCase() !== 'all') {
      query.status = status;
    }

    if (treatment && PRECEDENT_TREATMENTS.includes(treatment)) {
      query.precedentTreatment = treatment;
    }

    if (relatedIssueId) {
      if (!isValidObjectIdString(relatedIssueId)) {
        return res.status(400).json({
          success: false,
          error: {
            code: 'INVALID_ID',
            message: 'Invalid relatedIssueId identifier format',
          },
        });
      }
      query.relatedIssueId = relatedIssueId;
    }

    const [precedents, total] = await Promise.all([
      CasePrecedent.find(query)
        .populate('judgmentId', 'caseName court neutralCitation officialCitation judgmentDate decisionOutcome ratioDecidendi authoritativeParagraphs precedentClassification')
        .populate('relatedIssueId', 'issueTitle issueCategory legalFramework status priority')
        .populate('attachedBy', 'fullName email role')
        .sort({ createdAt: -1 })
        .skip(skip)
        .limit(limitNum)
        .lean(),
      CasePrecedent.countDocuments(query),
    ]);

    return res.status(200).json({
      success: true,
      data: {
        precedents,
        pagination: {
          page: pageNum,
          limit: limitNum,
          total,
          pages: Math.ceil(total / limitNum) || 1,
        },
      },
      message: 'Case precedents retrieved successfully',
    });
  } catch (error) {
    next(error);
  }
};

/**
 * Get single precedent detail
 * GET /api/v1/cases/:caseId/precedents/:precedentId
 */
export const getCasePrecedentById = async (req, res, next) => {
  try {
    const { caseId, precedentId } = req.params;

    if (!isValidObjectIdString(precedentId)) {
      return res.status(400).json({
        success: false,
        error: {
          code: 'INVALID_ID',
          message: 'Invalid precedent identifier format',
        },
      });
    }

    const precedent = await CasePrecedent.findOne({
      _id: precedentId,
      caseId: req.case._id,
    })
      .populate('judgmentId')
      .populate('relatedIssueId')
      .populate('attachedBy', 'fullName email role')
      .lean();

    if (!precedent) {
      return res.status(404).json({
        success: false,
        error: {
          code: 'PRECEDENT_NOT_FOUND',
          message: 'Case precedent attachment not found in this legal matter',
        },
      });
    }

    return res.status(200).json({
      success: true,
      data: { precedent },
      message: 'Case precedent details retrieved successfully',
    });
  } catch (error) {
    next(error);
  }
};

/**
 * Update an existing case precedent attachment
 * PATCH /api/v1/cases/:caseId/precedents/:precedentId
 */
export const updateCasePrecedent = async (req, res, next) => {
  try {
    const { caseId, precedentId } = req.params;
    const userId = req.user._id;

    if (!isValidObjectIdString(precedentId)) {
      return res.status(400).json({
        success: false,
        error: {
          code: 'INVALID_ID',
          message: 'Invalid precedent identifier format',
        },
      });
    }

    const precedent = await CasePrecedent.findOne({
      _id: precedentId,
      caseId: req.case._id,
    });

    if (!precedent) {
      return res.status(404).json({
        success: false,
        error: {
          code: 'PRECEDENT_NOT_FOUND',
          message: 'Case precedent attachment not found in this legal matter',
        },
      });
    }

    const {
      relevanceRationale,
      relatedIssueId,
      keyParagraphNumbers,
      status,
      precedentTreatment,
    } = req.body;

    // Disallow altering immutable references: caseId, ownerId, judgmentId, attachedBy
    // If client provided them, ignore them or verify they are unchanged

    // 1. Update relevanceRationale if provided
    if (relevanceRationale !== undefined) {
      if (typeof relevanceRationale !== 'string' || relevanceRationale.trim().length < 5) {
        return res.status(400).json({
          success: false,
          error: {
            code: 'VALIDATION_ERROR',
            message: 'Relevance rationale must be at least 5 characters',
          },
        });
      }
      precedent.relevanceRationale = relevanceRationale.trim();
    }

    // 2. Update relatedIssueId if provided
    if (relatedIssueId !== undefined) {
      if (relatedIssueId === null || relatedIssueId === '') {
        precedent.relatedIssueId = null;
      } else {
        if (!isValidObjectIdString(relatedIssueId)) {
          return res.status(400).json({
            success: false,
            error: {
              code: 'INVALID_ID',
              message: 'Invalid relatedIssueId format',
            },
          });
        }
        const issueDoc = await CaseIssue.findById(relatedIssueId);
        if (!issueDoc) {
          return res.status(404).json({
            success: false,
            error: {
              code: 'ISSUE_NOT_FOUND',
              message: 'The referenced case legal issue does not exist',
            },
          });
        }
        if (!issueDoc.caseId.equals(req.case._id)) {
          return res.status(403).json({
            success: false,
            error: {
              code: 'CROSS_CASE_REFERENCE_FORBIDDEN',
              message: 'Cannot link precedent to an issue from a different case',
            },
          });
        }
        precedent.relatedIssueId = issueDoc._id;
      }
    }

    // 3. Update precedentTreatment if provided
    if (precedentTreatment !== undefined) {
      if (!PRECEDENT_TREATMENTS.includes(precedentTreatment)) {
        return res.status(400).json({
          success: false,
          error: {
            code: 'VALIDATION_ERROR',
            message: `Invalid precedent treatment. Must be one of: ${PRECEDENT_TREATMENTS.join(', ')}`,
          },
        });
      }
      precedent.precedentTreatment = precedentTreatment;
    }

    // 4. Update status if provided
    if (status !== undefined) {
      if (!PRECEDENT_STATUSES.includes(status)) {
        return res.status(400).json({
          success: false,
          error: {
            code: 'VALIDATION_ERROR',
            message: `Invalid status. Must be one of: ${PRECEDENT_STATUSES.join(', ')}`,
          },
        });
      }
      precedent.status = status;
    }

    // 5. Update keyParagraphNumbers if provided
    if (keyParagraphNumbers !== undefined) {
      const sanitized = Array.isArray(keyParagraphNumbers)
        ? keyParagraphNumbers.map((n) => parseInt(n, 10)).filter((n) => !isNaN(n) && n >= 0)
        : [];

      if (sanitized.length > 0) {
        const judgment = await Judgment.findById(precedent.judgmentId);
        if (judgment && judgment.authoritativeParagraphs?.length > 0) {
          const availableParaNums = new Set(judgment.authoritativeParagraphs.map((p) => p.paraNumber));
          availableParaNums.add(0);
          const invalidParas = sanitized.filter((pn) => !availableParaNums.has(pn));
          if (invalidParas.length > 0) {
            return res.status(400).json({
              success: false,
              error: {
                code: 'INVALID_PARAGRAPH_REFERENCE',
                message: `Paragraph(s) [${invalidParas.join(', ')}] do not exist in the authoritative metadata of judgment.`,
              },
            });
          }
        }
      }
      precedent.keyParagraphNumbers = sanitized;
    }

    await precedent.save();

    const populated = await CasePrecedent.findById(precedent._id)
      .populate('judgmentId', 'caseName court neutralCitation officialCitation judgmentDate decisionOutcome ratioDecidendi authoritativeParagraphs precedentClassification')
      .populate('relatedIssueId', 'issueTitle issueCategory legalFramework status priority')
      .populate('attachedBy', 'fullName email role');

    // Record Audit Log
    await recordAuditLog({
      req,
      userId,
      action: 'CASE_PRECEDENT_UPDATE',
      resourceType: 'case_precedent',
      resourceId: String(precedent._id),
      metadata: {
        caseId: String(req.case._id),
        treatment: precedent.precedentTreatment,
        status: precedent.status,
      },
    });

    return res.status(200).json({
      success: true,
      data: { precedent: populated },
      message: 'Case precedent updated successfully',
    });
  } catch (error) {
    next(error);
  }
};

/**
 * Soft remove (Archive or Discard) a case precedent
 * DELETE /api/v1/cases/:caseId/precedents/:precedentId
 */
export const deleteCasePrecedent = async (req, res, next) => {
  try {
    const { caseId, precedentId } = req.params;
    const userId = req.user._id;
    const action = (req.query.action || req.body?.action || 'archive').toLowerCase();

    if (!isValidObjectIdString(precedentId)) {
      return res.status(400).json({
        success: false,
        error: {
          code: 'INVALID_ID',
          message: 'Invalid precedent identifier format',
        },
      });
    }

    const precedent = await CasePrecedent.findOne({
      _id: precedentId,
      caseId: req.case._id,
    });

    if (!precedent) {
      return res.status(404).json({
        success: false,
        error: {
          code: 'PRECEDENT_NOT_FOUND',
          message: 'Case precedent attachment not found in this legal matter',
        },
      });
    }

    // Soft delete: sets status to Archived or Discarded
    const newStatus = action === 'discard' ? 'Discarded' : 'Archived';
    precedent.status = newStatus;
    await precedent.save();

    const auditAction = newStatus === 'Discarded' ? 'CASE_PRECEDENT_DISCARD' : 'CASE_PRECEDENT_ARCHIVE';

    await recordAuditLog({
      req,
      userId,
      action: auditAction,
      resourceType: 'case_precedent',
      resourceId: String(precedent._id),
      metadata: {
        caseId: String(req.case._id),
        judgmentId: String(precedent.judgmentId),
        previousStatus: 'Active',
        newStatus,
      },
    });

    return res.status(200).json({
      success: true,
      data: {
        precedentId: precedent._id,
        status: newStatus,
      },
      message: `Case precedent marked as ${newStatus.toLowerCase()} successfully`,
    });
  } catch (error) {
    next(error);
  }
};
