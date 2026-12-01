import mongoose from 'mongoose';
import crypto from 'node:crypto';
import Document from '../models/Document.js';
import DocumentComparison from '../models/DocumentComparison.js';
import storageService from '../services/storage.service.js';
import { recordAuditLog } from '../utils/audit.util.js';
import { compareDocumentsContent } from '../services/ai.service.js';
import { verifyDocAccess } from './document.controller.js';

export const MANDATORY_COMPARISON_DISCLAIMER =
  'NyayaAI provides document-based comparison and legal information, not legal advice. Comparison findings reflect content located in the selected uploaded documents and do not determine legal validity, enforceability, liability, or judicial outcomes. Consult a qualified legal professional for legal decisions.';

/**
 * Validates whether the document types are compatible with requested comparison type
 */
const validateComparisonTypeCompatibility = (comparisonType, documents) => {
  const cats = documents.map((d) => (d.documentCategory || 'OTHER').toUpperCase());

  if (comparisonType === 'CONTRACT') {
    const isAllContracts = cats.every((c) =>
      ['CONTRACT', 'AGREEMENT', 'LEASE', 'OTHER'].includes(c)
    );
    if (!isAllContracts) {
      return {
        valid: false,
        message: 'Contract comparison requires contract or agreement documents. Non-contract documents (e.g. FIR, Legal Notice) were detected.',
      };
    }
  } else if (comparisonType === 'LEGAL_NOTICE_REPLY') {
    const hasNotice = cats.some((c) => c.includes('NOTICE'));
    if (!hasNotice) {
      return {
        valid: false,
        message: 'Legal Notice & Reply comparison requires at least one Legal Notice or Reply document.',
      };
    }
  } else if (comparisonType === 'FIR_COMPLAINT') {
    const hasFir = cats.some((c) => c.includes('FIR') || c.includes('COMPLAINT'));
    if (!hasFir) {
      return {
        valid: false,
        message: 'FIR & Complaint comparison requires at least one FIR or police complaint document.',
      };
    }
  } else if (comparisonType === 'JUDGMENT') {
    const hasJudgment = cats.some((c) => c.includes('JUDGMENT') || c.includes('ORDER'));
    if (!hasJudgment) {
      return {
        valid: false,
        message: 'Judgment comparison requires court judgment or order documents.',
      };
    }
  }

  return { valid: true };
};

/**
 * POST /api/v1/documents/comparisons
 * Creates a new multi-document comparison.
 */
