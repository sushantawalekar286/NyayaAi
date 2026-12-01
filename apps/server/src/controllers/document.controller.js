import mongoose from 'mongoose';
import Document, { ALLOWED_MIME_TYPES, DOCUMENT_CATEGORIES } from '../models/Document.js';
import Case from '../models/Case.js';
import CaseMember from '../models/CaseMember.js';
import EvidenceItem from '../models/EvidenceItem.js';
import TimelineEvent from '../models/TimelineEvent.js';
import DocumentComparison from '../models/DocumentComparison.js';
import DocumentChatSession from '../models/DocumentChatSession.js';
import storageService from '../services/storage.service.js';
import { recordAuditLog } from '../utils/audit.util.js';
import { validateFile } from '../utils/fileValidation.js';
import { extractDocumentContent, getOcrStatus, classifyAndExtractDocumentMetadata, summarizeDocumentContent, analyzeFIRContent, analyzeLegalNoticeContent, analyzeContractContent, indexDocumentContent, deleteDocumentVectorIndex } from '../services/ai.service.js';

/**
 * POST /api/v1/documents/upload
 * Secure authenticated legal document upload to private storage
 * Supports standalone citizen uploads (caseId optional) and case-attached uploads
 */
export const uploadDocument = async (req, res) => {
  let storedKey = null;
  try {
    const userId = req.user._id;

    // 1. Extract file buffer & declared metadata
    let fileBuffer = null;
    let fileName = null;
    let declaredMimeType = null;

    if (req.file && req.file.buffer) {
      fileBuffer = req.file.buffer;
      fileName = req.file.originalname;
      declaredMimeType = req.file.mimetype;
    } else if (req.body && (req.body.fileData || req.body.fileBase64 || req.body.contentBase64)) {
      const base64Str = req.body.fileData || req.body.fileBase64 || req.body.contentBase64;
      const cleanBase64 = base64Str.replace(/^data:[^;]+;base64,/, '');
      fileBuffer = Buffer.from(cleanBase64, 'base64');
      fileName = req.body.fileName || req.body.filename;
      declaredMimeType = req.body.mimeType || req.body.mimetype;
    }

    if (!fileBuffer || fileBuffer.length === 0) {
      return res.status(400).json({
        success: false,
        error: { code: 'EMPTY_FILE', message: 'No file content uploaded or file buffer is empty (0 bytes).' },
      });
    }

    fileName = (fileName || 'document.pdf').trim();

    // 2. Comprehensive validation: extension, MIME, magic-bytes, and size
    const validation = validateFile({
      buffer: fileBuffer,
      fileName,
      declaredMimeType,
    });

    if (!validation.valid) {
      return res.status(400).json({
        success: false,
        error: { code: validation.code, message: validation.message },
      });
    }

    // 3. Case permission verification (if caseId is supplied)
    let targetCaseId = null;
    const requestedCaseId = req.body.caseId || req.query.caseId;

    if (requestedCaseId) {
      if (
        typeof requestedCaseId !== 'string' ||
        !/^[a-f\d]{24}$/i.test(requestedCaseId) ||
        !mongoose.Types.ObjectId.isValid(requestedCaseId)
      ) {
        return res.status(400).json({
          success: false,
          error: { code: 'INVALID_CASE_ID', message: 'Provided caseId has invalid ObjectId format' },
        });
      }

      const caseDoc = await Case.findById(requestedCaseId);
      if (!caseDoc) {
        return res.status(404).json({
          success: false,
          error: { code: 'CASE_NOT_FOUND', message: 'Referenced case matter not found' },
        });
      }

      // Uploading into a case requires management permission, not read-only access.
      const isOwner = caseDoc.ownerId.equals(userId);
      let hasMemberAccess = false;

      if (!isOwner) {
        const membership = await CaseMember.findOne({
          caseId: caseDoc._id,
          userId,
          status: 'Accepted',
        });
        if (membership?.permissions?.includes('manage_documents')) {
          hasMemberAccess = true;
        }
      }

      if (!isOwner && !hasMemberAccess) {
        return res.status(403).json({
          success: false,
          error: {
            code: 'UNAUTHORIZED_CASE_ACCESS',
            message: 'You do not have permission to upload documents to this case matter',
          },
        });
      }

      targetCaseId = caseDoc._id;
    }

    // 4. Document category normalization
    let category = 'OTHER';
    const rawCategory = (req.body.documentCategory || req.body.category || '').toUpperCase().trim();
    if (DOCUMENT_CATEGORIES.includes(rawCategory)) {
      category = rawCategory;
    }

    // 5. Duplicate upload check for this user
    const existingDoc = await Document.findOne({
      ownerId: userId,
      sha256Hash: validation.sha256Hash,
    });

    if (existingDoc) {
      return res.status(409).json({
        success: false,
        error: {
          code: 'DUPLICATE_DOCUMENT',
          message: `A document with identical SHA-256 hash already exists in your workspace (${existingDoc.fileName}).`,
        },
        data: {
          existingDocumentId: existingDoc._id,
        },
      });
    }

    // 6. Generate secure random storage key
    const documentId = new mongoose.Types.ObjectId();
    const storageKey = storageService.buildStorageKey({
      userId,
      caseId: targetCaseId,
      documentId,
      fileName: validation.fileName,
    });
    storedKey = storageKey;

    // 7. Persist file to private storage
    await storageService.saveFile({
      storageKey,
      buffer: fileBuffer,
    });

    // 8. Persist document metadata in MongoDB
    let doc;
    try {
      doc = await Document.create({
        _id: documentId,
        caseId: targetCaseId,
        ownerId: userId, // Always server-enforced, never from req.body
        fileName: validation.fileName,
        fileSizeBytes: validation.fileSizeBytes,
        mimeType: validation.mimeType,
        documentCategory: category,
        storageKey,
        sha256Hash: validation.sha256Hash,
        pageCount: 0,
        paragraphCount: 0,
        extractedTextLength: 0,
        isScanned: false,
        ocrStatus: 'NOT_REQUIRED',
        status: 'uploaded',
        processingProgress: 0,
      });
    } catch (dbErr) {
      // Rollback file from storage if DB persistence fails
      try {
        await storageService.deleteFile({ storageKey });
      } catch (cleanupErr) {
        console.warn('[Storage Cleanup Failed]:', cleanupErr.message);
      }

      // Handle MongoDB duplicate key error (code 11000) from compound unique index { ownerId, sha256Hash }
      const isDuplicateKeyError = dbErr.code === 11000 || (dbErr.name === 'MongoServerError' && dbErr.code === 11000);
      if (isDuplicateKeyError) {
        const conflictingDoc = await Document.findOne({
          ownerId: userId,
          sha256Hash: validation.sha256Hash,
        });

        return res.status(409).json({
          success: false,
          error: {
            code: 'DUPLICATE_DOCUMENT',
            message: `A document with identical SHA-256 hash already exists in your workspace${conflictingDoc ? ` (${conflictingDoc.fileName})` : ''}.`,
          },
          data: conflictingDoc ? { existingDocumentId: conflictingDoc._id } : {},
        });
      }

      throw dbErr;
    }

    // If attached to a case, record timeline event
    if (targetCaseId) {
      try {
        await TimelineEvent.create({
          caseId: targetCaseId,
          eventDate: new Date(),
          title: 'Document Uploaded',
          description: `Document '${doc.fileName}' (${(doc.fileSizeBytes / 1024 / 1024).toFixed(2)} MB) uploaded to matter.`,
          eventType: 'Pleading Filed',
        });
      } catch (timelineErr) {
        console.warn('[Timeline Event Creation Failed]:', timelineErr.message);
      }
    }

    // Audit log
    await recordAuditLog({
      req,
      userId,
      action: 'DOCUMENT_UPLOAD',
      resourceType: 'document',
      resourceId: doc._id.toString(),
      metadata: {
        fileName: doc.fileName,
        fileSizeBytes: doc.fileSizeBytes,
        mimeType: doc.mimeType,
        documentCategory: doc.documentCategory,
        caseId: targetCaseId ? targetCaseId.toString() : null,
      },
    });

    return res.status(201).json({
      success: true,
      data: {
        document: {
          _id: doc._id,
          fileName: doc.fileName,
          fileSizeBytes: doc.fileSizeBytes,
          mimeType: doc.mimeType,
          documentCategory: doc.documentCategory,
          caseId: doc.caseId,
          ownerId: doc.ownerId,
          status: doc.status,
          pageCount: doc.pageCount,
          sha256Hash: doc.sha256Hash,
          createdAt: doc.createdAt,
        },
      },
      message: 'Legal document uploaded and stored securely in private storage',
    });
  } catch (error) {
    if (storedKey) {
      try {
        await storageService.deleteFile({ storageKey: storedKey });
      } catch (cleanupErr) {
        console.warn('[Storage Cleanup Failed]:', cleanupErr.message);
      }
    }
    console.error('[Document Upload Error]:', error);
    return res.status(500).json({
      success: false,
      error: { code: 'SERVER_ERROR', message: 'Failed to process document upload: ' + error.message },
    });
  }
};

/**
 * GET /api/v1/documents
 * List all documents owned by the authenticated user
 */
export const listUserDocuments = async (req, res) => {
  try {
    const userId = req.user._id;
    const { category, status, caseId, page = 1, limit = 20 } = req.query;

    const filter = { ownerId: userId };
    if (category) {
      filter.documentCategory = String(category).toUpperCase();
    }
    if (status) {
      filter.status = String(status).toLowerCase();
    }
    if (caseId) {
      if (
        typeof caseId !== 'string' ||
        !/^[a-f\d]{24}$/i.test(caseId) ||
        !mongoose.Types.ObjectId.isValid(caseId)
      ) {
        return res.status(400).json({
          success: false,
          error: { code: 'INVALID_ID', message: 'Invalid case identifier format' },
        });
      }
      filter.caseId = caseId;
    }

    const pageNum = Math.max(1, parseInt(page, 10) || 1);
    const limitNum = Math.min(100, Math.max(1, parseInt(limit, 10) || 20));
    const skip = (pageNum - 1) * limitNum;

    const [documents, total] = await Promise.all([
      Document.find(filter)
        .sort({ createdAt: -1 })
        .skip(skip)
        .limit(limitNum)
        .populate('caseId', 'title caseNumber status'),
      Document.countDocuments(filter),
    ]);

    return res.status(200).json({
      success: true,
      data: {
        documents,
        total,
        page: pageNum,
        limit: limitNum,
        totalPages: Math.ceil(total / limitNum) || 1,
      },
      message: 'User documents retrieved successfully',
    });
  } catch (error) {
    return res.status(500).json({
      success: false,
      error: { code: 'SERVER_ERROR', message: 'Failed to list documents: ' + error.message },
    });
  }
};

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
 * Helper to check case access for standalone or case-attached document queries
 */
