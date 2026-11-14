import mongoose from 'mongoose';
import Document, { ALLOWED_MIME_TYPES } from '../models/Document.js';
import Case from '../models/Case.js';
import CaseMember from '../models/CaseMember.js';
import EvidenceItem from '../models/EvidenceItem.js';
import TimelineEvent from '../models/TimelineEvent.js';
import storageService from '../services/storage.service.js';
import { recordAuditLog } from '../utils/audit.util.js';

/**
 * POST /api/v1/cases/:caseId/documents/upload-intent
 * Register document metadata & request pre-signed S3 upload intent
 */
export const registerUploadIntent = async (req, res) => {
  try {
    const caseDoc = req.case;
    const {
      fileName,
      fileSizeBytes,
      mimeType,
      sha256Hash,
      pageCount = 0,
      status = 'uploaded',
    } = req.body;

    if (!fileName || typeof fileName !== 'string' || !fileName.trim()) {
      return res.status(400).json({
        success: false,
        error: { code: 'VALIDATION_ERROR', message: 'fileName is required' },
      });
    }

    if (!fileSizeBytes || typeof fileSizeBytes !== 'number' || fileSizeBytes <= 0) {
      return res.status(400).json({
        success: false,
        error: { code: 'VALIDATION_ERROR', message: 'Valid fileSizeBytes is required' },
      });
    }

    if (fileSizeBytes > 26214400) {
      return res.status(400).json({
        success: false,
        error: { code: 'FILE_TOO_LARGE', message: 'File size exceeds maximum 25MB limit' },
      });
    }

    if (!mimeType || !ALLOWED_MIME_TYPES.includes(mimeType)) {
      return res.status(400).json({
        success: false,
        error: {
          code: 'UNSUPPORTED_MIME_TYPE',
          message: `Supported formats are PDF (.pdf) and Word (.docx, .doc). Received: ${mimeType}`,
        },
      });
    }

    if (!sha256Hash || !/^[a-fA-F0-9]{64}$/.test(sha256Hash)) {
      return res.status(400).json({
        success: false,
        error: { code: 'INVALID_HASH', message: 'Valid 64-character SHA-256 hash is required' },
      });
    }

    // Generate object storage intent
    const documentId = new mongoose.Types.ObjectId();
    const intent = storageService.generateUploadIntent({
      userId: req.user._id,
      caseId: caseDoc._id,
      documentId,
      fileName: fileName.trim(),
      mimeType,
    });

    // Check duplicate storage key
    const existingDoc = await Document.findOne({ storageKey: intent.storageKey });
    if (existingDoc) {
      return res.status(409).json({
        success: false,
        error: { code: 'DUPLICATE_DOCUMENT', message: 'Document with identical storage key already exists' },
      });
    }

    const doc = await Document.create({
      _id: documentId,
      caseId: caseDoc._id,
      ownerId: req.user._id,
      fileName: fileName.trim(),
      fileSizeBytes,
      mimeType,
      storageKey: intent.storageKey,
      pageCount: Math.max(0, parseInt(pageCount, 10) || 0),
      sha256Hash: sha256Hash.toLowerCase(),
      status: ['uploading', 'uploaded'].includes(status) ? status : 'uploaded',
    });

    // Create timeline milestone
    await TimelineEvent.create({
      caseId: caseDoc._id,
      eventDate: new Date(),
      title: 'Pleading / Exhibit Registered',
      description: `Document '${fileName.trim()}' (${(fileSizeBytes / 1024 / 1024).toFixed(2)} MB) registered to docket.`,
      eventType: 'Pleading Filed',
    });

    // Audit log
    await recordAuditLog({
      req,
      userId: req.user._id,
      action: 'DOCUMENT_REGISTER_METADATA',
      resourceType: 'document',
      resourceId: doc._id.toString(),
      metadata: { fileName: doc.fileName, storageKey: doc.storageKey, caseId: caseDoc._id.toString() },
    });

    return res.status(201).json({
      success: true,
      data: {
        document: doc,
        uploadIntent: {
          uploadUrl: intent.uploadUrl,
          expiresAt: intent.expiresAt,
          fields: intent.fields,
        },
      },
      message: 'Document metadata registered and upload intent initialized',
    });
  } catch (error) {
    console.error('[Register Document Error]', error);
    return res.status(500).json({
      success: false,
      error: { code: 'SERVER_ERROR', message: 'Failed to register document: ' + error.message },
    });
  }
};

/**
 * GET /api/v1/cases/:caseId/documents
 * List all documents associated with an authorized case
 */
export const listDocuments = async (req, res) => {
  try {
    const caseDoc = req.case;

    const documents = await Document.find({ caseId: caseDoc._id })
      .populate('ownerId', 'fullName email')
      .sort({ createdAt: -1 });

    return res.status(200).json({
      success: true,
      data: {
        documents,
      },
      message: 'Case documents retrieved successfully',
    });
  } catch (error) {
    return res.status(500).json({
      success: false,
      error: { code: 'SERVER_ERROR', message: 'Failed to list documents: ' + error.message },
    });
  }
};

/**
 * Helper to check case access for standalone document queries
 */