export const createComparison = async (req, res) => {
  let createdComparison = null;
  try {
    const userId = req.user._id;
    const { documentIds, comparisonType = 'GENERAL', title, caseId, options = {} } = req.body;

    // 1. Validate document selection count (2 to 5)
    if (!documentIds || !Array.isArray(documentIds) || documentIds.length < 2) {
      return res.status(400).json({
        success: false,
        error: {
          code: 'INSUFFICIENT_DOCUMENTS',
          message: 'At least two legal documents must be selected for comparison.',
        },
      });
    }

    if (documentIds.length > 5) {
      return res.status(400).json({
        success: false,
        error: {
          code: 'MAX_DOCUMENTS_EXCEEDED',
          message: 'A maximum of 5 documents can be compared simultaneously.',
        },
      });
    }

    // 2. Validate IDs format
    for (const docId of documentIds) {
      if (!mongoose.Types.ObjectId.isValid(docId)) {
        return res.status(400).json({
          success: false,
          error: { code: 'INVALID_ID', message: `Invalid document ID format: ${docId}` },
        });
      }
    }

    // 3. Find documents and verify existence
    const documents = await Document.find({ _id: { $in: documentIds } });
    if (documents.length !== documentIds.length) {
      return res.status(404).json({
        success: false,
        error: {
          code: 'DOCUMENT_NOT_FOUND',
          message: 'One or more selected documents could not be found.',
        },
      });
    }

    // 4. Anti-IDOR Authorization check on every document
    for (const doc of documents) {
      const access = await verifyDocAccess(req, doc);
      if (!access) {
        return res.status(403).json({
          success: false,
          error: {
            code: 'FORBIDDEN',
            message: `Access denied to document: ${doc.fileName} (${doc._id})`,
          },
        });
      }
    }

    // 5. Precondition: All documents must have completed extraction
    for (const doc of documents) {
      const extractionKey = `${doc.storageKey}.extraction.json`;
      let extExists = false;
      try {
        await storageService.readFile({ storageKey: extractionKey });
        extExists = true;
      } catch {
        extExists = false;
      }

      if (!extExists && doc.extraction?.status !== 'completed') {
        return res.status(400).json({
          success: false,
          error: {
            code: 'DOCUMENT_NOT_EXTRACTED',
            message: `Document '${doc.fileName}' must be extracted before it can be compared.`,
          },
        });
      }
    }

    // 6. Validate Category / ComparisonType Compatibility
    const typeCompat = validateComparisonTypeCompatibility(comparisonType, documents);
    if (!typeCompat.valid) {
      return res.status(422).json({
        success: false,
        error: {
          code: 'DOCUMENT_TYPE_NOT_SUPPORTED',
          message: typeCompat.message,
        },
      });
    }

    // 7. Generate storage key and record in DB
    const storageKey = `comparison_${Date.now()}_${crypto.randomBytes(6).toString('hex')}`;
    const compTitle = (title || '').trim() || `Comparison: ${documents.map((d) => d.fileName).join(' vs ')}`;

    createdComparison = await DocumentComparison.create({
      ownerId: userId,
      caseId: caseId && mongoose.Types.ObjectId.isValid(caseId) ? caseId : null,
      documentIds,
      comparisonType,
      title: compTitle.slice(0, 200),
      status: 'processing',
      storageKey,
      coverage: {
        totalDocuments: documents.length,
        totalPages: documents.reduce((sum, d) => sum + (d.pageCount || 1), 0),
        hasArtifact: false,
      },
    });

    // 8. Gather extraction payloads and existing analysis artifacts for each document
    const docPayloads = [];
    for (const doc of documents) {
      let extData = null;
      try {
        const buf = await storageService.readFile({ storageKey: `${doc.storageKey}.extraction.json` });
        extData = JSON.parse(buf.toString('utf-8'));
      } catch {
        extData = {};
      }

      // Check for specialized analysis artifacts
      let existingAnalysis = null;
      for (const suffix of ['contract-analysis', 'fir-analysis', 'legal-notice-analysis', 'summary']) {
        try {
          const aBuf = await storageService.readFile({ storageKey: `${doc.storageKey}.${suffix}.json` });
          existingAnalysis = JSON.parse(aBuf.toString('utf-8'));
          break;
        } catch {
          // Continue checking
        }
      }

      docPayloads.push({
        documentId: doc._id.toString(),
        fileName: doc.fileName,
        documentCategory: doc.documentCategory || 'OTHER',
        documentType: doc.documentCategory || 'LEGAL_DOCUMENT',
        pages: extData.pages || [],
        paragraphs: extData.paragraphs || [],
        segments: extData.segments || [],
        existingAnalysis,
      });
    }

    // 9. Invoke AI Comparison Service
    let compResult;
    try {
      compResult = await compareDocumentsContent({
        comparisonType,
        documents: docPayloads,
        title: compTitle,
        options,
      });
    } catch (aiErr) {
      createdComparison.status = 'failed';
      createdComparison.errorCode = aiErr.data?.errorCode || 'AI_SERVICE_ERROR';
      createdComparison.lastError = aiErr.message;
      await createdComparison.save();

      return res.status(aiErr.statusCode || 500).json({
        success: false,
        error: {
          code: aiErr.data?.errorCode || 'COMPARISON_FAILED',
          message: aiErr.message,
        },
      });
    }

    // 10. Persist complete comparison result artifact in Private Storage
    const artifactKey = `${storageKey}.comparison.json`;
    await storageService.saveFile({
      storageKey: artifactKey,
      buffer: Buffer.from(JSON.stringify(compResult)),
    });

    // 11. Update DocumentComparison record in DB
    createdComparison.status = compResult.status || 'completed';
    createdComparison.generationMode = compResult.generationMode || 'DETERMINISTIC_FALLBACK';
    createdComparison.model = compResult.model || 'deterministic-comparator-v1';
    createdComparison.coverage = {
      ...(compResult.coverage || {}),
      hasArtifact: true,
    };
    createdComparison.completedAt = new Date();
    await createdComparison.save();

    // 12. Record audit log
    await recordAuditLog({
      req,
      userId,
      action: 'DOCUMENT_COMPARISON_CREATE',
      resourceType: 'document_comparison',
      resourceId: createdComparison._id.toString(),
      metadata: {
        comparisonType,
        documentIds: documentIds.map(String),
        status: createdComparison.status,
      },
    });

    const populated = await DocumentComparison.findById(createdComparison._id).populate(
      'documentIds',
      'fileName documentCategory fileSizeBytes pageCount'
    );

    return res.status(201).json({
      success: true,
      data: {
        comparison: populated,
        result: compResult,
        disclaimer: MANDATORY_COMPARISON_DISCLAIMER,
      },
      message: 'Document comparison completed successfully',
    });
  } catch (error) {
    if (createdComparison) {
      createdComparison.status = 'failed';
      createdComparison.lastError = error.message;
      await createdComparison.save();
    }
    return res.status(500).json({
      success: false,
      error: {
        code: 'SERVER_ERROR',
        message: 'Failed to create comparison: ' + error.message,
      },
    });
  }
};