export const verifyDocAccess = async (req, doc) => {
  const userId = req.user._id;

  // Direct owner of the document
  if (doc.ownerId && doc.ownerId.equals(userId)) {
    return { role: 'owner', isOwner: true };
  }

  // If attached to a case matter, check case ownership and membership
  if (doc.caseId) {
    const caseDoc = await Case.findById(doc.caseId);
    if (!caseDoc) return null;

    if (caseDoc.ownerId.equals(userId)) {
      return { caseDoc, role: 'owner', isOwner: true };
    }

    const membership = await CaseMember.findOne({
      caseId: doc.caseId,
      userId,
      status: 'Accepted',
    });

    if (
      membership &&
      Array.isArray(membership.permissions) &&
      membership.permissions.includes('view_documents')
    ) {
      return { caseDoc, role: membership.role, permissions: membership.permissions, isOwner: false };
    }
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

    const doc = await Document.findById(docId)
      .populate('ownerId', 'fullName email')
      .populate('caseId', 'title caseNumber');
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
 * GET /api/v1/documents/:docId/download
 * Download raw binary file from private storage
 */
export const downloadDocument = async (req, res) => {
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

    let fileBuffer;
    try {
      fileBuffer = await storageService.readFile({ storageKey: doc.storageKey });
    } catch (err) {
      return res.status(404).json({
        success: false,
        error: { code: 'FILE_NOT_FOUND', message: 'Document file not found in private storage' },
      });
    }

    await recordAuditLog({
      req,
      userId: req.user._id,
      action: 'DOCUMENT_DOWNLOAD',
      resourceType: 'document',
      resourceId: doc._id.toString(),
      metadata: { fileName: doc.fileName },
    });

    res.setHeader('Content-Type', doc.mimeType);
    res.setHeader('Content-Disposition', `attachment; filename="${encodeURIComponent(doc.fileName)}"`);
    res.setHeader('Content-Length', fileBuffer.length);
    return res.status(200).send(fileBuffer);
  } catch (error) {
    return res.status(500).json({
      success: false,
      error: { code: 'SERVER_ERROR', message: 'Failed to download document: ' + error.message },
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
 * Delete document metadata record and private storage file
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

    // Clean up private storage file & extraction artifact
    if (doc.storageKey) {
      try {
        await storageService.deleteFile({ storageKey: doc.storageKey });
      } catch (storageErr) {
        console.warn('[Storage Delete Warning]:', storageErr.message);
      }
      try {
        await storageService.deleteFile({ storageKey: `${doc.storageKey}.extraction.json` });
      } catch {
        // Extraction file may not exist
      }
      try {
        await storageService.deleteFile({ storageKey: `${doc.storageKey}.intelligence.json` });
      } catch {
        // Intelligence file may not exist
      }
      try {
        await storageService.deleteFile({ storageKey: `${doc.storageKey}.summary.json` });
      } catch {
        // Summary file may not exist
      }
      try {
        await storageService.deleteFile({ storageKey: `${doc.storageKey}.fir-analysis.json` });
      } catch {
        // FIR analysis file may not exist
      }
      try {
        await storageService.deleteFile({ storageKey: `${doc.storageKey}.legal-notice-analysis.json` });
      } catch {
        // Legal notice analysis file may not exist
      }
      try {
        await storageService.deleteFile({ storageKey: `${doc.storageKey}.contract-analysis.json` });
      } catch {
        // Contract analysis file may not exist
      }
    }

    // Clean up vector index points from Qdrant
    try {
      await deleteDocumentVectorIndex({
        documentId: doc._id,
        ownerUserId: doc.ownerId,
      });
    } catch (idxErr) {
      console.warn('[Vector Index Delete Warning]:', idxErr.message);
    }

    // Mark any comparisons referencing this document as partial
    try {
      await DocumentComparison.updateMany(
        { documentIds: doc._id, status: 'completed' },
        { status: 'partial', lastError: 'One or more source documents were deleted' }
      );
    } catch {
      // Non-blocking
    }

    // Unlink deleted document from chat sessions
    try {
      await DocumentChatSession.updateMany(
        { documentIds: doc._id },
        { $pull: { documentIds: doc._id } }
      );
    } catch {
      // Non-blocking
    }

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
      message: 'Document metadata record and private storage file deleted successfully',
    });
  } catch (error) {
    return res.status(500).json({
      success: false,
      error: { code: 'SERVER_ERROR', message: 'Failed to delete document: ' + error.message },
    });
  }
};

/**
 * POST /api/v1/documents/:docId/process
 * Triggers multi-format extraction and paragraph segmentation pipeline
 * (Phase 8 Step 4)
 */
export const processDocument = async (req, res) => {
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
        error: { code: 'FORBIDDEN', message: 'You do not have authorization to process this document' },
      });
    }

    // Idempotent processing check: If currently processing, reject concurrent attempts with 409
    if (doc.status === 'processing') {
      return res.status(409).json({
        success: false,
        error: {
          code: 'DOCUMENT_ALREADY_PROCESSING',
          message: 'Document is currently being processed by the extraction pipeline',
        },
      });
    }

    // Set status to processing & initialize progress
    doc.status = 'processing';
    doc.processingProgress = 10;
    doc.errorMessage = null;
    await doc.save();

    // Read stored file from private storage
    let fileBuffer;
    try {
      fileBuffer = await storageService.readFile({ storageKey: doc.storageKey });
    } catch (storageErr) {
      doc.status = 'failed';
      doc.processingProgress = 0;
      doc.errorMessage = 'Document binary file missing from private storage: ' + storageErr.message;
      await doc.save();
      return res.status(500).json({
        success: false,
        error: { code: 'FILE_NOT_FOUND', message: 'Document binary file missing from private storage' },
      });
    }

    // Invoke AI extraction service
    let extractionResult;
    try {
      extractionResult = await extractDocumentContent({
        documentId: doc._id,
        fileName: doc.fileName,
        mimeType: doc.mimeType,
        fileBuffer,
      });
    } catch (aiErr) {
      doc.status = 'failed';
      doc.processingProgress = 0;
      doc.errorMessage = aiErr.message || 'AI document extraction service failed';
      await doc.save();

      const statusCode = aiErr.statusCode || 503;
      return res.status(statusCode).json({
        success: false,
        error: {
          code: 'EXTRACTION_SERVICE_ERROR',
          message: aiErr.message || 'AI document extraction service failed',
        },
      });
    }

    // Handle extraction outcome
    if (!extractionResult.success) {
      const errCode = extractionResult.error?.code || 'EXTRACTION_FAILED';
      const errMsg = extractionResult.error?.message || 'Document text extraction failed';
      const ocrStatus =
        extractionResult.extraction?.ocrStatus ||
        (errCode === 'OCR_ENGINE_NOT_CONFIGURED'
          ? 'OCR_ENGINE_NOT_CONFIGURED'
          : errCode === 'UNSUPPORTED_EXTRACTION_FORMAT'
          ? 'UNSUPPORTED_EXTRACTION_FORMAT'
          : 'FAILED');

      doc.status = 'failed';
      doc.ocrStatus = ocrStatus;
      doc.isScanned =
        extractionResult.extraction?.documentType === 'SCANNED' || errCode === 'OCR_ENGINE_NOT_CONFIGURED';
      doc.errorMessage = errMsg;
      doc.processingProgress = 0;
      if (extractionResult.extraction?.pageCount) {
        doc.pageCount = extractionResult.extraction.pageCount;
      }
      await doc.save();

      // Persist failed extraction details for inspection
      try {
        const extractionKey = `${doc.storageKey}.extraction.json`;
        await storageService.saveFile({
          storageKey: extractionKey,
          buffer: Buffer.from(JSON.stringify(extractionResult.extraction || {})),
        });
      } catch (err) {
        console.warn('[Extraction Save Warning]:', err.message);
      }

      return res.status(422).json({
        success: false,
        error: {
          code: errCode,
          message: errMsg,
          ocrStatus: doc.ocrStatus,
        },
        data: {
          documentId: doc._id,
          status: 'failed',
          ocrStatus: doc.ocrStatus,
          isScanned: doc.isScanned,
          pageCount: doc.pageCount,
        },
      });
    }

    // Successful extraction: update MongoDB document record
    const ext = extractionResult.extraction;
    doc.pageCount = ext.pageCount || doc.pageCount || 1;
    doc.paragraphCount = ext.paragraphCount || 0;
    doc.extractedTextLength = ext.extractedTextLength || 0;
    doc.isScanned = ext.documentType === 'SCANNED';
    doc.ocrStatus = ext.ocrStatus || 'NOT_REQUIRED';
    doc.processingProgress = 100;
    doc.status = 'analyzed';
    doc.errorMessage = null;
    await doc.save();

    // Persist full extraction payload (pages, paragraphs, tables, segments) in private object storage
    const extractionKey = `${doc.storageKey}.extraction.json`;
    await storageService.saveFile({
      storageKey: extractionKey,
      buffer: Buffer.from(JSON.stringify(ext)),
    });

    // Audit log
    await recordAuditLog({
      req,
      userId: req.user._id,
      action: 'DOCUMENT_PROCESS',
      resourceType: 'document',
      resourceId: doc._id.toString(),
      metadata: {
        fileName: doc.fileName,
        format: ext.format,
        pageCount: doc.pageCount,
        paragraphCount: doc.paragraphCount,
        tableCount: ext.tableCount || 0,
        segmentCount: ext.segmentCount || 0,
        extractedTextLength: doc.extractedTextLength,
        ocrStatus: doc.ocrStatus,
      },
    });

    return res.status(200).json({
      success: true,
      data: {
        documentId: doc._id,
        status: doc.status,
        format: ext.format,
        pageCount: doc.pageCount,
        paragraphCount: doc.paragraphCount,
        tableCount: ext.tableCount || 0,
        extractedTextLength: doc.extractedTextLength,
        segmentCount: ext.segmentCount || 0,
        isScanned: doc.isScanned,
        ocrStatus: doc.ocrStatus,
        processingDurationMs: ext.processingDurationMs || 0,
      },
      message: 'Document processed and text extracted successfully',
    });
  } catch (error) {
    console.error('[Document Processing Error]:', error);
    return res.status(500).json({
      success: false,
      error: { code: 'SERVER_ERROR', message: 'Failed to process document: ' + error.message },
    });
  }
};

/**
 * GET /api/v1/documents/:docId/processing-status
 * Retrieve live extraction and processing status
 * (Phase 8 Step 4)
 */
export const getProcessingStatus = async (req, res) => {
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
        error: { code: 'FORBIDDEN', message: 'You do not have authorization to view this document status' },
      });
    }

    return res.status(200).json({
      success: true,
      data: {
        documentId: doc._id,
        fileName: doc.fileName,
        status: doc.status,
        processingProgress: doc.processingProgress,
        isScanned: doc.isScanned,
        ocrStatus: doc.ocrStatus,
        pageCount: doc.pageCount,
        paragraphCount: doc.paragraphCount,
        extractedTextLength: doc.extractedTextLength,
        errorMessage: doc.errorMessage,
        updatedAt: doc.updatedAt,
      },
      message: 'Document processing status retrieved',
    });
  } catch (error) {
    return res.status(500).json({
      success: false,
      error: { code: 'SERVER_ERROR', message: 'Failed to retrieve processing status: ' + error.message },
    });
  }
};

