import crypto from 'crypto';
import mongoose from 'mongoose';
import VoiceSession from '../models/VoiceSession.js';
import Case from '../models/Case.js';
import CaseMember from '../models/CaseMember.js';
import {
  endVoiceGeneration,
  interruptVoiceGeneration,
  issueVoiceSessionToken,
  processVoiceTurn as generateVoiceTurn,
  streamVoiceTurn as streamVoiceTurnFromAI,
  transcribeAudio,
} from '../services/voice.ai.service.js';

/**
 * Extract recent conversation turns for AI context while avoiding repeating
 * the current user turn if /transcribe already persisted it.
 */
const buildVoiceHistory = (turns = [], currentTranscript = '') => {
  if (!Array.isArray(turns) || turns.length === 0) return [];
  let trimmed = [...turns];
  const last = trimmed[trimmed.length - 1];
  if (
    last &&
    last.role === 'user' &&
    last.transcript?.trim().toLowerCase() === currentTranscript.trim().toLowerCase()
  ) {
    trimmed = trimmed.slice(0, -1);
  }
  return trimmed.slice(-10).map((t) => ({
    role: t.role === 'assistant' ? 'assistant' : 'user',
    content: t.transcript,
  }));
};

/**
 * Initialize a new authenticated real-time voice session.
 * POST /api/v1/voice/sessions
 */
export const createVoiceSession = async (req, res, next) => {
  try {
    if (!req.body || typeof req.body !== 'object' || Array.isArray(req.body)) {
      return res.status(400).json({
        success: false,
        error: 'Invalid voice session request body',
      });
    }

    const { caseId, language = 'English', browserAudioConstraints = {} } = req.body;

    if (
      !browserAudioConstraints ||
      typeof browserAudioConstraints !== 'object' ||
      Array.isArray(browserAudioConstraints) ||
      ['noiseSuppression', 'echoCancellation', 'autoGainControl'].some(
        (key) =>
          browserAudioConstraints[key] !== undefined &&
          typeof browserAudioConstraints[key] !== 'boolean'
      )
    ) {
      return res.status(400).json({
        success: false,
        error: 'Invalid browser audio constraints',
      });
    }

    if (caseId) {
      if (!mongoose.Types.ObjectId.isValid(caseId)) {
        return res.status(400).json({
          success: false,
          error: 'Invalid caseId format',
        });
      }

      const caseDoc = await Case.findById(caseId);
      if (!caseDoc) {
        return res.status(404).json({
          success: false,
          error: 'Referenced case does not exist',
        });
      }

      const isOwner = caseDoc.ownerId.toString() === req.user._id.toString();
      if (!isOwner) {
        const isMember = await CaseMember.findOne({
          caseId,
          userId: req.user._id,
          status: 'accepted',
        });
        if (!isMember && req.user.role !== 'Admin') {
          return res.status(403).json({
            success: false,
            error: 'You do not have permission to attach voice sessions to this case',
          });
        }
      }
    }

    const sessionId = `vs_${Date.now()}_${crypto.randomBytes(4).toString('hex')}`;
    const tokenData = await issueVoiceSessionToken({
      sessionId,
      userId: req.user._id.toString(),
      caseId: caseId || null,
    });

    const session = await VoiceSession.create({
      sessionId,
      userId: req.user._id,
      caseId: caseId || null,
      language: ['English', 'Hindi', 'Marathi', 'Bengali', 'Tamil', 'Telugu', 'Gujarati'].includes(language)
        ? language
        : 'English',
      status: 'active',
      startedAt: new Date(),
      metadata: {
        browserAudioConstraints,
        noiseSuppressionEnabled: browserAudioConstraints.noiseSuppression !== false,
      },
    });

    return res.status(201).json({
      success: true,
      data: {
        sessionId: session.sessionId,
        sessionToken: tokenData.sessionToken,
        userId: req.user._id,
        status: session.status,
        language: session.language,
        startedAt: session.startedAt,
        caseId: session.caseId,
      },
    });
  } catch (error) {
    next(error);
  }
};

