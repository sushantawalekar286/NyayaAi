import mongoose from 'mongoose';
import Case, { CASE_TYPES, CASE_STATUSES } from '../models/Case.js';
import CaseMember from '../models/CaseMember.js';
import Document from '../models/Document.js';
import EvidenceItem from '../models/EvidenceItem.js';
import TimelineEvent from '../models/TimelineEvent.js';
import { recordAuditLog } from '../utils/audit.util.js';

/**
 * Generate a unique case reference number if not supplied:
 * Format: NY-{YEAR}-{COURT_PREFIX}-{RANDOM_4_DIGITS}
 */
const generateCaseRefNumber = (court) => {
  const year = new Date().getFullYear();
  const courtPrefix = court ? court.replace(/[^a-zA-Z]/g, '').substring(0, 3).toUpperCase() : 'DEL';
  const randomSeq = Math.floor(1000 + Math.random() * 9000);
  return `NY-${year}-${courtPrefix}-${randomSeq}`;
};

/**
 * POST /api/v1/cases
 * Create a new litigation matter dossier
 */
export const createCase = async (req, res) => {
  try {
    const {
      title,
      court,
      caseType,
      status = 'Active',
      clientName,
      opposingParty,
      judgeName,
      nextHearingDate,
      description,
      caseRefNumber,
    } = req.body;

    // Validate required fields
    if (!title || !title.trim()) {
      return res.status(400).json({
        success: false,
        error: { code: 'VALIDATION_ERROR', message: 'Case title is required' },
      });
    }

    if (!court || !court.trim()) {
      return res.status(400).json({
        success: false,
        error: { code: 'VALIDATION_ERROR', message: 'Court or tribunal name is required' },
      });
    }

    if (!caseType || !CASE_TYPES.includes(caseType)) {
      return res.status(400).json({
        success: false,
        error: {
          code: 'VALIDATION_ERROR',
          message: `Valid caseType is required. Allowed: ${CASE_TYPES.join(', ')}`,
        },
      });
    }

    if (status && !CASE_STATUSES.includes(status)) {
      return res.status(400).json({
        success: false,
        error: {
          code: 'VALIDATION_ERROR',
          message: `Valid status is required. Allowed: ${CASE_STATUSES.join(', ')}`,
        },
      });
    }

    if (!clientName || !clientName.trim()) {
      return res.status(400).json({
        success: false,
        error: { code: 'VALIDATION_ERROR', message: 'Client name is required' },
      });
    }

    if (!opposingParty || !opposingParty.trim()) {
      return res.status(400).json({
        success: false,
        error: { code: 'VALIDATION_ERROR', message: 'Opposing party name is required' },
      });
    }

    // Resolve unique reference number
    const finalRefNumber = caseRefNumber
      ? caseRefNumber.trim().toUpperCase()
      : generateCaseRefNumber(court);

    const existingCase = await Case.findOne({ caseRefNumber: finalRefNumber });
    if (existingCase) {
      return res.status(409).json({
        success: false,
        error: {
          code: 'DUPLICATE_CASE_REF',
          message: `Case reference number '${finalRefNumber}' already exists`,
        },
      });
    }

    // Create case with authenticated owner
    const newCase = await Case.create({
      ownerId: req.user._id,
      caseRefNumber: finalRefNumber,
      title: title.trim(),
      court: court.trim(),
      caseType,
      status,
      clientName: clientName.trim(),
      opposingParty: opposingParty.trim(),
      judgeName: judgeName ? judgeName.trim() : null,
      nextHearingDate: nextHearingDate ? new Date(nextHearingDate) : null,
      description: description ? description.trim() : null,
      isArchived: false,
    });

    // Create initial timeline event
    await TimelineEvent.create({
      caseId: newCase._id,
      eventDate: new Date(),
      title: 'Case Docket Initialized',
      description: `Case dossier created under reference ${finalRefNumber}. Initial status: ${status}.`,
      eventType: 'Notice Issued',
      orderSummary: 'Matter registered on NyayaAI legal platform.',
    });

    // Audit log
    await recordAuditLog({
      req,
      userId: req.user._id,
      action: 'CASE_CREATE',
      resourceType: 'case',
      resourceId: newCase._id.toString(),
      metadata: { caseRefNumber: finalRefNumber, caseType },
    });

    return res.status(201).json({
      success: true,
      data: {
        case: newCase,
      },
      message: 'Case created successfully',
    });
  } catch (error) {
    console.error('[Create Case Error]', error);
    return res.status(500).json({
      success: false,
      error: { code: 'SERVER_ERROR', message: 'Failed to create case: ' + error.message },
    });
  }
};