/**
 * GET /api/v1/documents/:docId/extraction
 * Retrieve full extraction metadata, segmented paragraphs, and tables
 * (Phase 8 Step 4)
 */
export const getExtractionMetadata = async (req, res) => {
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
        error: { code: 'FORBIDDEN', message: 'You do not have authorization to view this document extraction' },
      });
    }

    if (doc.status === 'processing') {
      return res.status(409).json({
        success: false,
        error: { code: 'DOCUMENT_PROCESSING', message: 'Document extraction is still in progress' },
      });
    }

    const extractionKey = `${doc.storageKey}.extraction.json`;
    let extractionData = null;
    try {
      const buffer = await storageService.readFile({ storageKey: extractionKey });
      extractionData = JSON.parse(buffer.toString('utf-8'));
    } catch {
      // File not found in storage
    }

    if (!extractionData) {
      return res.status(404).json({
        success: false,
        error: {
          code: 'EXTRACTION_NOT_FOUND',
          message: 'Document has not been processed yet or extraction data is unavailable',
        },
      });
    }

    return res.status(200).json({
      success: true,
      data: {
        documentId: doc._id,
        fileName: doc.fileName,
        format: extractionData.format,
        pageCount: doc.pageCount,
        paragraphCount: doc.paragraphCount,
        tableCount: extractionData.tableCount || 0,
        extractedTextLength: doc.extractedTextLength,
        segmentCount: extractionData.segmentCount || (extractionData.segments ? extractionData.segments.length : 0),
        isScanned: doc.isScanned,
        ocrStatus: doc.ocrStatus,
        status: doc.status,
        pages: extractionData.pages || [],
        paragraphs: extractionData.paragraphs || [],
        tables: extractionData.tables || [],
        segments: extractionData.segments || [],
      },
      message: 'Document extraction retrieved successfully',
    });
  } catch (error) {
    return res.status(500).json({
      success: false,
      error: { code: 'SERVER_ERROR', message: 'Failed to retrieve extraction: ' + error.message },
    });
  }
};

/**
 * GET /api/v1/documents/ocr-status
 * Retrieve environment OCR engine availability
 * (Phase 8 Step 4)
 */
export const getOcrCapabilities = async (req, res) => {
  try {
    const status = await getOcrStatus();
    return res.status(200).json({
      success: true,
      data: status,
      message: 'OCR engine capability status retrieved',
    });
  } catch (error) {
    return res.status(503).json({
      success: false,
      error: { code: 'OCR_SERVICE_UNAVAILABLE', message: error.message },
    });
  }
};

/**
 * POST /api/v1/documents/:docId/classify
 * Classifies document and extracts structured legal metadata with field provenance
 * (Phase 8 Step 5)
 */
export const classifyDocument = async (req, res) => {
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
        error: { code: 'FORBIDDEN', message: 'You do not have authorization to classify this document' },
      });
    }

    // Ensure document has already been extracted in Step 4
    const extractionKey = `${doc.storageKey}.extraction.json`;
    let extractionData = null;
    try {
      const buffer = await storageService.readFile({ storageKey: extractionKey });
      extractionData = JSON.parse(buffer.toString('utf-8'));
    } catch {
      // File not found in storage
    }

    if (!extractionData) {
      return res.status(400).json({
        success: false,
        error: {
          code: 'DOCUMENT_NOT_EXTRACTED',
          message: 'Document must be processed and extracted before classification and metadata extraction',
        },
      });
    }

    // Call internal Python AI service for deterministic classification & metadata extraction
    const intelligence = await classifyAndExtractDocumentMetadata({
      documentId: doc._id.toString(),
      fileName: doc.fileName,
      format: extractionData.format || 'PDF',
      pages: extractionData.pages || [],
      paragraphs: extractionData.paragraphs || [],
      tables: extractionData.tables || [],
      options: req.body?.options || {},
    });

    // Persist full intelligence artifact in private object storage
    const intelligenceKey = `${doc.storageKey}.intelligence.json`;
    await storageService.saveFile({
      storageKey: intelligenceKey,
      buffer: Buffer.from(JSON.stringify(intelligence)),
    });

    // Update MongoDB document model with lightweight summary
    const cls = intelligence.classification || {};
    doc.documentIntelligence = {
      status: 'COMPLETED',
      documentType: cls.documentType || 'UNKNOWN',
      documentCategory: cls.documentCategory || 'UNKNOWN',
      subcategory: cls.subcategory || null,
      confidence: cls.confidence || 0,
      classificationStatus: cls.status || 'CLASSIFIED',
      classifiedAt: new Date(),
      hasMetadata: !!(intelligence.commonMetadata && Object.keys(intelligence.commonMetadata).length > 0),
      hasLegalReferences: !!(intelligence.legalReferences && intelligence.legalReferences.length > 0),
    };

    // Auto-update documentCategory if classification confidence >= 0.70 and maps cleanly to DOCUMENT_CATEGORIES
    const typeToCategoryMap = {
      FIR: 'FIR',
      LEGAL_NOTICE: 'LEGAL_NOTICE',
      NOTICE_REPLY: 'LEGAL_NOTICE',
      DEMAND_NOTICE: 'LEGAL_NOTICE',
      EMPLOYMENT_AGREEMENT: 'CONTRACT',
      RENTAL_AGREEMENT: 'CONTRACT',
      LEASE_AGREEMENT: 'CONTRACT',
      GENERAL_CONTRACT: 'CONTRACT',
      NON_DISCLOSURE_AGREEMENT: 'CONTRACT',
      AFFIDAVIT: 'AFFIDAVIT',
      CIVIL_JUDGMENT: 'JUDGMENT',
      CRIMINAL_JUDGMENT: 'JUDGMENT',
      CIVIL_ORDER: 'COURT_ORDER',
      CRIMINAL_ORDER: 'COURT_ORDER',
      BAIL_ORDER: 'COURT_ORDER',
    };
    const mappedCategory = typeToCategoryMap[cls.documentType];
    if (mappedCategory && DOCUMENT_CATEGORIES.includes(mappedCategory) && (cls.confidence || 0) >= 0.70) {
      doc.documentCategory = mappedCategory;
    }

    if (doc.status === 'processing' || doc.status === 'uploaded') {
      doc.status = 'analyzed';
    }

    await doc.save();

    await recordAuditLog({
      req,
      userId: req.user._id,
      action: 'DOCUMENT_CLASSIFY',
      resourceType: 'document',
      resourceId: doc._id.toString(),
      metadata: {
        fileName: doc.fileName,
        documentType: cls.documentType,
        documentCategory: cls.documentCategory,
        confidence: cls.confidence,
        status: cls.status,
      },
    });

    return res.status(200).json({
      success: true,
      data: {
        documentId: doc._id,
        classification: intelligence.classification,
        commonMetadata: intelligence.commonMetadata,
        categoryMetadata: intelligence.categoryMetadata,
        legalReferences: intelligence.legalReferences,
        documentCategory: doc.documentCategory,
        processedAt: intelligence.processedAt,
      },
      message: 'Document classified and metadata extracted successfully',
    });
  } catch (error) {
    console.error('[Document Classification Error]:', error);
    return res.status(500).json({
      success: false,
      error: { code: 'SERVER_ERROR', message: 'Failed to classify document: ' + error.message },
    });
  }
};

/**
 * GET /api/v1/documents/:docId/classification
 * Retrieve document classification results and categories
 * (Phase 8 Step 5)
 */
export const getDocumentClassification = async (req, res) => {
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
        error: { code: 'FORBIDDEN', message: 'You do not have authorization to view this document classification' },
      });
    }

    if (!doc.documentIntelligence || doc.documentIntelligence.status !== 'COMPLETED') {
      return res.status(404).json({
        success: false,
        error: {
          code: 'CLASSIFICATION_NOT_FOUND',
          message: 'Document classification has not been performed yet',
        },
      });
    }

    return res.status(200).json({
      success: true,
      data: {
        documentId: doc._id,
        classification: doc.documentIntelligence,
        documentCategory: doc.documentCategory,
      },
      message: 'Document classification retrieved successfully',
    });
  } catch (error) {
    return res.status(500).json({
      success: false,
      error: { code: 'SERVER_ERROR', message: 'Failed to retrieve classification: ' + error.message },
    });
  }
};

/**
 * GET /api/v1/documents/:docId/metadata
 * Retrieve full extracted metadata, category attributes, legal references, and provenance
 * (Phase 8 Step 5)
 */
export const getDocumentMetadata = async (req, res) => {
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
        error: { code: 'FORBIDDEN', message: 'You do not have authorization to view this document metadata' },
      });
    }

    const intelligenceKey = `${doc.storageKey}.intelligence.json`;
    let intelligenceData = null;
    try {
      const buffer = await storageService.readFile({ storageKey: intelligenceKey });
      intelligenceData = JSON.parse(buffer.toString('utf-8'));
    } catch {
      // File not found in storage
    }

    if (!intelligenceData) {
      return res.status(404).json({
        success: false,
        error: {
          code: 'METADATA_NOT_FOUND',
          message: 'Document metadata has not been extracted yet or is unavailable',
        },
      });
    }

    return res.status(200).json({
      success: true,
      data: {
        documentId: doc._id,
        fileName: doc.fileName,
        documentCategory: doc.documentCategory,
        classification: intelligenceData.classification,
        commonMetadata: intelligenceData.commonMetadata || {},
        categoryMetadata: intelligenceData.categoryMetadata || {},
        legalReferences: intelligenceData.legalReferences || [],
        processedAt: intelligenceData.processedAt,
        processingDurationMs: intelligenceData.processingDurationMs || 0,
      },
      message: 'Document metadata retrieved successfully',
    });
  } catch (error) {
    return res.status(500).json({
      success: false,
      error: { code: 'SERVER_ERROR', message: 'Failed to retrieve metadata: ' + error.message },
    });
  }
};

/**
 * POST /api/v1/documents/:docId/summarize
 * Generates structured AI summary and legal understanding artifact using Gemini
 * (Phase 8 Step 6)
 */