/**
 * Submit a recognized voice transcript through Node to the internal AI service.
 * POST /api/v1/voice/sessions/:sessionId/turns
 */
export const processVoiceTurn = async (req, res, next) => {
  try {
    const transcript = req.body?.transcript;
    if (
      typeof transcript !== 'string' ||
      !transcript.trim() ||
      transcript.trim().length > 4000
    ) {
      return res.status(400).json({
        success: false,
        error: 'Transcript must contain between 1 and 4000 characters',
      });
    }

    const session = await VoiceSession.findOne({
      sessionId: req.params.sessionId,
      status: 'active',
    });
    if (!session) {
      return res.status(404).json({
        success: false,
        error: 'Active voice session not found',
      });
    }

    if (
      session.userId.toString() !== req.user._id.toString() &&
      req.user.role !== 'Admin'
    ) {
      return res.status(403).json({
        success: false,
        error: 'You do not have permission to use this voice session',
      });
    }

    const requestController = new AbortController();
    req.on('aborted', () => requestController.abort());
    res.on('close', () => {
      if (!res.writableEnded) requestController.abort();
    });

    let aiResult;
    try {
      const history = buildVoiceHistory(session.turns, transcript);
      aiResult = await generateVoiceTurn({
        sessionId: session.sessionId,
        userId: session.userId.toString(),
        caseId: session.caseId?.toString() || null,
        language: session.language,
        transcript: transcript.trim(),
        history,
        signal: requestController.signal,
      });
    } catch (error) {
      if (requestController.signal.aborted || req.aborted || res.destroyed) return;
      throw error;
    }

    if (!aiResult?.response) {
      return res.status(502).json({
        success: false,
        error: 'Voice AI returned no response',
      });
    }

    const timestamp = new Date();
    // Check if the user turn was already persisted by transcribeVoiceAudio to avoid duplicates
    const existingUserTurn = session.turns
      ?.slice(-5)
      .reverse()
      .find(
        (t) =>
          t.role === 'user' &&
          t.transcript.trim().toLowerCase() === transcript.trim().toLowerCase()
      );

    const userTurn = existingUserTurn
      ? {
          turnId: existingUserTurn.turnId,
          role: existingUserTurn.role,
          transcript: existingUserTurn.transcript,
          timestamp: existingUserTurn.timestamp,
        }
      : {
          turnId: crypto.randomUUID(),
          role: 'user',
          transcript: aiResult.transcript || transcript.trim(),
          timestamp,
        };

    const assistantTurn = {
      turnId: crypto.randomUUID(),
      role: 'assistant',
      transcript: aiResult.response,
      sources: Array.isArray(aiResult.sources) ? aiResult.sources : [],
      timestamp: new Date(),
      latencyMs: aiResult.latencyMetrics?.timeToFirstAudioMs || null,
    };

    const turnsToPush = existingUserTurn ? [assistantTurn] : [userTurn, assistantTurn];

    const updatedSession = await VoiceSession.findOneAndUpdate(
      { _id: session._id, status: 'active' },
      {
        $push: {
          turns: {
            $each: turnsToPush,
          },
        },
        ...(aiResult.latencyMetrics
          ? {
              $set: {
                latencyMetrics: {
                  ...session.latencyMetrics?.toObject?.(),
                  ...aiResult.latencyMetrics,
                },
              },
            }
          : {}),
      },
      { new: true }
    ).lean();

    if (!updatedSession) {
      return res.status(409).json({
        success: false,
        error: 'Voice session ended before the response could be saved',
      });
    }

    return res.status(200).json({
      success: true,
      data: {
        sessionId: session.sessionId,
        userTurn,
        assistantTurn,
        sources: assistantTurn.sources,
        sourcePanel: aiResult.sourcePanel || {
          sources: assistantTurn.sources,
          citations: [],
        },
        latencyMetrics: aiResult.latencyMetrics || {},
      },
    });
  } catch (error) {
    next(error);
  }
};

