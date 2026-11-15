import { Router } from 'express';
import {
  uploadDocument,
  listUserDocuments,
  getDocumentById,
  downloadDocument,
  getDownloadUrl,
  deleteDocument,
  processDocument,
  getProcessingStatus,
  getExtractionMetadata,
  getOcrCapabilities,
  classifyDocument,
  getDocumentClassification,
  getDocumentMetadata,
} from '../controllers/document.controller.js';
import { authMiddleware } from '../middleware/auth.middleware.js';
import { documentUploadMiddleware } from '../middleware/upload.middleware.js';

const router = Router();

// All document operations require authentication
router.use(authMiddleware);

// POST /api/v1/documents/upload - Secure authenticated document upload
router.post('/upload', documentUploadMiddleware, uploadDocument);

// GET /api/v1/documents/ocr-status - Retrieve OCR engine capability status
router.get('/ocr-status', getOcrCapabilities);

// GET /api/v1/documents - List documents owned by user
router.get('/', listUserDocuments);

// GET /api/v1/documents/:docId - Retrieve document metadata
router.get('/:docId', getDocumentById);

// POST /api/v1/documents/:docId/process - Trigger text extraction & segmentation
router.post('/:docId/process', processDocument);

// GET /api/v1/documents/:docId/processing-status - Live processing progress & status
router.get('/:docId/processing-status', getProcessingStatus);

// GET /api/v1/documents/:docId/extraction - Structured extraction, paragraphs & tables
router.get('/:docId/extraction', getExtractionMetadata);

// POST /api/v1/documents/:docId/classify - Classify document & extract metadata
router.post('/:docId/classify', classifyDocument);

// GET /api/v1/documents/:docId/classification - Retrieve document classification
router.get('/:docId/classification', getDocumentClassification);

// GET /api/v1/documents/:docId/metadata - Retrieve extracted metadata with field provenance
router.get('/:docId/metadata', getDocumentMetadata);

// GET /api/v1/documents/:docId/download - Download raw file binary from private storage
router.get('/:docId/download', downloadDocument);

// GET /api/v1/documents/:docId/download-url - Generate pre-signed download URL
router.get('/:docId/download-url', getDownloadUrl);

// DELETE /api/v1/documents/:docId - Delete document metadata and storage file
router.delete('/:docId', deleteDocument);

export default router;