const verifyDocAccess = async (req, doc) => {
  const userId = req.user._id;

  // Direct case owner
  const caseDoc = await Case.findById(doc.caseId);
  if (!caseDoc) return null;

  if (caseDoc.ownerId.equals(userId) || doc.ownerId.equals(userId)) {
    return { caseDoc, role: 'owner', isOwner: true };
  }

  const membership = await CaseMember.findOne({
    caseId: doc.caseId,
    userId,
    status: 'Accepted',
  });

  if (membership) {
    return { caseDoc, role: membership.role, permissions: membership.permissions, isOwner: false };
  }

  return null;
};

/**
 * GET /api/v1/documents/:docId
 * Retrieve single document metadata
 */
export const getDocumentById = async (req, res) => {
  try {
    const { docId } = req.params;

    if (!mongoose.Types.ObjectId.isValid(docId)) {
      return res.status(400).json({
        success: false,
        error: { code: 'INVALID_ID', message: 'Invalid document ID format' },
      });
    }

    const doc = await Document.findById(docId).populate('ownerId', 'fullName email');
    if (!doc) {
      return res.status(404).json({
        success: false,
        error: { code: 'DOCUMENT_NOT_FOUND', message: 'Document metadata record not found' },
      });
    }

    const access = await verifyDocAccess(req, doc);
    if (!access) {
      return res.status(403).json({
        success: false,
        error: { code: 'FORBIDDEN', message: 'You do not have authorization to view this document' },
      });
    }

    return res.status(200).json({
      success: true,
      data: {
        document: doc,
      },
      message: 'Document metadata retrieved',
    });
  } catch (error) {
    return res.status(500).json({
      success: false,
      error: { code: 'SERVER_ERROR', message: 'Failed to retrieve document: ' + error.message },
    });
  }
};

/**
 * GET /api/v1/documents/:docId/download-url
 * Generate short-lived pre-signed download URL for secure client viewing
 */
export const getDownloadUrl = async (req, res) => {
  try {
    const { docId } = req.params;

    if (!mongoose.Types.ObjectId.isValid(docId)) {
      return res.status(400).json({
        success: false,
        error: { code: 'INVALID_ID', message: 'Invalid document ID format' },
      });
    }

    const doc = await Document.findById(docId);
    if (!doc) {
      return res.status(404).json({
        success: false,
        error: { code: 'DOCUMENT_NOT_FOUND', message: 'Document not found' },
      });
    }

    const access = await verifyDocAccess(req, doc);
    if (!access) {
      return res.status(403).json({
        success: false,
        error: { code: 'FORBIDDEN', message: 'Access denied to download this legal document' },
      });
    }

    const { downloadUrl, expiresAt } = storageService.generateDownloadUrl({
      storageKey: doc.storageKey,
      fileName: doc.fileName,
    });

    await recordAuditLog({
      req,
      userId: req.user._id,
      action: 'DOCUMENT_DOWNLOAD_INTENT',
      resourceType: 'document',
      resourceId: doc._id.toString(),
      metadata: { fileName: doc.fileName },
    });

    return res.status(200).json({
      success: true,
      data: {
        downloadUrl,
        expiresAt,
        fileName: doc.fileName,
        mimeType: doc.mimeType,
      },
      message: 'Secure pre-signed download URL generated (15m validity)',
    });
  } catch (error) {
    return res.status(500).json({
      success: false,
      error: { code: 'SERVER_ERROR', message: 'Failed to generate download URL: ' + error.message },
    });
  }
};

/**
 * DELETE /api/v1/documents/:docId
 * Delete document metadata record
 */
export const deleteDocument = async (req, res) => {
  try {
    const { docId } = req.params;

    if (!mongoose.Types.ObjectId.isValid(docId)) {
      return res.status(400).json({
        success: false,
        error: { code: 'INVALID_ID', message: 'Invalid document ID format' },
      });
    }

    const doc = await Document.findById(docId);
    if (!doc) {
      return res.status(404).json({
        success: false,
        error: { code: 'DOCUMENT_NOT_FOUND', message: 'Document not found' },
      });
    }

    const access = await verifyDocAccess(req, doc);
    if (!access || (!access.isOwner && !access.permissions?.includes('manage_documents'))) {
      return res.status(403).json({
        success: false,
        error: { code: 'FORBIDDEN', message: 'You do not have permission to delete this document' },
      });
    }

    // Unlink any associated evidence items
    await EvidenceItem.updateMany({ documentId: doc._id }, { documentId: null });

    await Document.deleteOne({ _id: doc._id });

    await recordAuditLog({
      req,
      userId: req.user._id,
      action: 'DOCUMENT_DELETE',
      resourceType: 'document',
      resourceId: doc._id.toString(),
      metadata: { fileName: doc.fileName, storageKey: doc.storageKey },
    });

    return res.status(200).json({
      success: true,
      message: 'Document metadata record deleted successfully',
    });
  } catch (error) {
    return res.status(500).json({
      success: false,
      error: { code: 'SERVER_ERROR', message: 'Failed to delete document: ' + error.message },
    });
  }
};
