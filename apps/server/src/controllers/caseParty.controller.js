import mongoose from 'mongoose';
import CaseParty, { CASE_PARTY_ROLES, CASE_PARTY_ENTITY_TYPES } from '../models/CaseParty.js';
import Document from '../models/Document.js';
import { recordAuditLog } from '../utils/audit.util.js';

const isValidObjectIdString = (value) =>
  typeof value === 'string' &&
  /^[a-f\d]{24}$/i.test(value) &&
  mongoose.Types.ObjectId.isValid(value);

/**
 * GET /api/v1/cases/:caseId/parties
 * List all parties associated with a case with optional filtering.
 */
export const listParties = async (req, res) => {
  const caseDoc = req.case;
  const { role, source, isVerified, search } = req.query;

  try {
    const filter = { caseId: caseDoc._id };

    if (role && CASE_PARTY_ROLES.includes(role)) {
      filter.role = role;
    }

    if (source) {
      filter.source = source;
    }

    if (isVerified !== undefined) {
      filter.isVerified = isVerified === 'true';
    }

    if (search && search.trim()) {
      filter.name = { $regex: search.trim(), $options: 'i' };
    }

    const parties = await CaseParty.find(filter)
      .populate('sourceDocumentId', 'fileName documentCategory')
      .populate('verifiedBy', 'fullName email')
      .sort({ isVerified: 1, createdAt: 1 });

    return res.status(200).json({
      success: true,
      data: {
        parties,
        count: parties.length,
      },
      message: 'Case parties retrieved successfully.',
    });
  } catch (err) {
    console.error('[List Case Parties Error]', err);
    return res.status(500).json({
      success: false,
      error: { code: 'SERVER_ERROR', message: 'Failed to retrieve case parties: ' + err.message },
    });
  }
};

/**
 * POST /api/v1/cases/:caseId/parties
 * Create a new manual / user-entered party.
 */
export const createParty = async (req, res) => {
  const caseDoc = req.case;
  const userId = req.user._id;
  const {
    name,
    role,
    entityType,
    description,
    representedBy,
    contactInfo,
    associatedClaims,
    notes,
  } = req.body;

  if (associatedClaims !== undefined && !Array.isArray(associatedClaims)) {
    return res.status(400).json({
      success: false,
      error: { code: 'VALIDATION_ERROR', message: 'associatedClaims must be an array' },
    });
  }

  const claimsInput = Array.isArray(associatedClaims) ? associatedClaims : [];
  if (
    claimsInput.some(
      (claim) =>
        !claim ||
        typeof claim !== 'object' ||
        (claim.documentId && !isValidObjectIdString(claim.documentId))
    )
  ) {
    return res.status(400).json({
      success: false,
      error: { code: 'INVALID_ID', message: 'Invalid claim document identifier format' },
    });
  }

  if (!name || typeof name !== 'string' || !name.trim()) {
    return res.status(400).json({
      success: false,
      error: { code: 'VALIDATION_ERROR', message: 'Party name is required' },
    });
  }

  if (!role || !CASE_PARTY_ROLES.includes(role)) {
    return res.status(400).json({
      success: false,
      error: {
        code: 'INVALID_ROLE',
        message: `Valid party role is required. Allowed: ${CASE_PARTY_ROLES.join(', ')}`,
      },
    });
  }

  try {
    // Tenancy guard: verify any referenced documents in claims belong to this case
    const claimDocIds = claimsInput
      .map((c) => c.documentId)
      .filter((id) => id && isValidObjectIdString(id));
    if (claimDocIds.length > 0) {
      const matchingDocs = await Document.find({ _id: { $in: claimDocIds }, caseId: caseDoc._id });
      if (matchingDocs.length !== claimDocIds.length) {
        return res.status(400).json({
          success: false,
          error: {
            code: 'CROSS_CASE_REFERENCE_FORBIDDEN',
            message: 'One or more referenced documents in claims do not belong to this legal matter',
          },
        });
      }
    }

    const claims = claimsInput.map((c) => ({
          summary: String(c.summary || '').trim(),
          documentId: c.documentId && isValidObjectIdString(c.documentId)
            ? new mongoose.Types.ObjectId(c.documentId)
            : null,
          pageNumber: c.pageNumber || null,
          isProvenFact: false, // Strict legal rule
        }));

    const party = await CaseParty.create({
      caseId: caseDoc._id,
      ownerId: caseDoc.ownerId, // Invariant: server-assigned owner
      name: name.trim(),
      role,
      entityType: entityType && CASE_PARTY_ENTITY_TYPES.includes(entityType) ? entityType : 'Individual',
      description: description ? description.trim() : null,
      representedBy: representedBy ? representedBy.trim() : null,
      contactInfo: contactInfo || {},
      associatedClaims: claims,
      source: 'manual',
      isVerified: true, // Manual entries are verified by author
      verifiedBy: userId,
      verifiedAt: new Date(),
      isProvenFact: false, // Presumption of innocence
      notes: notes ? notes.trim() : null,
    });

    await recordAuditLog({
      req,
      userId,
      action: 'CASE_PARTY_CREATE',
      resourceType: 'case_party',
      resourceId: party._id.toString(),
      metadata: { name: party.name, role: party.role },
    });

    return res.status(201).json({
      success: true,
      data: { party },
      message: 'Case party created successfully.',
    });
  } catch (err) {
    console.error('[Create Case Party Error]', err);
    return res.status(500).json({
      success: false,
      error: { code: 'SERVER_ERROR', message: 'Failed to create case party: ' + err.message },
    });
  }
};

