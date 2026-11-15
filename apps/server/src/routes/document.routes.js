import { Router } from 'express';
import {
  uploadDocument,
  listUserDocuments,
  getDocumentById,
  downloadDocument,
  getDownloadUrl,
  deleteDocument,
} from '../controllers/document.controller.js';
import { authMiddleware } from '../middleware/auth.middleware.js';
import { documentUploadMiddleware } from '../middleware/upload.middleware.js';

const router = Router();

// All document operations require authentication
router.use(authMiddleware);

// POST /api/v1/documents/upload - Secure authenticated document upload
router.post('/upload', documentUploadMiddleware, uploadDocument);

// GET /api/v1/documents - List documents owned by user
router.get('/', listUserDocuments);

// GET /api/v1/documents/:docId - Retrieve document metadata
router.get('/:docId', getDocumentById);

// GET /api/v1/documents/:docId/download - Download raw file binary from private storage
router.get('/:docId/download', downloadDocument);

// GET /api/v1/documents/:docId/download-url - Generate pre-signed download URL
router.get('/:docId/download-url', getDownloadUrl);

// DELETE /api/v1/documents/:docId - Delete document metadata and storage file
router.delete('/:docId', deleteDocument);

export default router;