/**
 * GET /api/v1/cases
 * List cases accessible to the authenticated user (owned or collaborated)
 */
export const listCases = async (req, res) => {
  try {
    const userId = req.user._id;
    const page = Math.max(1, parseInt(req.query.page, 10) || 1);
    const limit = Math.min(100, Math.max(1, parseInt(req.query.limit, 10) || 20));
    const skip = (page - 1) * limit;

    const { status, caseType, search, isArchived } = req.query;

    // Find all cases where user is an accepted member
    const memberships = await CaseMember.find({
      userId,
      status: 'Accepted',
    }).select('caseId');

    const memberCaseIds = memberships.map((m) => m.caseId);

    // Filter query: owned OR member
    const filter = {
      $or: [
        { ownerId: userId },
        { _id: { $in: memberCaseIds } },
      ],
      isArchived: isArchived === 'true',
    };

    if (status && status !== 'All') {
      filter.status = status;
    }

    if (caseType && caseType !== 'All') {
      filter.caseType = caseType;
    }

    if (search && search.trim()) {
      const searchRegex = new RegExp(search.trim(), 'i');
      filter.$and = [
        {
          $or: [
            { title: searchRegex },
            { caseRefNumber: searchRegex },
            { clientName: searchRegex },
            { opposingParty: searchRegex },
            { court: searchRegex },
          ],
        },
      ];
    }

    const [total, cases] = await Promise.all([
      Case.countDocuments(filter),
      Case.find(filter)
        .sort({ updatedAt: -1 })
        .skip(skip)
        .limit(limit)
        .populate('ownerId', 'fullName email role enrollmentNumber'),
    ]);

    return res.status(200).json({
      success: true,
      data: {
        cases,
      },
      meta: {
        page,
        limit,
        total,
        totalPages: Math.ceil(total / limit),
      },
      message: 'Cases retrieved successfully',
    });
  } catch (error) {
    console.error('[List Cases Error]', error);
    return res.status(500).json({
      success: false,
      error: { code: 'SERVER_ERROR', message: 'Failed to retrieve cases: ' + error.message },
    });
  }
};

/**
 * GET /api/v1/cases/:caseId
 * Fetch single case overview, metrics, and member permissions
 */
export const getCaseById = async (req, res) => {
  try {
    // req.case and req.memberRole were populated by verifyCaseAccess middleware
    const caseDoc = req.case;

    const [documentsCount, evidenceCount, membersCount] = await Promise.all([
      Document.countDocuments({ caseId: caseDoc._id }),
      EvidenceItem.countDocuments({ caseId: caseDoc._id }),
      CaseMember.countDocuments({ caseId: caseDoc._id, status: 'Accepted' }),
    ]);

    const populatedCase = await Case.findById(caseDoc._id).populate(
      'ownerId',
      'fullName email role enrollmentNumber'
    );

    return res.status(200).json({
      success: true,
      data: {
        case: populatedCase,
        access: {
          role: req.memberRole,
          permissions: req.permissions || [],
          isOwner: req.memberRole === 'owner',
        },
        stats: {
          documentsCount,
          evidenceCount,
          membersCount: membersCount + 1, // include owner
        },
      },
      message: 'Case details retrieved successfully',
    });
  } catch (error) {
    return res.status(500).json({
      success: false,
      error: { code: 'SERVER_ERROR', message: 'Failed to retrieve case: ' + error.message },
    });
  }
};