export const summarizeDocument = async (req, res) => {
  let doc = null;
  try {
    const { docId } = req.params;

    if (!mongoose.Types.ObjectId.isValid(docId)) {
      return res.status(400).json({
        success: false,
        error: { code: 'INVALID_ID', message: 'Invalid document ID format' },
      });
    }

    doc = await Document.findById(docId);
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
        error: { code: 'FORBIDDEN', message: 'You do not have authorization to summarize this document' },
      });
    }

    // 1. Precondition: extraction artifact must exist
    const extractionKey = `${doc.storageKey}.extraction.json`;
    let extractionData = null;
    try {
      const buffer = await storageService.readFile({ storageKey: extractionKey });
      extractionData = JSON.parse(buffer.toString('utf-8'));
    } catch {
      // File not found
    }

    if (!extractionData) {
      return res.status(400).json({
        success: false,
        error: {
          code: 'DOCUMENT_NOT_EXTRACTED',
          message: 'Document must be processed and text extracted before summarization',
        },
      });
    }

    // 2. Precondition: Scanned PDF without OCR
    if (doc.isScanned && doc.ocrStatus !== 'COMPLETED') {
      return res.status(422).json({
        success: false,
        error: {
          code: 'OCR_REQUIRED_FOR_SUMMARY',
          message: 'Document is scanned and requires OCR transcription before AI summarization can be performed',
        },
      });
    }

    // 3. Precondition: Concurrency guard
    if (doc.documentSummary && doc.documentSummary.status === 'processing') {
      return res.status(409).json({
        success: false,
        error: {
          code: 'SUMMARY_ALREADY_PROCESSING',
          message: 'Document summarization is already currently in progress',
        },
      });
    }

    // Set status to processing
    if (!doc.documentSummary) {
      doc.documentSummary = {};
    }
    doc.documentSummary.status = 'processing';
    doc.documentSummary.generatedAt = new Date();
    await doc.save();

    // Read optional Step 5 intelligence artifact if available
    const intelligenceKey = `${doc.storageKey}.intelligence.json`;
    let intelligenceData = null;
    try {
      const intelBuffer = await storageService.readFile({ storageKey: intelligenceKey });
      intelligenceData = JSON.parse(intelBuffer.toString('utf-8'));
    } catch {
      // Step 5 may not have been run yet; fallback to Document model properties
    }

    const classification = intelligenceData?.classification || {
      documentType: doc.documentIntelligence?.documentType || (doc.documentCategory !== 'OTHER' ? doc.documentCategory : null) || 'UNKNOWN',
      documentCategory: doc.documentIntelligence?.documentCategory || (doc.documentCategory !== 'OTHER' ? doc.documentCategory : null) || 'UNKNOWN',
    };
    const commonMetadata = intelligenceData?.commonMetadata || {};
    const categoryMetadata = intelligenceData?.categoryMetadata || {};
    const legalReferences = intelligenceData?.legalReferences || [];

    // Invoke Python AI summarization service
    const summaryResponse = await summarizeDocumentContent({
      documentId: doc._id.toString(),
      fileName: doc.fileName,
      format: extractionData.format || 'PDF',
      pages: extractionData.pages || [],
      paragraphs: extractionData.paragraphs || [],
      segments: extractionData.segments || [],
      tables: extractionData.tables || [],
      classification,
      commonMetadata,
      categoryMetadata,
      legalReferences,
      options: req.body?.options || {},
    });

    const sum = summaryResponse.summary;

    // Enforce rule: A summary with incomplete page or segment coverage must never be reported as fully completed
    const coveragePct = sum.coverage?.coveragePercentage ?? 100;
    const processedPages = sum.coverage?.processedPages ?? doc.pageCount ?? 1;
    const totalPages = sum.coverage?.totalPages ?? doc.pageCount ?? 1;
    const processedSegments = sum.coverage?.processedSegments ?? 0;
    const totalSegments = sum.coverage?.totalSegments ?? 0;

    let finalStatus = 'completed';
    const rawStatus = (sum.status || '').toLowerCase();
    if (
      rawStatus === 'partial' ||
      coveragePct < 100 ||
      processedPages < totalPages ||
      (totalSegments > 0 && processedSegments < totalSegments)
    ) {
      finalStatus = 'partial';
    } else if (rawStatus === 'failed') {
      finalStatus = 'failed';
    }

    // Standardize status on summary object
    sum.status = finalStatus;

    // Persist full summary artifact in private object storage
    const summaryKey = `${doc.storageKey}.summary.json`;
    await storageService.saveFile({
      storageKey: summaryKey,
      buffer: Buffer.from(JSON.stringify(sum)),
    });

    // Update Document model
    doc.documentSummary = {
      status: finalStatus,
      summaryVersion: (doc.documentSummary.summaryVersion || 1),
      generationMode: sum.generationMode || (sum.isLiveGenerated ? 'GEMINI' : 'DETERMINISTIC_FALLBACK'),
      model: sum.modelUsed || null,
      fallbackReason: sum.fallbackReason || null,
      isLiveGenerated: Boolean(sum.isLiveGenerated),
      geminiSuccess: Boolean(sum.geminiSuccess),
      generatedAt: doc.documentSummary.generatedAt || new Date(),
      completedAt: new Date(),
      processedPageCount: processedPages,
      totalPageCount: totalPages,
      processedSegmentCount: processedSegments,
      totalSegmentCount: totalSegments,
      coveragePercentage: coveragePct,
      errorCode: null,
      lastError: null,
      hasArtifact: true,
    };

    if (doc.status === 'processing' || doc.status === 'uploaded') {
      doc.status = 'analyzed';
    }

    await doc.save();

    await recordAuditLog({
      req,
      userId: req.user._id,
      action: 'DOCUMENT_SUMMARIZE',
      resourceType: 'document',
      resourceId: doc._id.toString(),
      metadata: {
        fileName: doc.fileName,
        model: doc.documentSummary.model,
        generationMode: doc.documentSummary.generationMode,
        coveragePercentage: doc.documentSummary.coveragePercentage,
        status: doc.documentSummary.status,
      },
    });

    return res.status(200).json({
      success: true,
      data: {
        documentId: doc._id,
        summary: sum,
        summaryStatus: doc.documentSummary,
      },
      message: 'Document summarized and analyzed successfully',
    });
  } catch (error) {
    console.error('[Document Summarization Error]:', error);

    if (doc) {
      try {
        doc.documentSummary.status = 'failed';
        doc.documentSummary.errorCode = error.code || 'SUMMARIZE_ERROR';
        doc.documentSummary.lastError = error.message;
        await doc.save();
      } catch (saveErr) {
        console.error('[Document Status Save Error]:', saveErr);
      }
    }

    const statusCode = error.statusCode || 500;
    return res.status(statusCode).json({
      success: false,
      error: { code: error.code || 'SERVER_ERROR', message: 'Failed to summarize document: ' + error.message },
    });
  }
};

/**
 * GET /api/v1/documents/:docId/summary
 * Retrieves full persisted document summary artifact
 * (Phase 8 Step 6)
 */
export const getDocumentSummary = async (req, res) => {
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
        error: { code: 'FORBIDDEN', message: 'You do not have authorization to view this document summary' },
      });
    }

    const summaryKey = `${doc.storageKey}.summary.json`;
    let summaryData = null;
    try {
      const buffer = await storageService.readFile({ storageKey: summaryKey });
      summaryData = JSON.parse(buffer.toString('utf-8'));
    } catch {
      // Summary artifact not found in private storage
    }

    if (!summaryData) {
      return res.status(404).json({
        success: false,
        error: {
          code: 'SUMMARY_NOT_FOUND',
          message: 'Document summary has not been generated yet or artifact is missing',
        },
      });
    }

    return res.status(200).json({
      success: true,
      data: {
        documentId: doc._id,
        fileName: doc.fileName,
        summary: summaryData,
        summaryStatus: doc.documentSummary,
      },
      message: 'Document summary retrieved successfully',
    });
  } catch (error) {
    return res.status(500).json({
      success: false,
      error: { code: 'SERVER_ERROR', message: 'Failed to retrieve summary: ' + error.message },
    });
  }
};

/**
 * GET /api/v1/documents/:docId/summary/status
 * Retrieves lightweight document summary status and coverage metrics
 * (Phase 8 Step 6)
 */
export const getDocumentSummaryStatus = async (req, res) => {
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
        error: { code: 'FORBIDDEN', message: 'You do not have authorization to view this document summary status' },
      });
    }

    return res.status(200).json({
      success: true,
      data: {
        documentId: doc._id,
        summaryStatus: doc.documentSummary || { status: 'pending' },
      },
      message: 'Document summary status retrieved',
    });
  } catch (error) {
    return res.status(500).json({
      success: false,
      error: { code: 'SERVER_ERROR', message: 'Failed to retrieve summary status: ' + error.message },
    });
  }
};

/**
 * POST /api/v1/documents/:docId/summary/retry
 * Retries failed or re-executes document summarization
 * (Phase 8 Step 6)
 */
export const retryDocumentSummary = async (req, res) => {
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
        error: { code: 'FORBIDDEN', message: 'You do not have authorization to retry summarization' },
      });
    }

    // Reset status and increment version
    if (!doc.documentSummary) {
      doc.documentSummary = {};
    }
    doc.documentSummary.status = 'pending';
    doc.documentSummary.summaryVersion = (doc.documentSummary.summaryVersion || 1) + 1;
    doc.documentSummary.errorCode = null;
    doc.documentSummary.lastError = null;
    await doc.save();

    // Delegate directly to summarizeDocument
    return await summarizeDocument(req, res);
  } catch (error) {
    return res.status(500).json({
      success: false,
      error: { code: 'SERVER_ERROR', message: 'Failed to retry summary: ' + error.message },
    });
  }
};

/**
 * POST /api/v1/documents/:docId/fir-analysis
 * Performs deep, structured, source-grounded analysis of First Information Reports
 * (Phase 8 Step 7)
 */