/**
 * GET /api/v1/cases/:caseId/parties/:partyId
 */
export const getPartyById = async (req, res) => {
  const caseDoc = req.case;
  const { partyId } = req.params;

  if (!mongoose.Types.ObjectId.isValid(partyId)) {
    return res.status(400).json({
      success: false,
      error: { code: 'INVALID_ID', message: 'Invalid party identifier format' },
    });
  }

  try {
    const party = await CaseParty.findById(partyId)
      .populate('sourceDocumentId', 'fileName documentCategory')
      .populate('verifiedBy', 'fullName email');

    if (!party || !party.caseId.equals(caseDoc._id)) {
      return res.status(404).json({
        success: false,
        error: { code: 'PARTY_NOT_FOUND', message: 'Case party not found in this legal matter' },
      });
    }

    return res.status(200).json({
      success: true,
      data: { party },
    });
  } catch (err) {
    return res.status(500).json({
      success: false,
      error: { code: 'SERVER_ERROR', message: err.message },
    });
  }
};

/**
 * PUT /api/v1/cases/:caseId/parties/:partyId
 * Update / correct party details.
 */
export const updateParty = async (req, res) => {
  const caseDoc = req.case;
  const { partyId } = req.params;

  if (!mongoose.Types.ObjectId.isValid(partyId)) {
    return res.status(400).json({
      success: false,
      error: { code: 'INVALID_ID', message: 'Invalid party identifier format' },
    });
  }

  try {
    const party = await CaseParty.findById(partyId);
    if (!party || !party.caseId.equals(caseDoc._id)) {
      return res.status(404).json({
        success: false,
        error: { code: 'PARTY_NOT_FOUND', message: 'Case party not found in this legal matter' },
      });
    }

    const {
      name,
      role,
      entityType,
      description,
      representedBy,
      contactInfo,
      associatedClaims,
      notes,
    } = req.body;

    if (
      associatedClaims !== undefined &&
      associatedClaims !== null &&
      !Array.isArray(associatedClaims)
    ) {
      return res.status(400).json({
        success: false,
        error: { code: 'VALIDATION_ERROR', message: 'associatedClaims must be an array' },
      });
    }

    if (name && name.trim()) party.name = name.trim();
    if (role && CASE_PARTY_ROLES.includes(role)) party.role = role;
    if (entityType && CASE_PARTY_ENTITY_TYPES.includes(entityType)) party.entityType = entityType;
    if (description !== undefined) party.description = description ? description.trim() : null;
    if (representedBy !== undefined) party.representedBy = representedBy ? representedBy.trim() : null;
    if (contactInfo !== undefined) party.contactInfo = contactInfo;
    if (notes !== undefined) party.notes = notes ? notes.trim() : null;

    if (associatedClaims && Array.isArray(associatedClaims)) {
      if (
        associatedClaims.some(
          (claim) =>
            !claim ||
            typeof claim !== 'object' ||
            (claim.documentId && !isValidObjectIdString(claim.documentId))
        )
      ) {
        return res.status(400).json({
          success: false,
          error: { code: 'INVALID_ID', message: 'Invalid claim document identifier format' },
        });
      }

      const claimDocIds = associatedClaims
        .map((c) => c.documentId)
        .filter((id) => id && isValidObjectIdString(id));
      if (claimDocIds.length > 0) {
        const matchingDocs = await Document.find({ _id: { $in: claimDocIds }, caseId: caseDoc._id });
        if (matchingDocs.length !== claimDocIds.length) {
          return res.status(400).json({
            success: false,
            error: {
              code: 'CROSS_CASE_REFERENCE_FORBIDDEN',
              message: 'One or more referenced documents in claims do not belong to this legal matter',
            },
          });
        }
      }
      party.associatedClaims = associatedClaims.map((c) => ({
        summary: String(c.summary || '').trim(),
        documentId: c.documentId && isValidObjectIdString(c.documentId)
          ? new mongoose.Types.ObjectId(c.documentId)
          : null,
        pageNumber: c.pageNumber || null,
        isProvenFact: false, // Invariant: claims remain unproven allegations
      }));
    }

    // Presumption of innocence invariant: do NOT allow isProvenFact override
    party.isProvenFact = false;

    await party.save();

    await recordAuditLog({
      req,
      userId: req.user._id,
      action: party.source === 'ai_extracted' ? 'CASE_PARTY_CORRECTION' : 'CASE_PARTY_UPDATE',
      resourceType: 'case_party',
      resourceId: party._id.toString(),
      metadata: { name: party.name, role: party.role },
    });

    return res.status(200).json({
      success: true,
      data: { party },
      message: 'Case party updated successfully.',
    });
  } catch (err) {
    return res.status(500).json({
      success: false,
      error: { code: 'SERVER_ERROR', message: 'Failed to update case party: ' + err.message },
    });
  }
};

