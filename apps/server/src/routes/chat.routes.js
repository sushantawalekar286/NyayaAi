import { Router } from 'express';
import {
  getConversations,
  createConversation,
  getConversationById,
  updateConversation,
  deleteConversation,
  sendMessage,
  stopGeneration,
  regenerateMessage,
  getVectorStatus,
} from '../controllers/chat.controller.js';
import { authMiddleware } from '../middleware/auth.middleware.js';

const router = Router();

// All chat and conversation operations require an authenticated session
router.use(authMiddleware);

// Diagnostic vector engine status
router.get('/vector-status', getVectorStatus);

// Conversation management
router.get('/conversations', getConversations);
router.post('/conversations', createConversation);
router.get('/conversations/:convId', getConversationById);
router.patch('/conversations/:convId', updateConversation);
router.delete('/conversations/:convId', deleteConversation);

// Thread messaging, streaming, stop, and regenerate
router.post('/conversations/:convId/messages', sendMessage);
router.post('/conversations/:convId/stop', stopGeneration);
router.post('/conversations/:convId/messages/:messageId/regenerate', regenerateMessage);

export default router;