/**
 * GET /api/v1/documents/comparisons
 * Lists document comparisons owned by the authenticated user.
 */
export const listComparisons = async (req, res) => {
  try {
    const userId = req.user._id;
    const { caseId } = req.query;

    const query = { ownerId: userId };
    if (caseId && mongoose.Types.ObjectId.isValid(caseId)) {
      query.caseId = caseId;
    }

    const comparisons = await DocumentComparison.find(query)
      .sort({ createdAt: -1 })
      .populate('documentIds', 'fileName documentCategory fileSizeBytes pageCount')
      .lean();

    return res.status(200).json({
      success: true,
      data: comparisons,
      count: comparisons.length,
      disclaimer: MANDATORY_COMPARISON_DISCLAIMER,
    });
  } catch (error) {
    return res.status(500).json({
      success: false,
      error: { code: 'SERVER_ERROR', message: 'Failed to list comparisons: ' + error.message },
    });
  }
};

/**
 * GET /api/v1/documents/comparisons/:comparisonId
 * Retrieves full persisted comparison result artifact.
 */
export const getComparison = async (req, res) => {
  try {
    const { comparisonId } = req.params;
    if (!mongoose.Types.ObjectId.isValid(comparisonId)) {
      return res.status(400).json({
        success: false,
        error: { code: 'INVALID_ID', message: 'Invalid comparison ID format' },
      });
    }

    const comparison = await DocumentComparison.findById(comparisonId).populate(
      'documentIds',
      'fileName documentCategory fileSizeBytes pageCount'
    );

    if (!comparison) {
      return res.status(404).json({
        success: false,
        error: { code: 'COMPARISON_NOT_FOUND', message: 'Document comparison record not found' },
      });
    }

    // Anti-IDOR: Check ownership
    if (!comparison.ownerId.equals(req.user._id)) {
      return res.status(403).json({
        success: false,
        error: { code: 'FORBIDDEN', message: 'You do not have authorization to view this comparison' },
      });
    }

    // Read artifact from storage
    const artifactKey = `${comparison.storageKey}.comparison.json`;
    let resultArtifact = null;
    try {
      const buffer = await storageService.readFile({ storageKey: artifactKey });
      resultArtifact = JSON.parse(buffer.toString('utf-8'));
    } catch {
      return res.status(404).json({
        success: false,
        error: {
          code: 'COMPARISON_ARTIFACT_NOT_FOUND',
          message: 'The comparison result artifact is missing from storage.',
        },
      });
    }

    return res.status(200).json({
      success: true,
      data: {
        comparison,
        result: resultArtifact,
        disclaimer: MANDATORY_COMPARISON_DISCLAIMER,
      },
    });
  } catch (error) {
    return res.status(500).json({
      success: false,
      error: { code: 'SERVER_ERROR', message: 'Failed to retrieve comparison: ' + error.message },
    });
  }
};