/**
 * Stream a recognized voice transcript turn via Server-Sent Events (SSE)
 * so the frontend can speak clauses incrementally with low latency.
 * POST /api/v1/voice/sessions/:sessionId/turns/stream
 */
export const streamVoiceTurn = async (req, res, next) => {
  try {
    const transcript = req.body?.transcript;
    if (
      typeof transcript !== 'string' ||
      !transcript.trim() ||
      transcript.trim().length > 4000
    ) {
      return res.status(400).json({
        success: false,
        error: 'Transcript must contain between 1 and 4000 characters',
      });
    }

    const session = await VoiceSession.findOne({
      sessionId: req.params.sessionId,
      status: 'active',
    });
    if (!session) {
      return res.status(404).json({
        success: false,
        error: 'Active voice session not found',
      });
    }

    if (
      session.userId.toString() !== req.user._id.toString() &&
      req.user.role !== 'Admin'
    ) {
      return res.status(403).json({
        success: false,
        error: 'You do not have permission to use this voice session',
      });
    }

    const cleanTranscript = transcript.trim();
    const history = buildVoiceHistory(session.turns, cleanTranscript);

    const existingUserTurn = session.turns
      ?.slice(-5)
      .reverse()
      .find(
        (t) =>
          t.role === 'user' &&
          t.transcript.trim().toLowerCase() === cleanTranscript.toLowerCase()
      );

    const userTurn = existingUserTurn
      ? {
          turnId: existingUserTurn.turnId,
          role: existingUserTurn.role,
          transcript: existingUserTurn.transcript,
          timestamp: existingUserTurn.timestamp,
        }
      : {
          turnId: crypto.randomUUID(),
          role: 'user',
          transcript: cleanTranscript,
          timestamp: new Date(),
        };

    let aiStream = null;
    const requestController = new AbortController();
    let clientDisconnected = false;
    const handleAbort = () => {
      if (clientDisconnected) return;
      clientDisconnected = true;
      requestController.abort();
      if (aiStream && typeof aiStream.destroy === 'function') {
        aiStream.destroy();
      }
      interruptVoiceGeneration(session.sessionId).catch(() => {});
    };
    req.on('aborted', handleAbort);
    res.on('close', () => {
      if (!res.writableEnded) handleAbort();
    });

    try {
      aiStream = await streamVoiceTurnFromAI({
        sessionId: session.sessionId,
        userId: session.userId.toString(),
        caseId: session.caseId?.toString() || null,
        language: session.language,
        transcript: cleanTranscript,
        history,
        signal: requestController.signal,
      });
    } catch (error) {
      if (requestController.signal.aborted || req.aborted || res.destroyed) return;
      throw error;
    }

    res.setHeader('Content-Type', 'text/event-stream; charset=utf-8');
    res.setHeader('Cache-Control', 'no-cache, no-transform');
    res.setHeader('Connection', 'keep-alive');
    res.setHeader('X-Accel-Buffering', 'no');
    res.flushHeaders?.();

    const writeEvent = (eventName, payload) => {
      if (res.writableEnded || res.destroyed || clientDisconnected) return;
      res.write(`event: ${eventName}\ndata: ${JSON.stringify(payload)}\n\n`);
    };

    writeEvent('turn_start', { sessionId: session.sessionId, userTurn });

    let sseBuffer = '';
    const collectedClauses = [];
    let visualSourcesPayload = null;
    let completionPayload = null;
    let streamErrored = false;

    const handleFrame = (frame) => {
      let eventName = 'message';
      const dataLines = [];
      for (const line of frame.split('\n')) {
        if (line.startsWith('event:')) eventName = line.slice(6).trim();
        else if (line.startsWith('data:')) dataLines.push(line.slice(5).trimStart());
      }
      const rawData = dataLines.join('\n').trim();
      if (!rawData) return;

      let parsed;
      try {
        parsed = JSON.parse(rawData);
      } catch {
        return;
      }

      if (eventName === 'clause' && parsed.text) {
        collectedClauses.push(parsed.text);
        writeEvent('clause', parsed);
      } else if (eventName === 'rag_status' || eventName === 'tts_status' || eventName === 'state_change') {
        writeEvent('status', parsed);
      } else if (eventName === 'visual_sources') {
        visualSourcesPayload = {
          sources: Array.isArray(parsed.sources) ? parsed.sources : [],
          relevantSections: parsed.relevantSections || [],
          citations: parsed.citations || [],
          disclaimer: parsed.disclaimer,
        };
        writeEvent('visual_sources', visualSourcesPayload);
      } else if (eventName === 'turn_complete') {
        completionPayload = parsed;
      } else if (eventName === 'error') {
        streamErrored = true;
        writeEvent('error', parsed);
      }
    };

    aiStream.on('data', (chunk) => {
      if (clientDisconnected) return;
      sseBuffer += chunk.toString('utf8').replace(/\r\n/g, '\n');
      let boundary = sseBuffer.indexOf('\n\n');
      while (boundary !== -1) {
        const frame = sseBuffer.slice(0, boundary);
        sseBuffer = sseBuffer.slice(boundary + 2);
        handleFrame(frame);
        boundary = sseBuffer.indexOf('\n\n');
      }
    });

    aiStream.on('end', async () => {
      if (sseBuffer.trim() && !clientDisconnected) {
        handleFrame(sseBuffer);
        sseBuffer = '';
      }
      if (clientDisconnected || streamErrored) {
        if (!res.writableEnded) res.end();
        return;
      }

      const finalText = (
        completionPayload?.transcript || collectedClauses.join(' ')
      ).trim();

      if (!finalText) {
        writeEvent('error', {
          code: 'VOICE_EMPTY_RESPONSE',
          message: 'Voice AI returned no response.',
        });
        if (!res.writableEnded) res.end();
        return;
      }

      const latencyMetrics = completionPayload?.latencyMetrics || {};
      const sources = visualSourcesPayload?.sources || [];
      const assistantTurn = {
        turnId: crypto.randomUUID(),
        role: 'assistant',
        transcript: finalText,
        sources,
        timestamp: new Date(),
        latencyMs: latencyMetrics?.timeToFirstAudioMs || null,
      };

      const turnsToPush = existingUserTurn ? [assistantTurn] : [userTurn, assistantTurn];

      try {
        await VoiceSession.findOneAndUpdate(
          { _id: session._id, status: 'active' },
          {
            $push: { turns: { $each: turnsToPush } },
            ...(Object.keys(latencyMetrics).length > 0
              ? {
                  $set: {
                    latencyMetrics: {
                      ...session.latencyMetrics?.toObject?.(),
                      ...latencyMetrics,
                    },
                  },
                }
              : {}),
          },
          { new: true }
        );
      } catch (dbErr) {
        console.warn('[Voice] Failed saving streamed turns to MongoDB:', dbErr.message);
      }

      writeEvent('turn_complete', {
        sessionId: session.sessionId,
        userTurn,
        assistantTurn,
        sources,
        sourcePanel: visualSourcesPayload || { sources, citations: [] },
        latencyMetrics,
      });
      if (!res.writableEnded) res.end();
    });

    aiStream.on('error', (err) => {
      if (!clientDisconnected) {
        writeEvent('error', {
          code: 'VOICE_STREAM_ERROR',
          message: err?.message || 'Voice AI stream failed.',
        });
      }
      if (!res.writableEnded) res.end();
    });
  } catch (error) {
    if (!res.headersSent) {
      next(error);
    } else if (!res.writableEnded) {
      res.end();
    }
  }
};

