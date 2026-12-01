import { Router } from 'express';
import multer from 'multer';
import {
  createVoiceSession,
  getVoiceSessions,
  getVoiceSessionById,
  interruptVoiceSession,
  processVoiceTurn,
  streamVoiceTurn,
  endVoiceSession,
  getVoiceSessionTranscript,
  transcribeVoiceAudio,
} from '../controllers/voice.controller.js';
import { authMiddleware } from '../middleware/auth.middleware.js';

const router = Router();

// Multer: in-memory storage for audio uploads (25 MB limit, audio/* only)
const audioUpload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 25 * 1024 * 1024 },
  fileFilter: (_req, file, cb) => {
    if (file.mimetype && file.mimetype.startsWith('audio/')) {
      cb(null, true);
    } else {
      cb(new Error('Only audio files are accepted for transcription'));
    }
  },
});

// All voice session operations require an authenticated session
router.use(authMiddleware);

router.post('/sessions', createVoiceSession);
router.get('/sessions', getVoiceSessions);
router.get('/sessions/:sessionId', getVoiceSessionById);
router.post('/sessions/:sessionId/turns', processVoiceTurn);
router.post('/sessions/:sessionId/turns/stream', streamVoiceTurn);
router.post('/sessions/:sessionId/transcribe', audioUpload.single('audio'), transcribeVoiceAudio);
router.post('/sessions/:sessionId/interrupt', interruptVoiceSession);
router.post('/sessions/:sessionId/end', endVoiceSession);
router.get('/sessions/:sessionId/transcript', getVoiceSessionTranscript);

export default router;