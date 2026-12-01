import mongoose from 'mongoose';
import EvidenceItem, { EVIDENCE_TYPES, ADMISSIBILITY_STATUSES } from '../models/EvidenceItem.js';
import Document from '../models/Document.js';
import { recordAuditLog } from '../utils/audit.util.js';

/**
 * POST /api/v1/cases/:caseId/evidence
 * Catalog new physical or electronic exhibit
 */
export const createEvidence = async (req, res) => {
  try {
    const caseDoc = req.case;
    const {
      exhibitNumber,
      title,
      evidenceType,
      admissibilityStatus = 'Pending Verification',
      bsaCertificateRequired = false,
      bsaCertificatePresent = false,
      custodyLocation,
      documentId,
    } = req.body;

    if (!exhibitNumber || typeof exhibitNumber !== 'string' || !exhibitNumber.trim()) {
      return res.status(400).json({
        success: false,
        error: { code: 'VALIDATION_ERROR', message: 'exhibitNumber designation is required (e.g. Exhibit P-1)' },
      });
    }

    if (!title || typeof title !== 'string' || !title.trim()) {
      return res.status(400).json({
        success: false,
        error: { code: 'VALIDATION_ERROR', message: 'Exhibit title is required' },
      });
    }

    if (!evidenceType || !EVIDENCE_TYPES.includes(evidenceType)) {
      return res.status(400).json({
        success: false,
        error: {
          code: 'INVALID_EVIDENCE_TYPE',
          message: `Valid evidenceType is required. Allowed: ${EVIDENCE_TYPES.join(', ')}`,
        },
      });
    }

    if (admissibilityStatus && !ADMISSIBILITY_STATUSES.includes(admissibilityStatus)) {
      return res.status(400).json({
        success: false,
        error: {
          code: 'INVALID_ADMISSIBILITY_STATUS',
          message: `Valid admissibilityStatus is required. Allowed: ${ADMISSIBILITY_STATUSES.join(', ')}`,
        },
      });
    }

    // Verify linked document belongs to this case if provided
    let linkedDocument = null;
    if (documentId) {
      if (
        typeof documentId !== 'string' ||
        !/^[a-f\d]{24}$/i.test(documentId) ||
        !mongoose.Types.ObjectId.isValid(documentId)
      ) {
        return res.status(400).json({
          success: false,
          error: { code: 'INVALID_ID', message: 'Invalid linked documentId format' },
        });
      }
      linkedDocument = await Document.findOne({ _id: documentId, caseId: caseDoc._id });
      if (!linkedDocument) {
        return res.status(404).json({
          success: false,
          error: {
            code: 'DOCUMENT_NOT_FOUND',
            message: 'Referenced documentId not found or does not belong to this case',
          },
        });
      }
    }

    const item = await EvidenceItem.create({
      caseId: caseDoc._id,
      documentId: linkedDocument ? linkedDocument._id : null,
      exhibitNumber: exhibitNumber.trim(),
      title: title.trim(),
      evidenceType,
      admissibilityStatus,
      bsaCertificateRequired: Boolean(bsaCertificateRequired),
      bsaCertificatePresent: Boolean(bsaCertificatePresent),
      custodyLocation: custodyLocation ? custodyLocation.trim() : null,
    });

    await recordAuditLog({
      req,
      userId: req.user._id,
      action: 'EVIDENCE_CREATE',
      resourceType: 'evidence_item',
      resourceId: item._id.toString(),
      metadata: { exhibitNumber: item.exhibitNumber, evidenceType: item.evidenceType },
    });

    const populated = await EvidenceItem.findById(item._id).populate(
      'documentId',
      'fileName fileSizeBytes mimeType status'
    );

    return res.status(201).json({
      success: true,
      data: {
        evidence: populated,
      },
      message: 'Evidence exhibit registered successfully',
    });
  } catch (error) {
    console.error('[Create Evidence Error]', error);
    return res.status(500).json({
      success: false,
      error: { code: 'SERVER_ERROR', message: 'Failed to create evidence: ' + error.message },
    });
  }
};

/**
 * GET /api/v1/cases/:caseId/evidence
 * List exhibits and admissibility statuses under Bharatiya Sakshya Adhiniyam
 */
export const listEvidence = async (req, res) => {
  try {
    const caseDoc = req.case;
    const { admissibilityStatus, evidenceType } = req.query;

    const filter = { caseId: caseDoc._id };
    if (admissibilityStatus && admissibilityStatus !== 'All') {
      filter.admissibilityStatus = admissibilityStatus;
    }
    if (evidenceType && evidenceType !== 'All') {
      filter.evidenceType = evidenceType;
    }

    const evidence = await EvidenceItem.find(filter)
      .populate('documentId', 'fileName fileSizeBytes mimeType status')
      .sort({ createdAt: 1 });

    return res.status(200).json({
      success: true,
      data: {
        evidence,
      },
      message: 'Case evidence items retrieved',
    });
  } catch (error) {
    return res.status(500).json({
      success: false,
      error: { code: 'SERVER_ERROR', message: 'Failed to list evidence: ' + error.message },
    });
  }
};

/**
 * GET /api/v1/cases/:caseId/evidence/:evidenceId
 */