/**
 * PUT /api/v1/cases/:caseId
 * Update authorized case attributes
 */
export const updateCase = async (req, res) => {
  try {
    const caseDoc = req.case;
    const {
      title,
      court,
      caseType,
      status,
      clientName,
      opposingParty,
      judgeName,
      nextHearingDate,
      description,
    } = req.body;

    const previousStatus = caseDoc.status;
    const previousHearing = caseDoc.nextHearingDate;

    if (title !== undefined) caseDoc.title = title.trim();
    if (court !== undefined) caseDoc.court = court.trim();
    if (caseType !== undefined && CASE_TYPES.includes(caseType)) caseDoc.caseType = caseType;
    if (status !== undefined && CASE_STATUSES.includes(status)) caseDoc.status = status;
    if (clientName !== undefined) caseDoc.clientName = clientName.trim();
    if (opposingParty !== undefined) caseDoc.opposingParty = opposingParty.trim();
    if (judgeName !== undefined) caseDoc.judgeName = judgeName ? judgeName.trim() : null;
    if (nextHearingDate !== undefined) {
      caseDoc.nextHearingDate = nextHearingDate ? new Date(nextHearingDate) : null;
    }
    if (description !== undefined) {
      caseDoc.description = description ? description.trim() : null;
    }

    await caseDoc.save();

    // Create automatic timeline events if status or hearing changed
    if (status && status !== previousStatus) {
      await TimelineEvent.create({
        caseId: caseDoc._id,
        eventDate: new Date(),
        title: `Status Transition: ${status}`,
        description: `Matter status updated from '${previousStatus}' to '${status}'.`,
        eventType: 'Order Passed',
      });
    }

    if (
      nextHearingDate &&
      String(nextHearingDate) !== String(previousHearing)
    ) {
      await TimelineEvent.create({
        caseId: caseDoc._id,
        eventDate: new Date(nextHearingDate),
        title: 'Court Hearing Listed',
        description: `Hearing scheduled before ${caseDoc.court}.`,
        eventType: 'Hearing',
      });
    }

    await recordAuditLog({
      req,
      userId: req.user._id,
      action: 'CASE_UPDATE',
      resourceType: 'case',
      resourceId: caseDoc._id.toString(),
      metadata: { previousStatus, updatedStatus: caseDoc.status },
    });

    return res.status(200).json({
      success: true,
      data: {
        case: caseDoc,
      },
      message: 'Case updated successfully',
    });
  } catch (error) {
    console.error('[Update Case Error]', error);
    return res.status(500).json({
      success: false,
      error: { code: 'SERVER_ERROR', message: 'Failed to update case: ' + error.message },
    });
  }
};

/**
 * DELETE /api/v1/cases/:caseId
 * Soft delete / Archive case file (Owner only)
 */
export const archiveCase = async (req, res) => {
  try {
    const caseDoc = req.case;

    if (req.memberRole !== 'owner') {
      return res.status(403).json({
        success: false,
        error: {
          code: 'OWNER_ONLY_ACTION',
          message: 'Only the primary case owner can archive this litigation file.',
        },
      });
    }

    caseDoc.isArchived = true;
    await caseDoc.save();

    await recordAuditLog({
      req,
      userId: req.user._id,
      action: 'CASE_ARCHIVE',
      resourceType: 'case',
      resourceId: caseDoc._id.toString(),
    });

    return res.status(200).json({
      success: true,
      message: 'Case file archived successfully',
    });
  } catch (error) {
    return res.status(500).json({
      success: false,
      error: { code: 'SERVER_ERROR', message: 'Failed to archive case: ' + error.message },
    });
  }
};