/**
 * DELETE /api/v1/cases/:caseId/parties/:partyId
 * Remove or reject an AI-extracted party.
 */
export const deleteParty = async (req, res) => {
  const caseDoc = req.case;
  const { partyId } = req.params;

  if (!mongoose.Types.ObjectId.isValid(partyId)) {
    return res.status(400).json({
      success: false,
      error: { code: 'INVALID_ID', message: 'Invalid party identifier format' },
    });
  }

  try {
    const party = await CaseParty.findById(partyId);
    if (!party || !party.caseId.equals(caseDoc._id)) {
      return res.status(404).json({
        success: false,
        error: { code: 'PARTY_NOT_FOUND', message: 'Case party not found in this legal matter' },
      });
    }

    await CaseParty.findByIdAndDelete(partyId);

    await recordAuditLog({
      req,
      userId: req.user._id,
      action: party.source === 'ai_extracted' ? 'CASE_PARTY_REJECT' : 'CASE_PARTY_DELETE',
      resourceType: 'case_party',
      resourceId: String(partyId),
      metadata: { deletedName: party.name, source: party.source },
    });

    return res.status(200).json({
      success: true,
      data: { deletedPartyId: partyId },
      message: 'Case party removed successfully.',
    });
  } catch (err) {
    return res.status(500).json({
      success: false,
      error: { code: 'SERVER_ERROR', message: 'Failed to delete case party: ' + err.message },
    });
  }
};

/**
 * POST /api/v1/cases/:caseId/parties/:partyId/verify
 * Confirm and verify an AI-extracted party after human review.
 */
export const verifyParty = async (req, res) => {
  const caseDoc = req.case;
  const userId = req.user._id;
  const { partyId } = req.params;

  if (!mongoose.Types.ObjectId.isValid(partyId)) {
    return res.status(400).json({
      success: false,
      error: { code: 'INVALID_ID', message: 'Invalid party identifier format' },
    });
  }

  try {
    const party = await CaseParty.findById(partyId);
    if (!party || !party.caseId.equals(caseDoc._id)) {
      return res.status(404).json({
        success: false,
        error: { code: 'PARTY_NOT_FOUND', message: 'Case party not found in this legal matter' },
      });
    }

    party.isVerified = true;
    party.verifiedBy = userId;
    party.verifiedAt = new Date();
    // Invariant: Verification never changes an allegation into a proven judicial finding
    party.isProvenFact = false;
    if (Array.isArray(party.associatedClaims)) {
      party.associatedClaims.forEach((c) => {
        c.isProvenFact = false;
      });
    }
    await party.save();

    await recordAuditLog({
      req,
      userId,
      action: 'CASE_PARTY_VERIFY',
      resourceType: 'case_party',
      resourceId: party._id.toString(),
      metadata: { partyName: party.name },
    });

    return res.status(200).json({
      success: true,
      data: { party },
      message: `Party '${party.name}' verified successfully.`,
    });
  } catch (err) {
    return res.status(500).json({
      success: false,
      error: { code: 'SERVER_ERROR', message: 'Failed to verify party: ' + err.message },
    });
  }
};

export default {
  listParties,
  createParty,
  getPartyById,
  updateParty,
  deleteParty,
  verifyParty,
};
