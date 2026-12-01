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
  summarizeDocument,
  getDocumentSummary,
  getDocumentSummaryStatus,
  retryDocumentSummary,
  analyzeFIR,
  getFIRAnalysis,
  getFIRAnalysisStatus,
  retryFIRAnalysis,
  analyzeLegalNotice,
  getLegalNoticeAnalysis,
  getLegalNoticeAnalysisStatus,
  retryLegalNoticeAnalysis,
  analyzeContract,
  getContractAnalysis,
  getContractAnalysisStatus,
  retryContractAnalysis,
  indexDocument,
  getDocumentIndexingStatus,
} from '../controllers/document.controller.js';
import {
  createChatSession,
  listChatSessions,
  getChatSession,
  deleteChatSession,
  sendMessage,
  getMessages,
} from '../controllers/documentChat.controller.js';
import {
  createComparison,
  listComparisons,
  getComparison,
  getComparisonStatus,
  retryComparison,
  deleteComparison,
} from '../controllers/documentComparison.controller.js';
import { authMiddleware } from '../middleware/auth.middleware.js';
import { requireFeaturePermission } from '../middleware/role.middleware.js';
import { documentUploadMiddleware } from '../middleware/upload.middleware.js';

const router = Router();

// All document operations require authentication
router.use(authMiddleware);
router.param('docId', (req, res, next, docId) => {
  if (typeof docId !== 'string' || !/^[a-f\d]{24}$/i.test(docId)) {
    return res.status(400).json({
      success: false,
      error: { code: 'INVALID_ID', message: 'Invalid document ID format' },
    });
  }
  return next();
});

const requireDocumentStorage = requireFeaturePermission('documentStorage');
const requireDocumentAnalysis = requireFeaturePermission('documentAnalysis');

// ==========================================
// Multi-Document Comparison Routes (Mounted before /:docId to prevent param collisions)
// ==========================================
router.post('/comparisons', requireDocumentAnalysis, createComparison);
router.get('/comparisons', requireDocumentAnalysis, listComparisons);
router.get('/comparisons/:comparisonId', requireDocumentAnalysis, getComparison);
router.get('/comparisons/:comparisonId/status', requireDocumentAnalysis, getComparisonStatus);
router.post('/comparisons/:comparisonId/retry', requireDocumentAnalysis, retryComparison);
router.delete('/comparisons/:comparisonId', requireDocumentAnalysis, deleteComparison);

// ==========================================
// Document Chat Routes (Mounted before /:docId to prevent param collisions)
// ==========================================
router.post('/chat/sessions', requireDocumentAnalysis, createChatSession);
router.get('/chat/sessions', requireDocumentAnalysis, listChatSessions);
router.get('/chat/sessions/:sessionId', requireDocumentAnalysis, getChatSession);
router.delete('/chat/sessions/:sessionId', requireDocumentAnalysis, deleteChatSession);
router.post('/chat/sessions/:sessionId/messages', requireDocumentAnalysis, sendMessage);
router.get('/chat/sessions/:sessionId/messages', requireDocumentAnalysis, getMessages);

// POST /api/v1/documents/upload - Secure authenticated document upload
router.post('/upload', requireDocumentStorage, documentUploadMiddleware, uploadDocument);

// GET /api/v1/documents/ocr-status - Retrieve OCR engine capability status
router.get('/ocr-status', requireDocumentAnalysis, getOcrCapabilities);

// GET /api/v1/documents - List documents owned by user
router.get('/', requireDocumentStorage, listUserDocuments);

// GET /api/v1/documents/:docId - Retrieve document metadata
router.get('/:docId', requireDocumentStorage, getDocumentById);

// POST /api/v1/documents/:docId/process - Trigger text extraction & segmentation
router.post('/:docId/process', requireDocumentAnalysis, processDocument);

// GET /api/v1/documents/:docId/processing-status - Live processing progress & status
router.get('/:docId/processing-status', requireDocumentAnalysis, getProcessingStatus);

// GET /api/v1/documents/:docId/extraction - Structured extraction, paragraphs & tables
router.get('/:docId/extraction', requireDocumentAnalysis, getExtractionMetadata);

// POST /api/v1/documents/:docId/classify - Classify document & extract metadata
router.post('/:docId/classify', requireDocumentAnalysis, classifyDocument);

