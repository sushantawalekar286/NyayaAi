import { Router } from 'express';
import {
  createVoiceSession,
  getVoiceSessions,
  getVoiceSessionById,
  interruptVoiceSession,
  endVoiceSession,
  getVoiceSessionTranscript,
} from '../controllers/voice.controller.js';
import { authMiddleware } from '../middleware/auth.middleware.js';

const router = Router();

// All voice session operations require an authenticated session
router.use(authMiddleware);

router.post('/sessions', createVoiceSession);
router.get('/sessions', getVoiceSessions);
router.get('/sessions/:sessionId', getVoiceSessionById);
router.post('/sessions/:sessionId/interrupt', interruptVoiceSession);
router.post('/sessions/:sessionId/end', endVoiceSession);
router.get('/sessions/:sessionId/transcript', getVoiceSessionTranscript);

export default router;