export const analyzeFIR = async (req, res) => {
  let doc = null;
  try {
    const { docId } = req.params;

    if (!mongoose.Types.ObjectId.isValid(docId)) {
      return res.status(400).json({
        success: false,
        error: { code: 'INVALID_ID', message: 'Invalid document ID format' },
      });
    }

    doc = await Document.findById(docId);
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
        error: { code: 'FORBIDDEN', message: 'You do not have authorization to analyze this FIR document' },
      });
    }

    // 1. Precondition: extraction artifact must exist
    const extractionKey = `${doc.storageKey}.extraction.json`;
    let extractionData = null;
    try {
      const buffer = await storageService.readFile({ storageKey: extractionKey });
      extractionData = JSON.parse(buffer.toString('utf-8'));
    } catch {
      // Extraction file not found
    }

    if (!extractionData) {
      return res.status(400).json({
        success: false,
        error: {
          code: 'DOCUMENT_NOT_EXTRACTED',
          message: 'Document must be processed and text extracted before FIR analysis',
        },
      });
    }

    // 2. Precondition: Scanned PDF without OCR
    if (doc.isScanned && doc.ocrStatus !== 'COMPLETED') {
      return res.status(422).json({
        success: false,
        error: {
          code: 'SCANNED_DOCUMENT_REQUIRES_OCR',
          message: 'Document is scanned and requires OCR transcription before FIR deep analysis can be performed',
        },
      });
    }

    // Read optional Step 5 intelligence artifact if available
    const intelligenceKey = `${doc.storageKey}.intelligence.json`;
    let intelligenceData = null;
    try {
      const intelBuffer = await storageService.readFile({ storageKey: intelligenceKey });
      intelligenceData = JSON.parse(intelBuffer.toString('utf-8'));
    } catch {
      // Step 5 may not have been run yet
    }

    // 3. Precondition: Category eligibility check
    const docType = (intelligenceData?.classification?.documentType || doc.documentIntelligence?.documentType || doc.documentCategory || '').toUpperCase();
    const docCategory = (intelligenceData?.classification?.documentCategory || doc.documentIntelligence?.documentCategory || '').toUpperCase();
    const subcat = (intelligenceData?.classification?.subcategory || doc.documentIntelligence?.subcategory || '').toUpperCase();

    const fullExtractedText = (extractionData.paragraphs || []).map((p) => (typeof p === 'string' ? p : p.text || '')).join(' ');
    const isFIRTextCandidate =
      /first\s+information\s+report|fir\s*(?:no\.?|number)|u\/s\s*154|section\s+154\s+cr\.?p\.?c|police\s+station|complainant|accused/i.test(fullExtractedText);

    const incompatibleCategories = new Set([
      'CONTRACT',
      'AGREEMENT',
      'LEASE',
      'LEASE_AGREEMENT',
      'EMPLOYMENT_CONTRACT',
      'STATUTE',
      'JUDGMENT',
      'ORDER',
      'AFFIDAVIT',
      'LEGAL_NOTICE',
      'POWER_OF_ATTORNEY',
      'WILL',
    ]);

    if ((incompatibleCategories.has(docType) || incompatibleCategories.has(docCategory) || incompatibleCategories.has(subcat)) && !isFIRTextCandidate) {
      return res.status(422).json({
        success: false,
        error: {
          code: 'DOCUMENT_TYPE_NOT_SUPPORTED',
          message: 'Document type is not supported for FIR deep analysis. Only FIRs and Police Complaints are eligible.',
        },
      });
    }

    // 4. Precondition: Concurrency guard
    if (doc.firAnalysis && doc.firAnalysis.status === 'processing') {
      return res.status(409).json({
        success: false,
        error: {
          code: 'FIR_ANALYSIS_ALREADY_IN_PROGRESS',
          message: 'FIR deep analysis is already currently in progress',
        },
      });
    }

    // Set status to processing
    if (!doc.firAnalysis) {
      doc.firAnalysis = {};
    }
    doc.firAnalysis.status = 'processing';
    doc.firAnalysis.generatedAt = new Date();
    await doc.save();

    const classification = intelligenceData?.classification || {
      documentType: doc.documentIntelligence?.documentType || (doc.documentCategory !== 'OTHER' ? doc.documentCategory : null) || 'FIR',
      documentCategory: doc.documentIntelligence?.documentCategory || (doc.documentCategory !== 'OTHER' ? doc.documentCategory : null) || 'CRIMINAL',
    };
    const commonMetadata = intelligenceData?.commonMetadata || {};
    const categoryMetadata = intelligenceData?.categoryMetadata || {};
    const legalReferences = intelligenceData?.legalReferences || [];

    // Invoke Python AI FIR analysis service
    const analysisResponse = await analyzeFIRContent({
      documentId: doc._id.toString(),
      fileName: doc.fileName,
      format: extractionData.format || 'PDF',
      pages: extractionData.pages || [],
      paragraphs: extractionData.paragraphs || [],
      segments: extractionData.segments || [],
      tables: extractionData.tables || [],
      classification,
      commonMetadata,
      categoryMetadata,
      legalReferences,
      options: req.body?.options || {},
    });

    const firData = analysisResponse.analysis;

    // Enforce rule: incomplete coverage must never be reported as completed
    const coveragePct = firData.coverage?.coveragePercentage ?? 100;
    const processedPages = firData.coverage?.processedPages ?? doc.pageCount ?? 1;
    const totalPages = firData.coverage?.totalPages ?? doc.pageCount ?? 1;
    const processedSegments = firData.coverage?.processedSegments ?? 0;
    const totalSegments = firData.coverage?.totalSegments ?? 0;

    let finalStatus = 'completed';
    const rawStatus = (firData.status || '').toLowerCase();
    if (
      rawStatus === 'partial' ||
      coveragePct < 100 ||
      processedPages < totalPages ||
      (totalSegments > 0 && processedSegments < totalSegments)
    ) {
      finalStatus = 'partial';
    } else if (rawStatus === 'failed') {
      finalStatus = 'failed';
    }

    // Standardize status on firData object
    firData.status = finalStatus;

    // Persist full FIR analysis artifact in private object storage
    const firKey = `${doc.storageKey}.fir-analysis.json`;
    await storageService.saveFile({
      storageKey: firKey,
      buffer: Buffer.from(JSON.stringify(firData)),
    });

    // Update Document model
    doc.firAnalysis = {
      status: finalStatus,
      analysisVersion: (doc.firAnalysis.analysisVersion || 1),
      generationMode: firData.generationMode || (firData.isLiveGenerated ? 'GEMINI' : 'DETERMINISTIC_FALLBACK'),
      model: firData.modelUsed || null,
      fallbackReason: firData.fallbackReason || null,
      isLiveGenerated: Boolean(firData.isLiveGenerated),
      geminiSuccess: Boolean(firData.geminiSuccess),
      generatedAt: doc.firAnalysis.generatedAt || new Date(),
      completedAt: new Date(),
      processedPageCount: processedPages,
      totalPageCount: totalPages,
      processedSegmentCount: processedSegments,
      totalSegmentCount: totalSegments,
      coveragePercentage: coveragePct,
      errorCode: null,
      lastError: null,
      hasArtifact: true,
    };

    if (doc.status === 'processing' || doc.status === 'uploaded') {
      doc.status = 'analyzed';
    }

    await doc.save();

    await recordAuditLog({
      req,
      userId: req.user._id,
      action: 'DOCUMENT_FIR_ANALYSIS',
      resourceType: 'document',
      resourceId: doc._id.toString(),
      metadata: {
        fileName: doc.fileName,
        model: doc.firAnalysis.model,
        generationMode: doc.firAnalysis.generationMode,
        coveragePercentage: doc.firAnalysis.coveragePercentage,
        status: doc.firAnalysis.status,
      },
    });

    return res.status(200).json({
      success: true,
      data: {
        documentId: doc._id,
        firAnalysis: firData,
        firAnalysisStatus: doc.firAnalysis,
      },
      message: 'FIR deep analysis completed successfully',
    });
  } catch (error) {
    console.error('[FIR Deep Analysis Error]:', error);

    if (doc) {
      try {
        doc.firAnalysis.status = 'failed';
        doc.firAnalysis.errorCode = error.code || 'FIR_ANALYSIS_ERROR';
        doc.firAnalysis.lastError = error.message;
        await doc.save();
      } catch (saveErr) {
        console.error('[Document FIR Status Save Error]:', saveErr);
      }
    }

    const statusCode = error.statusCode || 500;
    const isDocTypeNotSupported =
      error.message?.includes('DOCUMENT_TYPE_NOT_SUPPORTED') ||
      error.data?.detail?.includes('DOCUMENT_TYPE_NOT_SUPPORTED');

    if (isDocTypeNotSupported) {
      return res.status(422).json({
        success: false,
        error: {
          code: 'DOCUMENT_TYPE_NOT_SUPPORTED',
          message: 'Document type is not supported for FIR deep analysis. Only FIRs and Police Complaints are eligible.',
        },
      });
    }

    return res.status(statusCode).json({
      success: false,
      error: { code: error.code || 'SERVER_ERROR', message: 'Failed to perform FIR analysis: ' + error.message },
    });
  }
};

/**
 * GET /api/v1/documents/:docId/fir-analysis
 * Retrieves full persisted FIR analysis artifact from private object storage
 * (Phase 8 Step 7)
 */
export const getFIRAnalysis = async (req, res) => {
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
        error: { code: 'FORBIDDEN', message: 'You do not have authorization to view this FIR analysis' },
      });
    }

    const firKey = `${doc.storageKey}.fir-analysis.json`;
    let firData = null;
    try {
      const buffer = await storageService.readFile({ storageKey: firKey });
      firData = JSON.parse(buffer.toString('utf-8'));
    } catch {
      // FIR analysis artifact not found in private storage
    }

    if (!firData) {
      return res.status(404).json({
        success: false,
        error: {
          code: 'FIR_ANALYSIS_NOT_FOUND',
          message: 'FIR analysis has not been performed yet or artifact is missing',
        },
      });
    }

    return res.status(200).json({
      success: true,
      data: {
        documentId: doc._id,
        fileName: doc.fileName,
        firAnalysis: firData,
        firAnalysisStatus: doc.firAnalysis,
      },
      message: 'FIR analysis retrieved successfully',
    });
  } catch (error) {
    return res.status(500).json({
      success: false,
      error: { code: 'SERVER_ERROR', message: 'Failed to retrieve FIR analysis: ' + error.message },
    });
  }
};

/**
 * GET /api/v1/documents/:docId/fir-analysis/status
 * Retrieves lightweight FIR analysis status and coverage metrics
 * (Phase 8 Step 7)
 */
export const getFIRAnalysisStatus = async (req, res) => {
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
        error: { code: 'FORBIDDEN', message: 'You do not have authorization to view this FIR analysis status' },
      });
    }

    return res.status(200).json({
      success: true,
      data: {
        documentId: doc._id,
        firAnalysisStatus: doc.firAnalysis || { status: 'pending' },
      },
      message: 'FIR analysis status retrieved',
    });
  } catch (error) {
    return res.status(500).json({
      success: false,
      error: { code: 'SERVER_ERROR', message: 'Failed to retrieve FIR analysis status: ' + error.message },
    });
  }
};

/**
 * POST /api/v1/documents/:docId/fir-analysis/retry
 * Retries failed or re-executes FIR analysis, incrementing analysisVersion
 * (Phase 8 Step 7)
 */
export const retryFIRAnalysis = async (req, res) => {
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
        error: { code: 'FORBIDDEN', message: 'You do not have authorization to retry FIR analysis' },
      });
    }

    // Reset status and increment version
    if (!doc.firAnalysis) {
      doc.firAnalysis = {};
    }
    doc.firAnalysis.status = 'pending';
    doc.firAnalysis.analysisVersion = (doc.firAnalysis.analysisVersion || 1) + 1;
    doc.firAnalysis.errorCode = null;
    doc.firAnalysis.lastError = null;
    await doc.save();

    // Delegate directly to analyzeFIR
    return await analyzeFIR(req, res);
  } catch (error) {
    return res.status(500).json({
      success: false,
      error: { code: 'SERVER_ERROR', message: 'Failed to retry FIR analysis: ' + error.message },
    });
  }
};

