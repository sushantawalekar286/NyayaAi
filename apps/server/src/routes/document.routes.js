import { Router } from 'express';
import {
  getDocumentById,
  getDownloadUrl,
  deleteDocument,
} from '../controllers/document.controller.js';
import { authMiddleware } from '../middleware/auth.middleware.js';

const router = Router();

// All document metadata queries require authentication
router.use(authMiddleware);

router.get('/:docId', getDocumentById);
router.get('/:docId/download-url', getDownloadUrl);
router.delete('/:docId', deleteDocument);

export default router;