/**
 * Transcribe audio recording using local Whisper STT via the AI service.
 * POST /api/v1/voice/sessions/:sessionId/transcribe
 */
export const transcribeVoiceAudio = async (req, res, next) => {
  try {
    const { sessionId } = req.params;

    const session = await VoiceSession.findOne({
      sessionId,
      status: 'active',
    });
    if (!session) {
      return res.status(404).json({
        success: false,
        error: 'Active voice session not found',
      });
    }

    if (
      session.userId.toString() !== req.user._id.toString() &&
      req.user.role !== 'Admin'
    ) {
      return res.status(403).json({
        success: false,
        error: 'You do not have permission to use this voice session',
      });
    }

    if (!req.file || !req.file.buffer || req.file.buffer.length < 50) {
      return res.status(400).json({
        success: false,
        error: 'No audio data provided or audio is too short',
      });
    }

    const maxBytes = 25 * 1024 * 1024;
    if (req.file.buffer.length > maxBytes) {
      return res.status(413).json({
        success: false,
        error: `Audio file too large (${Math.round(req.file.buffer.length / (1024 * 1024))} MB). Maximum is 25 MB.`,
      });
    }

    const controller = new AbortController();
    req.on('aborted', () => controller.abort());
    res.on('close', () => {
      if (!res.writableEnded) controller.abort();
    });

    let sttResult;
    try {
      sttResult = await transcribeAudio({
        audioBuffer: req.file.buffer,
        mimeType: req.file.mimetype || 'audio/webm',
        language: session.language || 'English',
        signal: controller.signal,
      });
    } catch (error) {
      if (controller.signal.aborted || req.aborted) return;
      throw error;
    }

    const recognizedText = sttResult?.transcript?.trim() || '';
    let userTurn = null;

    if (recognizedText) {
      userTurn = {
        turnId: crypto.randomUUID(),
        role: 'user',
        transcript: recognizedText,
        timestamp: new Date(),
      };

      const writeResult = await VoiceSession.findOneAndUpdate(
        { _id: session._id, status: 'active' },
        {
          $push: {
            turns: userTurn,
          },
        },
        { new: true }
      );

      if (!writeResult) {
        return res.status(409).json({
          success: false,
          error: 'Voice session ended before transcript could be stored',
        });
      }
    }

    return res.status(200).json({
      success: true,
      data: {
        sessionId,
        transcript: recognizedText,
        userTurn,
        language: session.language,
        empty: !recognizedText,
        persisted: Boolean(userTurn),
        provider: 'local-whisper-tiny',
      },
    });
  } catch (error) {
    next(error);
  }
};