const LEGAL_NOTICE_DISCLAIMER =
  'NyayaAI provides document-based legal information and analysis, not a legal opinion. ' +
  'Statements in a legal notice are claims made by the sender and are not independently established facts. ' +
  'Deadlines and legal consequences should be verified against the applicable law, service records, and the complete case context. ' +
  'Consult a qualified legal professional before taking action.';

/**
 * POST /api/v1/documents/:docId/legal-notice-analysis
 * Performs deep, structured, source-grounded analysis of Legal Notices and Notice Replies
 * (Phase 8 Step 8)
 */
export const analyzeLegalNotice = async (req, res) => {
  let doc = null;
  try {
    const { docId } = req.params;

    if (!mongoose.Types.ObjectId.isValid(docId)) {
      return res.status(400).json({
        success: false,
        error: { code: 'INVALID_ID', message: 'Invalid document ID format' },
      });
    }

    doc = await Document.findById(docId);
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
        error: { code: 'FORBIDDEN', message: 'You do not have authorization to analyze this legal notice document' },
      });
    }

    // 1. Precondition: extraction artifact must exist
    const extractionKey = `${doc.storageKey}.extraction.json`;
    let extractionData = null;
    try {
      const buffer = await storageService.readFile({ storageKey: extractionKey });
      extractionData = JSON.parse(buffer.toString('utf-8'));
    } catch {
      // Extraction file not found
    }

    if (!extractionData) {
      return res.status(400).json({
        success: false,
        error: {
          code: 'DOCUMENT_NOT_EXTRACTED',
          message: 'Document must be processed and text extracted before legal notice analysis',
        },
      });
    }

    // 2. Precondition: Scanned PDF without OCR
    if (doc.isScanned && doc.ocrStatus !== 'COMPLETED') {
      return res.status(422).json({
        success: false,
        error: {
          code: 'SCANNED_DOCUMENT_REQUIRES_OCR',
          message: 'Document is scanned and requires OCR transcription before legal notice deep analysis can be performed',
        },
      });
    }

    // Read optional Step 5 intelligence artifact if available
    const intelligenceKey = `${doc.storageKey}.intelligence.json`;
    let intelligenceData = null;
    try {
      const intelBuffer = await storageService.readFile({ storageKey: intelligenceKey });
      intelligenceData = JSON.parse(intelBuffer.toString('utf-8'));
    } catch {
      // Step 5 may not have been run yet
    }

    // 3. Precondition: Category eligibility check
    const docType = (intelligenceData?.classification?.documentType || doc.documentIntelligence?.documentType || doc.documentCategory || '').toUpperCase();
    const docCategory = (intelligenceData?.classification?.documentCategory || doc.documentIntelligence?.documentCategory || '').toUpperCase();
    const subcat = (intelligenceData?.classification?.subcategory || doc.documentIntelligence?.subcategory || '').toUpperCase();

    const fullExtractedText = (extractionData.paragraphs || []).map((p) => (typeof p === 'string' ? p : p.text || '')).join(' ');
    const isNoticeTextCandidate =
      /legal\s+notice|notice\s+under\s+section|reply\s+to\s+(?:the\s+)?(?:legal\s+)?notice|under\s+instructions\s+from\s+my\s+client|call\s+upon\s+you|statutory\s+notice/i.test(fullExtractedText);

    const incompatibleCategories = new Set([
      'CONTRACT',
      'AGREEMENT',
      'LEASE',
      'LEASE_AGREEMENT',
      'EMPLOYMENT_AGREEMENT',
      'RENTAL_AGREEMENT',
      'DEED',
      'STATUTE',
      'JUDGMENT',
      'ORDER',
      'AFFIDAVIT',
      'FIR',
      'FIRST_INFORMATION_REPORT',
      'BAIL_APPLICATION',
      'PETITION',
    ]);

    if ((incompatibleCategories.has(docType) || incompatibleCategories.has(docCategory) || incompatibleCategories.has(subcat)) && !isNoticeTextCandidate) {
      return res.status(422).json({
        success: false,
        error: {
          code: 'DOCUMENT_TYPE_NOT_SUPPORTED',
          message: 'Document type is not supported for legal notice deep analysis. Only Legal Notices and Notice Replies are eligible.',
        },
      });
    }

    // 4. Precondition: Concurrency guard
    if (doc.legalNoticeAnalysis && doc.legalNoticeAnalysis.status === 'processing') {
      return res.status(409).json({
        success: false,
        error: {
          code: 'LEGAL_NOTICE_ANALYSIS_ALREADY_IN_PROGRESS',
          message: 'Legal notice deep analysis is already currently in progress',
        },
      });
    }

    // Optional: Handle original notice document reference for notice reply comparison
    let originalNoticePayload = null;
    const originalDocId = req.body?.originalNoticeDocumentId;
    if (originalDocId) {
      if (!mongoose.Types.ObjectId.isValid(originalDocId)) {
        return res.status(400).json({
          success: false,
          error: { code: 'INVALID_ORIGINAL_DOC_ID', message: 'Invalid original notice document ID format' },
        });
      }

      const origDoc = await Document.findById(originalDocId);
      if (!origDoc) {
        return res.status(404).json({
          success: false,
          error: { code: 'ORIGINAL_NOTICE_NOT_FOUND', message: 'Referenced original notice document not found' },
        });
      }

      const origAccess = await verifyDocAccess(req, origDoc);
      if (!origAccess) {
        return res.status(403).json({
          success: false,
          error: { code: 'FORBIDDEN', message: 'You do not have authorization to access the referenced original notice document' },
        });
      }

      try {
        const origKey = `${origDoc.storageKey}.extraction.json`;
        const origBuffer = await storageService.readFile({ storageKey: origKey });
        const origExtraction = JSON.parse(origBuffer.toString('utf-8'));
        originalNoticePayload = {
          documentId: origDoc._id.toString(),
          fileName: origDoc.fileName,
          paragraphs: origExtraction.paragraphs || [],
        };
      } catch {
        // Original notice extraction not found
      }
    }

    // Set status to processing
    if (!doc.legalNoticeAnalysis) {
      doc.legalNoticeAnalysis = {};
    }
    doc.legalNoticeAnalysis.status = 'processing';
    doc.legalNoticeAnalysis.generatedAt = new Date();
    await doc.save();

    const classification = intelligenceData?.classification || {
      documentType: doc.documentIntelligence?.documentType || 'LEGAL_NOTICE',
      documentCategory: doc.documentIntelligence?.documentCategory || 'LEGAL_NOTICE',
    };
    const commonMetadata = intelligenceData?.commonMetadata || {};
    const categoryMetadata = intelligenceData?.categoryMetadata || {};
    const legalReferences = intelligenceData?.legalReferences || [];

    // Invoke Python AI legal notice analysis service
    const analysisResponse = await analyzeLegalNoticeContent({
      documentId: doc._id.toString(),
      fileName: doc.fileName,
      format: extractionData.format || 'PDF',
      pages: extractionData.pages || [],
      paragraphs: extractionData.paragraphs || [],
      segments: extractionData.segments || [],
      tables: extractionData.tables || [],
      classification,
      commonMetadata,
      categoryMetadata,
      legalReferences,
      options: req.body?.options || {},
      originalNoticeDocument: originalNoticePayload,
    });

    const noticeData = analysisResponse.analysis;

    // Enforce rule: incomplete coverage must never be reported as completed
    const coveragePct = noticeData.coverage?.coveragePercentage ?? 100;
    const processedPages = noticeData.coverage?.processedPages ?? doc.pageCount ?? 1;
    const totalPages = noticeData.coverage?.totalPages ?? doc.pageCount ?? 1;
    const processedSegments = noticeData.coverage?.processedSegments ?? 0;
    const totalSegments = noticeData.coverage?.totalSegments ?? 0;

    let finalStatus = 'completed';
    const rawStatus = (noticeData.status || '').toLowerCase();
    if (
      rawStatus === 'partial' ||
      coveragePct < 100 ||
      processedPages < totalPages ||
      (totalSegments > 0 && processedSegments < totalSegments)
    ) {
      finalStatus = 'partial';
    } else if (rawStatus === 'failed') {
      finalStatus = 'failed';
    }

    // Standardize status on noticeData object
    noticeData.status = finalStatus;

    // Persist full Legal Notice analysis artifact in private object storage
    const noticeKey = `${doc.storageKey}.legal-notice-analysis.json`;
    await storageService.saveFile({
      storageKey: noticeKey,
      buffer: Buffer.from(JSON.stringify(noticeData)),
    });

    // Update Document model
    doc.legalNoticeAnalysis = {
      status: finalStatus,
      analysisVersion: (doc.legalNoticeAnalysis.analysisVersion || 1),
      documentCategory: 'LEGAL_NOTICE',
      generationMode: noticeData.generationMode || (noticeData.isLiveGenerated ? 'GEMINI' : 'DETERMINISTIC_FALLBACK'),
      model: noticeData.modelUsed || null,
      fallbackReason: noticeData.fallbackReason || null,
      isLiveGenerated: Boolean(noticeData.isLiveGenerated),
      geminiSuccess: Boolean(noticeData.geminiSuccess),
      generatedAt: doc.legalNoticeAnalysis.generatedAt || new Date(),
      completedAt: new Date(),
      processedPageCount: processedPages,
      totalPageCount: totalPages,
      processedSegmentCount: processedSegments,
      totalSegmentCount: totalSegments,
      coveragePercentage: coveragePct,
      errorCode: null,
      lastError: null,
      hasArtifact: true,
    };

    if (doc.status === 'processing' || doc.status === 'uploaded') {
      doc.status = 'analyzed';
    }

    await doc.save();

    await recordAuditLog({
      req,
      userId: req.user._id,
      action: 'DOCUMENT_LEGAL_NOTICE_ANALYSIS',
      resourceType: 'document',
      resourceId: doc._id.toString(),
      metadata: {
        fileName: doc.fileName,
        model: doc.legalNoticeAnalysis.model,
        generationMode: doc.legalNoticeAnalysis.generationMode,
        coveragePercentage: doc.legalNoticeAnalysis.coveragePercentage,
        status: doc.legalNoticeAnalysis.status,
      },
    });

    return res.status(200).json({
      success: true,
      data: {
        documentId: doc._id,
        legalNoticeAnalysis: noticeData,
        legalNoticeAnalysisStatus: doc.legalNoticeAnalysis,
        disclaimer: LEGAL_NOTICE_DISCLAIMER,
      },
      message: 'Legal notice deep analysis completed successfully',
    });
  } catch (error) {
    console.error('[Legal Notice Deep Analysis Error]:', error);

    if (doc) {
      try {
        doc.legalNoticeAnalysis.status = 'failed';
        doc.legalNoticeAnalysis.errorCode = error.code || 'LEGAL_NOTICE_ANALYSIS_ERROR';
        doc.legalNoticeAnalysis.lastError = error.message;
        await doc.save();
      } catch (saveErr) {
        console.error('[Document Legal Notice Status Save Error]:', saveErr);
      }
    }

    const statusCode = error.statusCode || 500;
    const isDocTypeNotSupported =
      error.message?.includes('DOCUMENT_TYPE_NOT_SUPPORTED') ||
      error.data?.detail?.includes('DOCUMENT_TYPE_NOT_SUPPORTED');

    if (isDocTypeNotSupported) {
      return res.status(422).json({
        success: false,
        error: {
          code: 'DOCUMENT_TYPE_NOT_SUPPORTED',
          message: 'Document type is not supported for legal notice deep analysis. Only Legal Notices and Notice Replies are eligible.',
        },
      });
    }

    return res.status(statusCode).json({
      success: false,
      error: { code: error.code || 'SERVER_ERROR', message: 'Failed to perform legal notice analysis: ' + error.message },
    });
  }
};