/**
 * GET /api/v1/documents/comparisons/:comparisonId/status
 * Retrieves lightweight comparison status and coverage metrics.
 */
export const getComparisonStatus = async (req, res) => {
  try {
    const { comparisonId } = req.params;
    if (!mongoose.Types.ObjectId.isValid(comparisonId)) {
      return res.status(400).json({
        success: false,
        error: { code: 'INVALID_ID', message: 'Invalid comparison ID format' },
      });
    }

    const comparison = await DocumentComparison.findById(comparisonId);
    if (!comparison) {
      return res.status(404).json({
        success: false,
        error: { code: 'COMPARISON_NOT_FOUND', message: 'Document comparison record not found' },
      });
    }

    // Anti-IDOR check
    if (!comparison.ownerId.equals(req.user._id)) {
      return res.status(403).json({
        success: false,
        error: { code: 'FORBIDDEN', message: 'You do not have authorization to view this comparison status' },
      });
    }

    return res.status(200).json({
      success: true,
      data: {
        comparisonId: comparison._id,
        status: comparison.status,
        comparisonVersion: comparison.comparisonVersion,
        generationMode: comparison.generationMode,
        model: comparison.model,
        coverage: comparison.coverage,
        errorCode: comparison.errorCode,
        lastError: comparison.lastError,
        completedAt: comparison.completedAt,
      },
      message: 'Comparison status retrieved',
    });
  } catch (error) {
    return res.status(500).json({
      success: false,
      error: { code: 'SERVER_ERROR', message: 'Failed to retrieve comparison status: ' + error.message },
    });
  }
};

/**
 * POST /api/v1/documents/comparisons/:comparisonId/retry
 * Retries failed or re-executes comparison with concurrency protection.
 */