/**
 * List voice sessions for the authenticated user.
 * GET /api/v1/voice/sessions
 */
export const getVoiceSessions = async (req, res, next) => {
  try {
    const filter = { userId: req.user._id };
    if (req.query.caseId && mongoose.Types.ObjectId.isValid(req.query.caseId)) {
      filter.caseId = req.query.caseId;
    }

    const page = Math.max(1, parseInt(req.query.page, 10) || 1);
    const limit = Math.min(50, Math.max(1, parseInt(req.query.limit, 10) || 20));
    const skip = (page - 1) * limit;

    const [sessions, total] = await Promise.all([
      VoiceSession.find(filter)
        .sort({ startedAt: -1 })
        .skip(skip)
        .limit(limit)
        .populate('caseId', 'title caseRefNumber')
        .lean(),
      VoiceSession.countDocuments(filter),
    ]);

    return res.status(200).json({
      success: true,
      data: sessions,
      pagination: {
        page,
        limit,
        total,
        pages: Math.ceil(total / limit),
      },
    });
  } catch (error) {
    next(error);
  }
};

/**
 * Retrieve voice session by ID.
 * GET /api/v1/voice/sessions/:sessionId
 */
export const getVoiceSessionById = async (req, res, next) => {
  try {
    const { sessionId } = req.params;

    const session = await VoiceSession.findOne({ sessionId })
      .populate('caseId', 'title caseRefNumber court')
      .lean();

    if (!session) {
      return res.status(404).json({
        success: false,
        error: 'Voice session not found',
      });
    }

    if (
      session.userId.toString() !== req.user._id.toString() &&
      req.user.role !== 'Admin'
    ) {
      return res.status(403).json({
        success: false,
        error: 'You do not have permission to view this voice session',
      });
    }

    return res.status(200).json({
      success: true,
      data: session,
    });
  } catch (error) {
    next(error);
  }
};

/**
 * Signal barge-in interruption on active voice session.
 * POST /api/v1/voice/sessions/:sessionId/interrupt
 */