/**
 * GET /api/v1/documents/:docId/legal-notice-analysis
 * Retrieves full persisted legal notice analysis artifact from private object storage
 * (Phase 8 Step 8)
 */
export const getLegalNoticeAnalysis = async (req, res) => {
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
        error: { code: 'FORBIDDEN', message: 'You do not have authorization to view this legal notice analysis' },
      });
    }

    const noticeKey = `${doc.storageKey}.legal-notice-analysis.json`;
    let noticeData = null;
    try {
      const buffer = await storageService.readFile({ storageKey: noticeKey });
      noticeData = JSON.parse(buffer.toString('utf-8'));
    } catch {
      // Artifact not found in private storage
    }

    if (!noticeData) {
      return res.status(404).json({
        success: false,
        error: {
          code: 'LEGAL_NOTICE_ANALYSIS_NOT_FOUND',
          message: 'Legal notice analysis has not been performed yet or artifact is missing',
        },
      });
    }

    return res.status(200).json({
      success: true,
      data: {
        documentId: doc._id,
        fileName: doc.fileName,
        legalNoticeAnalysis: noticeData,
        legalNoticeAnalysisStatus: doc.legalNoticeAnalysis,
        disclaimer: LEGAL_NOTICE_DISCLAIMER,
      },
      message: 'Legal notice analysis retrieved successfully',
    });
  } catch (error) {
    return res.status(500).json({
      success: false,
      error: { code: 'SERVER_ERROR', message: 'Failed to retrieve legal notice analysis: ' + error.message },
    });
  }
};

/**
 * GET /api/v1/documents/:docId/legal-notice-analysis/status
 * Retrieves lightweight legal notice analysis status and coverage metrics
 * (Phase 8 Step 8)
 */
export const getLegalNoticeAnalysisStatus = async (req, res) => {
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
        error: { code: 'FORBIDDEN', message: 'You do not have authorization to view this legal notice analysis status' },
      });
    }

    return res.status(200).json({
      success: true,
      data: {
        documentId: doc._id,
        legalNoticeAnalysisStatus: doc.legalNoticeAnalysis || { status: 'pending' },
      },
      message: 'Legal notice analysis status retrieved',
    });
  } catch (error) {
    return res.status(500).json({
      success: false,
      error: { code: 'SERVER_ERROR', message: 'Failed to retrieve legal notice analysis status: ' + error.message },
    });
  }
};

/**
 * POST /api/v1/documents/:docId/legal-notice-analysis/retry
 * Retries failed or re-executes legal notice analysis, incrementing analysisVersion
 * (Phase 8 Step 8)
 */
export const retryLegalNoticeAnalysis = async (req, res) => {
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
        error: { code: 'FORBIDDEN', message: 'You do not have authorization to retry legal notice analysis' },
      });
    }

    // Reset status and increment version
    if (!doc.legalNoticeAnalysis) {
      doc.legalNoticeAnalysis = {};
    }
    doc.legalNoticeAnalysis.status = 'pending';
    doc.legalNoticeAnalysis.analysisVersion = (doc.legalNoticeAnalysis.analysisVersion || 1) + 1;
    doc.legalNoticeAnalysis.errorCode = null;
    doc.legalNoticeAnalysis.lastError = null;
    await doc.save();

    // Delegate directly to analyzeLegalNotice
    return await analyzeLegalNotice(req, res);
  } catch (error) {
    return res.status(500).json({
      success: false,
      error: { code: 'SERVER_ERROR', message: 'Failed to retry legal notice analysis: ' + error.message },
    });
  }
};

export const CONTRACT_DISCLAIMER =
  'NyayaAI provides document-based legal information and analysis, not a legal opinion or advice. Contractual terms, obligations, and review observations reflect statements found in the uploaded text and are not judicial determinations of enforceability, validity, or liability. Absence of a provision from the uploaded file does not establish that the executed agreement lacks that provision. Consult a qualified legal professional for legal advice, drafting, and contract execution.';

/**
 * POST /api/v1/documents/:docId/contract-analysis
 * Orchestrates Contract Deep Analysis across clauses, obligations, financial terms, and 24 provisions
 * (Phase 8 Step 9)
 */
export const analyzeContract = async (req, res) => {
  let doc = null;
  try {
    const { docId } = req.params;

    if (!mongoose.Types.ObjectId.isValid(docId)) {
      return res.status(400).json({
        success: false,
        error: { code: 'INVALID_ID', message: 'Invalid document ID format' },
      });
    }

    doc = await Document.findById(docId);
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
        error: { code: 'FORBIDDEN', message: 'You do not have authorization to analyze this document' },
      });
    }

    // 1. Precondition: Document must be extracted
    const extractionKey = `${doc.storageKey}.extraction.json`;
    let extractionData = null;
    try {
      const buffer = await storageService.readFile({ storageKey: extractionKey });
      extractionData = JSON.parse(buffer.toString('utf-8'));
    } catch {
      // Not extracted
    }

    if (!extractionData) {
      return res.status(400).json({
        success: false,
        error: {
          code: 'DOCUMENT_NOT_EXTRACTED',
          message: 'Document has not been extracted yet. Please perform document extraction first.',
        },
      });
    }

    // 2. Precondition: Scanned document requires completed OCR
    if (doc.isScanned && doc.ocrStatus !== 'completed') {
      return res.status(422).json({
        success: false,
        error: {
          code: 'SCANNED_DOCUMENT_REQUIRES_OCR',
          message: 'Scanned contract requires completed OCR before analysis.',
          ocrStatus: doc.ocrStatus,
        },
      });
    }

    // 3. Precondition: Document category eligibility check
    let intelligenceData = null;
    try {
      const intelKey = `${doc.storageKey}.intelligence.json`;
      const intelBuf = await storageService.readFile({ storageKey: intelKey });
      intelligenceData = JSON.parse(intelBuf.toString('utf-8'));
    } catch {
      // Intelligence data optional
    }

    const docType = (intelligenceData?.classification?.documentType || doc.documentIntelligence?.documentType || '').toUpperCase();
    const docCategory = (intelligenceData?.classification?.documentCategory || doc.documentIntelligence?.documentCategory || '').toUpperCase();
    const subcat = (intelligenceData?.categoryMetadata?.contractType || '').toUpperCase();

    const firstPara = (extractionData.paragraphs?.[0]?.text || '').toLowerCase();
    const isContractCandidate =
      firstPara.includes('agreement') ||
      firstPara.includes('contract') ||
      firstPara.includes('lease') ||
      firstPara.includes('between') ||
      firstPara.includes('witnesseth') ||
      doc.fileName.toLowerCase().includes('contract') ||
      doc.fileName.toLowerCase().includes('agreement') ||
      doc.fileName.toLowerCase().includes('lease');

    const incompatibleCategories = new Set([
      'FIR',
      'FIRST_INFORMATION_REPORT',
      'CRIMINAL_COMPLAINT',
      'CHARGESHEET',
      'BAIL_APPLICATION',
      'LEGAL_NOTICE',
      'LEGAL_NOTICE_REPLY',
    ]);

    if (
      (incompatibleCategories.has(docType) || incompatibleCategories.has(docCategory) || incompatibleCategories.has(subcat)) &&
      !isContractCandidate
    ) {
      return res.status(422).json({
        success: false,
        error: {
          code: 'DOCUMENT_TYPE_NOT_SUPPORTED',
          message: 'Document type is not supported for contract deep analysis. Only Contracts and Agreements are eligible.',
        },
      });
    }

    // 4. Precondition: Concurrency guard
    if (doc.contractAnalysis && doc.contractAnalysis.status === 'processing') {
      return res.status(409).json({
        success: false,
        error: {
          code: 'CONTRACT_ANALYSIS_ALREADY_IN_PROGRESS',
          message: 'Contract deep analysis is already currently in progress',
        },
      });
    }

    // Set status to processing
    if (!doc.contractAnalysis) {
      doc.contractAnalysis = {};
    }
    doc.contractAnalysis.status = 'processing';
    doc.contractAnalysis.generatedAt = new Date();
    await doc.save();

    const classification = intelligenceData?.classification || {
      documentType: doc.documentIntelligence?.documentType || 'CONTRACT',
      documentCategory: doc.documentIntelligence?.documentCategory || 'CONTRACT',
    };
    const commonMetadata = intelligenceData?.commonMetadata || {};
    const categoryMetadata = intelligenceData?.categoryMetadata || {};
    const legalReferences = intelligenceData?.legalReferences || [];

    // Invoke Python AI contract analysis service
    const analysisResponse = await analyzeContractContent({
      documentId: doc._id.toString(),
      fileName: doc.fileName,
      format: extractionData.format || 'PDF',
      pages: extractionData.pages || [],
      paragraphs: extractionData.paragraphs || [],
      segments: extractionData.segments || [],
      tables: extractionData.tables || [],
      classification,
      commonMetadata,
      categoryMetadata,
      legalReferences,
      options: req.body?.options || {},
    });

    const contractData = analysisResponse.analysis;

    // Enforce rule: incomplete coverage must never be reported as completed
    const coveragePct = contractData.coverage?.coveragePercentage ?? 100;
    const processedPages = contractData.coverage?.processedPages ?? doc.pageCount ?? 1;
    const totalPages = contractData.coverage?.totalPages ?? doc.pageCount ?? 1;
    const processedSegments = contractData.coverage?.processedSegments ?? 0;
    const totalSegments = contractData.coverage?.totalSegments ?? 0;

    let finalStatus = 'completed';
    const rawStatus = (contractData.status || '').toLowerCase();
    if (
      rawStatus === 'partial' ||
      coveragePct < 100 ||
      processedPages < totalPages ||
      (totalSegments > 0 && processedSegments < totalSegments)
    ) {
      finalStatus = 'partial';
    } else if (rawStatus === 'failed') {
      finalStatus = 'failed';
    }

    // Standardize status on contractData object
    contractData.status = finalStatus;

    // Persist full Contract analysis artifact in private object storage
    const contractKey = `${doc.storageKey}.contract-analysis.json`;
    await storageService.saveFile({
      storageKey: contractKey,
      buffer: Buffer.from(JSON.stringify(contractData)),
    });

    // Update Document model
    doc.contractAnalysis = {
      status: finalStatus,
      analysisVersion: (doc.contractAnalysis.analysisVersion || 1),
      documentCategory: 'CONTRACT',
      generationMode: contractData.generationMode || (contractData.isLiveGenerated ? 'GEMINI' : 'DETERMINISTIC_FALLBACK'),
      model: contractData.modelUsed || null,
      fallbackReason: contractData.fallbackReason || null,
      isLiveGenerated: Boolean(contractData.isLiveGenerated),
      geminiSuccess: Boolean(contractData.geminiSuccess),
      generatedAt: doc.contractAnalysis.generatedAt || new Date(),
      completedAt: new Date(),
      processedPageCount: processedPages,
      totalPageCount: totalPages,
      processedSegmentCount: processedSegments,
      totalSegmentCount: totalSegments,
      coveragePercentage: coveragePct,
      errorCode: null,
      lastError: null,
      hasArtifact: true,
    };

    if (doc.status === 'processing' || doc.status === 'uploaded') {
      doc.status = 'analyzed';
    }

    await doc.save();

    await recordAuditLog({
      req,
      userId: req.user._id,
      action: 'DOCUMENT_CONTRACT_ANALYSIS',
      resourceType: 'document',
      resourceId: doc._id.toString(),
      metadata: {
        fileName: doc.fileName,
        model: doc.contractAnalysis.model,
        generationMode: doc.contractAnalysis.generationMode,
        coveragePercentage: doc.contractAnalysis.coveragePercentage,
        status: doc.contractAnalysis.status,
      },
    });

    return res.status(200).json({
      success: true,
      data: {
        documentId: doc._id,
        contractAnalysis: contractData,
        contractAnalysisStatus: doc.contractAnalysis,
        disclaimer: CONTRACT_DISCLAIMER,
      },
      message: 'Contract deep analysis completed successfully',
    });
  } catch (error) {
    console.error('[Contract Deep Analysis Error]:', error);

    if (doc) {
      try {
        doc.contractAnalysis.status = 'failed';
        doc.contractAnalysis.errorCode = error.code || 'CONTRACT_ANALYSIS_ERROR';
        doc.contractAnalysis.lastError = error.message;
        await doc.save();
      } catch (saveErr) {
        console.error('[Document Contract Status Save Error]:', saveErr);
      }
    }

    const statusCode = error.statusCode || 500;
    const isDocTypeNotSupported =
      error.message?.includes('DOCUMENT_TYPE_NOT_SUPPORTED') ||
      error.data?.detail?.includes('DOCUMENT_TYPE_NOT_SUPPORTED');

    if (isDocTypeNotSupported) {
      return res.status(422).json({
        success: false,
        error: {
          code: 'DOCUMENT_TYPE_NOT_SUPPORTED',
          message: 'Document type is not supported for contract deep analysis. Only Contracts and Agreements are eligible.',
        },
      });
    }

    return res.status(statusCode).json({
      success: false,
      error: { code: error.code || 'SERVER_ERROR', message: 'Failed to perform contract analysis: ' + error.message },
    });
  }
};

