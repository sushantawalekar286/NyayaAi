import { Router } from 'express';
import {
  getConversations,
  createConversation,
  getConversationById,
  sendMessage,
  deleteConversation,
  getVectorStatus,
} from '../controllers/chat.controller.js';
import { authMiddleware } from '../middleware/auth.middleware.js';

const router = Router();

// All chat and conversation operations require authenticated session
router.use(authMiddleware);

// Diagnostic vector engine status
router.get('/vector-status', getVectorStatus);

// Conversation management
router.get('/conversations', getConversations);
router.post('/conversations', createConversation);
router.get('/conversations/:convId', getConversationById);
router.delete('/conversations/:convId', deleteConversation);

// Thread messaging and AI RAG invocation
router.post('/conversations/:convId/messages', sendMessage);

export default router;