export const interruptVoiceSession = async (req, res, next) => {
  try {
    const { sessionId } = req.params;
    const { turnId, timestamp = Date.now() } = req.body;

    const session = await VoiceSession.findOne({ sessionId });
    if (!session) {
      return res.status(404).json({
        success: false,
        error: 'Voice session not found',
      });
    }

    if (
      session.userId.toString() !== req.user._id.toString() &&
      req.user.role !== 'Admin'
    ) {
      return res.status(403).json({
        success: false,
        error: 'You do not have permission to interrupt this voice session',
      });
    }

    let aiInterruptForwarded = true;
    try {
      await interruptVoiceGeneration(sessionId);
    } catch (error) {
      aiInterruptForwarded = false;
      console.warn(
        '[Voice] AI interruption relay failed:',
        error.code || error.statusCode || 'VOICE_AI_UNAVAILABLE'
      );
    }

    // Record interruption event
    await VoiceSession.findOneAndUpdate(
      { sessionId },
      {
        $set: {
          'latencyMetrics.interruptionLatencyMs': Date.now() - (timestamp || Date.now()),
        },
      }
    );

    return res.status(200).json({
      success: true,
      message: 'Interruption recorded and buffers flushed',
      sessionId,
      turnId,
      aiInterruptForwarded,
    });
  } catch (error) {
    next(error);
  }
};

/**
 * Conclude voice session and persist final turns and latency metrics.
 * POST /api/v1/voice/sessions/:sessionId/end
 */
export const endVoiceSession = async (req, res, next) => {
  try {
    const { sessionId } = req.params;
    const { turns = [], latencyMetrics = {} } = req.body;

    const session = await VoiceSession.findOne({ sessionId });
    if (!session) {
      return res.status(404).json({
        success: false,
        error: 'Voice session not found',
      });
    }

    if (
      session.userId.toString() !== req.user._id.toString() &&
      req.user.role !== 'Admin'
    ) {
      return res.status(403).json({
        success: false,
        error: 'You do not have permission to end this voice session',
      });
    }

    const endedAt = new Date();
    const durationSeconds = Math.max(
      0,
      Math.round((endedAt.getTime() - new Date(session.startedAt).getTime()) / 1000)
    );

    const updatedSession = await VoiceSession.findOneAndUpdate(
      { sessionId },
      {
        $set: {
          status: 'completed',
          endedAt,
          durationSeconds,
          ...(Array.isArray(turns) && turns.length > 0 ? { turns } : {}),
          latencyMetrics: {
            ...session.latencyMetrics,
            ...latencyMetrics,
          },
        },
      },
      { new: true }
    ).lean();

    try {
      await endVoiceGeneration(sessionId);
    } catch (error) {
      console.warn(
        '[Voice] AI session cleanup failed:',
        error.code || error.statusCode || 'VOICE_AI_UNAVAILABLE'
      );
    }

    return res.status(200).json({
      success: true,
      data: updatedSession,
    });
  } catch (error) {
    next(error);
  }
};

/**
 * Retrieve verified transcript turns of a completed voice session.
 * GET /api/v1/voice/sessions/:sessionId/transcript
 */
export const getVoiceSessionTranscript = async (req, res, next) => {
  try {
    const { sessionId } = req.params;

    const session = await VoiceSession.findOne({ sessionId }).lean();
    if (!session) {
      return res.status(404).json({
        success: false,
        error: 'Voice session not found',
      });
    }

    if (
      session.userId.toString() !== req.user._id.toString() &&
      req.user.role !== 'Admin'
    ) {
      return res.status(403).json({
        success: false,
        error: 'You do not have permission to access this voice transcript',
      });
    }

    return res.status(200).json({
      success: true,
      data: {
        sessionId: session.sessionId,
        language: session.language,
        startedAt: session.startedAt,
        durationSeconds: session.durationSeconds,
        turns: session.turns || [],
        latencyMetrics: session.latencyMetrics || {},
      },
    });
  } catch (error) {
    next(error);
  }
};