/**
 * GET /api/v1/documents/:docId/contract-analysis
 * Retrieves full persisted contract analysis artifact from private object storage
 * (Phase 8 Step 9)
 */
export const getContractAnalysis = async (req, res) => {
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
        error: { code: 'FORBIDDEN', message: 'You do not have authorization to view this contract analysis' },
      });
    }

    const contractKey = `${doc.storageKey}.contract-analysis.json`;
    let contractData = null;
    try {
      const buffer = await storageService.readFile({ storageKey: contractKey });
      contractData = JSON.parse(buffer.toString('utf-8'));
    } catch {
      // Artifact not found in private storage
    }

    if (!contractData) {
      return res.status(404).json({
        success: false,
        error: {
          code: 'CONTRACT_ANALYSIS_NOT_FOUND',
          message: 'Contract analysis has not been performed yet or artifact is missing',
        },
      });
    }

    return res.status(200).json({
      success: true,
      data: {
        documentId: doc._id,
        fileName: doc.fileName,
        contractAnalysis: contractData,
        contractAnalysisStatus: doc.contractAnalysis,
        disclaimer: CONTRACT_DISCLAIMER,
      },
      message: 'Contract analysis retrieved successfully',
    });
  } catch (error) {
    return res.status(500).json({
      success: false,
      error: { code: 'SERVER_ERROR', message: 'Failed to retrieve contract analysis: ' + error.message },
    });
  }
};

/**
 * GET /api/v1/documents/:docId/contract-analysis/status
 * Retrieves lightweight contract analysis status and coverage metrics
 * (Phase 8 Step 9)
 */
export const getContractAnalysisStatus = async (req, res) => {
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
        error: { code: 'FORBIDDEN', message: 'You do not have authorization to view this contract analysis status' },
      });
    }

    return res.status(200).json({
      success: true,
      data: {
        documentId: doc._id,
        contractAnalysisStatus: doc.contractAnalysis || { status: 'pending' },
      },
      message: 'Contract analysis status retrieved',
    });
  } catch (error) {
    return res.status(500).json({
      success: false,
      error: { code: 'SERVER_ERROR', message: 'Failed to retrieve contract analysis status: ' + error.message },
    });
  }
};

/**
 * POST /api/v1/documents/:docId/contract-analysis/retry
 * Retries failed or re-executes contract analysis, incrementing analysisVersion
 * (Phase 8 Step 9)
 */
export const retryContractAnalysis = async (req, res) => {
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
        error: { code: 'FORBIDDEN', message: 'You do not have authorization to retry contract analysis' },
      });
    }

    // Reset status and increment version
    if (!doc.contractAnalysis) {
      doc.contractAnalysis = {};
    }
    doc.contractAnalysis.status = 'pending';
    doc.contractAnalysis.analysisVersion = (doc.contractAnalysis.analysisVersion || 1) + 1;
    doc.contractAnalysis.errorCode = null;
    doc.contractAnalysis.lastError = null;
    await doc.save();

    // Delegate directly to analyzeContract
    return await analyzeContract(req, res);
  } catch (error) {
    return res.status(500).json({
      success: false,
      error: { code: 'SERVER_ERROR', message: 'Failed to retry contract analysis: ' + error.message },
    });
  }
};

/**
 * POST /api/v1/documents/:docId/index
 * Indexes extracted document segments into Qdrant collection `case_document_chunks`.
 * Enforces authentication, IDOR verification, extraction presence, and concurrency protection.
 */
export const indexDocument = async (req, res) => {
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
        error: { code: 'FORBIDDEN', message: 'You do not have permission to index this document' },
      });
    }

    // Concurrency check
    if (doc.vectorIndexing?.status === 'processing') {
      return res.status(409).json({
        success: false,
        error: {
          code: 'INDEXING_ALREADY_IN_PROGRESS',
          message: 'Document indexing is currently in progress. Please wait for it to complete.',
        },
      });
    }

    // Precondition: Document must be extracted
    const extractionKey = `${doc.storageKey}.extraction.json`;
    let extractionData = null;
    try {
      const buffer = await storageService.readFile({ storageKey: extractionKey });
      extractionData = JSON.parse(buffer.toString('utf-8'));
    } catch {
      // Not found in storage
    }

    if (!extractionData || (!extractionData.segments?.length && !extractionData.paragraphs?.length && !extractionData.pages?.length)) {
      return res.status(400).json({
        success: false,
        error: {
          code: 'DOCUMENT_NOT_EXTRACTED',
          message: 'Document must be extracted before it can be indexed for chat.',
        },
      });
    }

    // Prepare segments
    let segments = extractionData.segments || [];
    if (!segments.length) {
      if (extractionData.paragraphs && extractionData.paragraphs.length > 0) {
        segments = extractionData.paragraphs.map((p, idx) => ({
          segmentIndex: idx,
          pageNumber: p.pageNumber || 1,
          startParagraph: idx,
          endParagraph: idx,
          charCount: p.text?.length || 0,
          text: p.text || '',
        }));
      } else if (extractionData.pages && extractionData.pages.length > 0) {
        segments = extractionData.pages.map((p, idx) => ({
          segmentIndex: idx,
          pageNumber: p.pageNumber || idx + 1,
          startParagraph: 0,
          endParagraph: 0,
          charCount: p.text?.length || 0,
          text: p.text || '',
        }));
      }
    }

    // Mark as processing
    doc.vectorIndexing = {
      ...(doc.vectorIndexing?.toObject?.() || doc.vectorIndexing || {}),
      status: 'processing',
      errorCode: null,
      lastError: null,
    };
    await doc.save();

    try {
      const indexResult = await indexDocumentContent({
        documentId: doc._id,
        ownerUserId: doc.ownerId,
        caseId: doc.caseId,
        fileName: doc.fileName,
        documentCategory: doc.documentCategory,
        segments,
      });

      doc.vectorIndexing = {
        status: indexResult.status || (indexResult.success ? 'completed' : 'failed'),
        indexedAt: new Date(),
        chunkCount: indexResult.indexedChunks || 0,
        embeddingModel: indexResult.embeddingModel || 'nvidia/nemotron-3.5-embed-1b',
        embeddingDimension: indexResult.embeddingDimension || 2048,
        collectionName: indexResult.collectionName || 'case_document_chunks',
        errorCode: indexResult.error || null,
        lastError: indexResult.error ? indexResult.message : null,
      };
      await doc.save();

      return res.status(200).json({
        success: true,
        data: doc.vectorIndexing,
        message: 'Document indexed successfully for chat',
      });
    } catch (indexErr) {
      doc.vectorIndexing = {
        ...(doc.vectorIndexing?.toObject?.() || doc.vectorIndexing || {}),
        status: 'failed',
        errorCode: indexErr.data?.error || 'INDEXING_FAILED',
        lastError: indexErr.message,
      };
      await doc.save();

      return res.status(indexErr.statusCode || 500).json({
        success: false,
        error: {
          code: indexErr.data?.error || 'INDEXING_FAILED',
          message: indexErr.message,
        },
      });
    }
  } catch (error) {
    return res.status(500).json({
      success: false,
      error: { code: 'SERVER_ERROR', message: 'Failed to index document: ' + error.message },
    });
  }
};

/**
 * GET /api/v1/documents/:docId/indexing-status
 * Retrieves vector indexing status and chunk count for a document.
 */
export const getDocumentIndexingStatus = async (req, res) => {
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
        error: { code: 'FORBIDDEN', message: 'You do not have permission to view indexing status' },
      });
    }

    return res.status(200).json({
      success: true,
      data: doc.vectorIndexing || { status: 'pending', chunkCount: 0 },
    });
  } catch (error) {
    return res.status(500).json({
      success: false,
      error: { code: 'SERVER_ERROR', message: 'Failed to get indexing status: ' + error.message },
    });
  }
};