export const getEvidenceById = async (req, res) => {
  try {
    const caseDoc = req.case;
    const { evidenceId } = req.params;

    if (!mongoose.Types.ObjectId.isValid(evidenceId)) {
      return res.status(400).json({
        success: false,
        error: { code: 'INVALID_ID', message: 'Invalid evidence ID format' },
      });
    }

    const item = await EvidenceItem.findOne({ _id: evidenceId, caseId: caseDoc._id }).populate(
      'documentId',
      'fileName fileSizeBytes mimeType status'
    );

    if (!item) {
      return res.status(404).json({
        success: false,
        error: { code: 'EVIDENCE_NOT_FOUND', message: 'Evidence exhibit not found' },
      });
    }

    return res.status(200).json({
      success: true,
      data: {
        evidence: item,
      },
      message: 'Evidence details retrieved',
    });
  } catch (error) {
    return res.status(500).json({
      success: false,
      error: { code: 'SERVER_ERROR', message: 'Failed to retrieve evidence: ' + error.message },
    });
  }
};

/**
 * PUT /api/v1/cases/:caseId/evidence/:evidenceId
 */
export const updateEvidence = async (req, res) => {
  try {
    const caseDoc = req.case;
    const { evidenceId } = req.params;
    const {
      exhibitNumber,
      title,
      evidenceType,
      admissibilityStatus,
      bsaCertificateRequired,
      bsaCertificatePresent,
      custodyLocation,
      documentId,
    } = req.body;

    if (!mongoose.Types.ObjectId.isValid(evidenceId)) {
      return res.status(400).json({
        success: false,
        error: { code: 'INVALID_ID', message: 'Invalid evidence ID format' },
      });
    }

    const item = await EvidenceItem.findOne({ _id: evidenceId, caseId: caseDoc._id });
    if (!item) {
      return res.status(404).json({
        success: false,
        error: { code: 'EVIDENCE_NOT_FOUND', message: 'Evidence exhibit not found' },
      });
    }

    if (exhibitNumber !== undefined) item.exhibitNumber = exhibitNumber.trim();
    if (title !== undefined) item.title = title.trim();
    if (evidenceType !== undefined && EVIDENCE_TYPES.includes(evidenceType)) {
      item.evidenceType = evidenceType;
    }
    if (admissibilityStatus !== undefined && ADMISSIBILITY_STATUSES.includes(admissibilityStatus)) {
      item.admissibilityStatus = admissibilityStatus;
    }
    if (bsaCertificateRequired !== undefined) {
      item.bsaCertificateRequired = Boolean(bsaCertificateRequired);
    }
    if (bsaCertificatePresent !== undefined) {
      item.bsaCertificatePresent = Boolean(bsaCertificatePresent);
    }
    if (custodyLocation !== undefined) {
      item.custodyLocation = custodyLocation ? custodyLocation.trim() : null;
    }
    if (documentId !== undefined) {
      if (documentId === null || documentId === '') {
        item.documentId = null;
      } else {
        if (
          typeof documentId !== 'string' ||
          !/^[a-f\d]{24}$/i.test(documentId) ||
          !mongoose.Types.ObjectId.isValid(documentId)
        ) {
          return res.status(400).json({
            success: false,
            error: { code: 'INVALID_ID', message: 'Invalid linked documentId format' },
          });
        }

        const docExists = await Document.findOne({ _id: documentId, caseId: caseDoc._id });
        if (!docExists) {
          return res.status(400).json({
            success: false,
            error: {
              code: 'CROSS_CASE_REFERENCE_FORBIDDEN',
              message: 'Referenced document does not belong to this case',
            },
          });
        }
        item.documentId = docExists._id;
      }
    }

    await item.save();

    await recordAuditLog({
      req,
      userId: req.user._id,
      action: 'EVIDENCE_UPDATE',
      resourceType: 'evidence_item',
      resourceId: item._id.toString(),
      metadata: { admissibilityStatus: item.admissibilityStatus },
    });

    const populated = await EvidenceItem.findById(item._id).populate(
      'documentId',
      'fileName fileSizeBytes mimeType status'
    );

    return res.status(200).json({
      success: true,
      data: {
        evidence: populated,
      },
      message: 'Evidence exhibit updated successfully',
    });
  } catch (error) {
    return res.status(500).json({
      success: false,
      error: { code: 'SERVER_ERROR', message: 'Failed to update evidence: ' + error.message },
    });
  }
};

/**
 * DELETE /api/v1/cases/:caseId/evidence/:evidenceId
 */
export const deleteEvidence = async (req, res) => {
  try {
    const caseDoc = req.case;
    const { evidenceId } = req.params;

    if (!mongoose.Types.ObjectId.isValid(evidenceId)) {
      return res.status(400).json({
        success: false,
        error: { code: 'INVALID_ID', message: 'Invalid evidence ID format' },
      });
    }

    const item = await EvidenceItem.findOne({ _id: evidenceId, caseId: caseDoc._id });
    if (!item) {
      return res.status(404).json({
        success: false,
        error: { code: 'EVIDENCE_NOT_FOUND', message: 'Evidence exhibit not found' },
      });
    }

    await EvidenceItem.deleteOne({ _id: item._id });

    await recordAuditLog({
      req,
      userId: req.user._id,
      action: 'EVIDENCE_DELETE',
      resourceType: 'evidence_item',
      resourceId: item._id.toString(),
      metadata: { exhibitNumber: item.exhibitNumber },
    });

    return res.status(200).json({
      success: true,
      message: 'Evidence exhibit deleted successfully',
    });
  } catch (error) {
    return res.status(500).json({
      success: false,
      error: { code: 'SERVER_ERROR', message: 'Failed to delete evidence: ' + error.message },
    });
  }
};