export const retryComparison = async (req, res) => {
  try {
    const { comparisonId } = req.params;
    if (!mongoose.Types.ObjectId.isValid(comparisonId)) {
      return res.status(400).json({
        success: false,
        error: { code: 'INVALID_ID', message: 'Invalid comparison ID format' },
      });
    }

    const comparison = await DocumentComparison.findById(comparisonId);
    if (!comparison) {
      return res.status(404).json({
        success: false,
        error: { code: 'COMPARISON_NOT_FOUND', message: 'Comparison record not found' },
      });
    }

    if (!comparison.ownerId.equals(req.user._id)) {
      return res.status(403).json({
        success: false,
        error: { code: 'FORBIDDEN', message: 'You do not have permission to retry this comparison' },
      });
    }

    // Concurrency check
    if (comparison.status === 'processing') {
      return res.status(409).json({
        success: false,
        error: {
          code: 'COMPARISON_ALREADY_IN_PROGRESS',
          message: 'Comparison is currently processing. Please wait for it to complete.',
        },
      });
    }

    // Increment version & set status to processing
    comparison.comparisonVersion = (comparison.comparisonVersion || 1) + 1;
    comparison.status = 'processing';
    comparison.errorCode = null;
    comparison.lastError = null;
    await comparison.save();

    // Re-gather documents and invoke
    const documents = await Document.find({ _id: { $in: comparison.documentIds } });
    const docPayloads = [];
    for (const doc of documents) {
      let extData = {};
      try {
        const buf = await storageService.readFile({ storageKey: `${doc.storageKey}.extraction.json` });
        extData = JSON.parse(buf.toString('utf-8'));
      } catch {}

      docPayloads.push({
        documentId: doc._id.toString(),
        fileName: doc.fileName,
        documentCategory: doc.documentCategory || 'OTHER',
        pages: extData.pages || [],
        paragraphs: extData.paragraphs || [],
        segments: extData.segments || [],
      });
    }

    try {
      const compResult = await compareDocumentsContent({
        comparisonType: comparison.comparisonType,
        documents: docPayloads,
        title: comparison.title,
      });

      // Save updated artifact
      const artifactKey = `${comparison.storageKey}.comparison.json`;
      await storageService.saveFile({
        storageKey: artifactKey,
        buffer: Buffer.from(JSON.stringify(compResult)),
      });

      comparison.status = compResult.status || 'completed';
      comparison.generationMode = compResult.generationMode || 'DETERMINISTIC_FALLBACK';
      comparison.model = compResult.model || 'deterministic-comparator-v1';
      comparison.coverage = { ...(compResult.coverage || {}), hasArtifact: true };
      comparison.completedAt = new Date();
      await comparison.save();

      return res.status(200).json({
        success: true,
        data: {
          comparison,
          result: compResult,
          disclaimer: MANDATORY_COMPARISON_DISCLAIMER,
        },
        message: 'Document comparison retried successfully',
      });
    } catch (aiErr) {
      comparison.status = 'failed';
      comparison.errorCode = aiErr.data?.errorCode || 'RETRY_FAILED';
      comparison.lastError = aiErr.message;
      await comparison.save();

      return res.status(aiErr.statusCode || 500).json({
        success: false,
        error: {
          code: aiErr.data?.errorCode || 'RETRY_FAILED',
          message: aiErr.message,
        },
      });
    }
  } catch (error) {
    return res.status(500).json({
      success: false,
      error: { code: 'SERVER_ERROR', message: 'Failed to retry comparison: ' + error.message },
    });
  }
};

/**
 * DELETE /api/v1/documents/comparisons/:comparisonId
 * Deletes a comparison and cleans up its private storage artifact.
 */
export const deleteComparison = async (req, res) => {
  try {
    const { comparisonId } = req.params;
    if (!mongoose.Types.ObjectId.isValid(comparisonId)) {
      return res.status(400).json({
        success: false,
        error: { code: 'INVALID_ID', message: 'Invalid comparison ID format' },
      });
    }

    const comparison = await DocumentComparison.findById(comparisonId);
    if (!comparison) {
      return res.status(404).json({
        success: false,
        error: { code: 'COMPARISON_NOT_FOUND', message: 'Comparison record not found' },
      });
    }

    if (!comparison.ownerId.equals(req.user._id)) {
      return res.status(403).json({
        success: false,
        error: { code: 'FORBIDDEN', message: 'You do not have authorization to delete this comparison' },
      });
    }

    // Delete artifact from storage
    if (comparison.storageKey) {
      try {
        await storageService.deleteFile({ storageKey: `${comparison.storageKey}.comparison.json` });
      } catch (err) {
        console.warn('[Comparison Storage Delete Warning]:', err.message);
      }
    }

    await DocumentComparison.deleteOne({ _id: comparison._id });

    await recordAuditLog({
      req,
      userId: req.user._id,
      action: 'DOCUMENT_COMPARISON_DELETE',
      resourceType: 'document_comparison',
      resourceId: comparison._id.toString(),
    });

    return res.status(200).json({
      success: true,
      message: 'Document comparison and storage artifact deleted successfully',
    });
  } catch (error) {
    return res.status(500).json({
      success: false,
      error: { code: 'SERVER_ERROR', message: 'Failed to delete comparison: ' + error.message },
    });
  }
};
