import crypto from 'crypto';
import mongoose from 'mongoose';
import VoiceSession from '../models/VoiceSession.js';
import Case from '../models/Case.js';
import CaseMember from '../models/CaseMember.js';

/**
 * Initialize a new authenticated real-time voice session.
 * POST /api/v1/voice/sessions
 */
export const createVoiceSession = async (req, res, next) => {
  try {
    const { caseId, language = 'English', browserAudioConstraints = {} } = req.body;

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