// GET /api/v1/documents/:docId/classification - Retrieve document classification
router.get('/:docId/classification', requireDocumentAnalysis, getDocumentClassification);

// GET /api/v1/documents/:docId/metadata - Retrieve extracted metadata with field provenance
router.get('/:docId/metadata', requireDocumentAnalysis, getDocumentMetadata);

// POST /api/v1/documents/:docId/summarize - Generate AI document summary
router.post('/:docId/summarize', requireDocumentAnalysis, summarizeDocument);

// GET /api/v1/documents/:docId/summary - Retrieve persisted document summary
router.get('/:docId/summary', requireDocumentAnalysis, getDocumentSummary);

// GET /api/v1/documents/:docId/summary/status - Retrieve document summary status & coverage
router.get('/:docId/summary/status', requireDocumentAnalysis, getDocumentSummaryStatus);

// POST /api/v1/documents/:docId/summary/retry - Retry failed or re-execute summarization
router.post('/:docId/summary/retry', requireDocumentAnalysis, retryDocumentSummary);

// POST /api/v1/documents/:docId/fir-analysis - Deep analysis of FIRs & police complaints
router.post('/:docId/fir-analysis', requireDocumentAnalysis, analyzeFIR);

// GET /api/v1/documents/:docId/fir-analysis - Retrieve full persisted FIR analysis
router.get('/:docId/fir-analysis', requireDocumentAnalysis, getFIRAnalysis);

// GET /api/v1/documents/:docId/fir-analysis/status - Retrieve FIR analysis status & coverage
router.get('/:docId/fir-analysis/status', requireDocumentAnalysis, getFIRAnalysisStatus);

// POST /api/v1/documents/:docId/fir-analysis/retry - Retry failed or re-execute FIR analysis
router.post('/:docId/fir-analysis/retry', requireDocumentAnalysis, retryFIRAnalysis);

// POST /api/v1/documents/:docId/legal-notice-analysis - Deep analysis of legal notices & replies
router.post('/:docId/legal-notice-analysis', requireDocumentAnalysis, analyzeLegalNotice);

// GET /api/v1/documents/:docId/legal-notice-analysis - Retrieve full persisted legal notice analysis
router.get('/:docId/legal-notice-analysis', requireDocumentAnalysis, getLegalNoticeAnalysis);

// GET /api/v1/documents/:docId/legal-notice-analysis/status - Retrieve legal notice analysis status & coverage
router.get('/:docId/legal-notice-analysis/status', requireDocumentAnalysis, getLegalNoticeAnalysisStatus);

// POST /api/v1/documents/:docId/legal-notice-analysis/retry - Retry failed or re-execute legal notice analysis
router.post('/:docId/legal-notice-analysis/retry', requireDocumentAnalysis, retryLegalNoticeAnalysis);

// POST /api/v1/documents/:docId/contract-analysis - Deep analysis of contracts & agreements
router.post('/:docId/contract-analysis', requireDocumentAnalysis, analyzeContract);

// GET /api/v1/documents/:docId/contract-analysis - Retrieve full persisted contract analysis
router.get('/:docId/contract-analysis', requireDocumentAnalysis, getContractAnalysis);

// GET /api/v1/documents/:docId/contract-analysis/status - Retrieve contract analysis status & coverage
router.get('/:docId/contract-analysis/status', requireDocumentAnalysis, getContractAnalysisStatus);

// POST /api/v1/documents/:docId/contract-analysis/retry - Retry failed or re-execute contract analysis
router.post('/:docId/contract-analysis/retry', requireDocumentAnalysis, retryContractAnalysis);

// POST /api/v1/documents/:docId/index - Index document segments for RAG chat
router.post('/:docId/index', requireDocumentAnalysis, indexDocument);

// GET /api/v1/documents/:docId/indexing-status - Retrieve vector indexing status
router.get('/:docId/indexing-status', requireDocumentAnalysis, getDocumentIndexingStatus);

// GET /api/v1/documents/:docId/download - Download raw file binary from private storage
router.get('/:docId/download', requireDocumentStorage, downloadDocument);

// GET /api/v1/documents/:docId/download-url - Generate pre-signed download URL
router.get('/:docId/download-url', requireDocumentStorage, getDownloadUrl);

// DELETE /api/v1/documents/:docId - Delete document metadata and storage file
router.delete('/:docId', requireDocumentStorage, deleteDocument);

export default router;
