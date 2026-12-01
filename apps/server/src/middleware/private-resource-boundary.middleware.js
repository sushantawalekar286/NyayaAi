import mongoose from 'mongoose';
import Case from '../models/Case.js';
import CaseMember from '../models/CaseMember.js';
import Conversation from '../models/Conversation.js';
import VoiceSession from '../models/VoiceSession.js';
import { normalizeRole } from './permission.config.js';

const isAdmin = (user) => normalizeRole(user?.role) === 'Admin';

const denyPrivateResourceAccess = (res) =>
  res.status(403).json({
    success: false,
    error: {
      code: 'FORBIDDEN',
      message: 'You do not have permission to access this private resource.',
    },
  });

const canAccessCase = async (caseId, userId) => {
  const caseDoc = await Case.findById(caseId);
  if (!caseDoc) return true;

  if (caseDoc.ownerId?.toString() === userId.toString()) return true;

  const membership = await CaseMember.findOne({
    caseId,
    userId,
    status: 'Accepted',
  });
  return Boolean(membership);
};

const canLinkAdminResourceToCase = async (caseId, userId) => {
  if (!mongoose.Types.ObjectId.isValid(caseId)) return true;

  const caseDoc = await Case.findById(caseId);
  if (!caseDoc) return true;

  if (caseDoc.ownerId?.toString() === userId.toString()) return true;

  const membership = await CaseMember.findOne({
    caseId,
    userId,
    status: 'Accepted',
  });
  return Boolean(membership);
};

export const chatPrivateResourceBoundary = async (req, res, next) => {
  if (!isAdmin(req.user)) return next();

  try {
    if (req.method === 'POST' && req.path === '/conversations' && req.body?.caseId) {
      const canLink = await canLinkAdminResourceToCase(
        req.body.caseId,
        req.user._id
      );
      if (!canLink) return denyPrivateResourceAccess(res);
      return next();
    }

    const match = req.path.match(/^\/conversations\/([^/]+)(?:\/|$)/);
    if (!match || !mongoose.Types.ObjectId.isValid(match[1])) return next();

    const conversation = await Conversation.findById(match[1]);
    if (!conversation) return next();

    if (conversation.userId?.toString() !== req.user._id.toString()) {
      return denyPrivateResourceAccess(res);
    }

    if (
      conversation.caseId &&
      !(await canAccessCase(conversation.caseId, req.user._id))
    ) {
      return denyPrivateResourceAccess(res);
    }

    return next();
  } catch (error) {
    return next(error);
  }
};

export const voicePrivateResourceBoundary = async (req, res, next) => {
  if (!isAdmin(req.user)) return next();

  try {
    if (req.method === 'POST' && req.path === '/sessions' && req.body?.caseId) {
      const canLink = await canLinkAdminResourceToCase(
        req.body.caseId,
        req.user._id
      );
      if (!canLink) return denyPrivateResourceAccess(res);
      return next();
    }

    const match = req.path.match(/^\/sessions\/([^/]+)(?:\/|$)/);
    if (!match) return next();

    const session = await VoiceSession.findOne({ sessionId: match[1] });
    if (!session) return next();

    if (session.userId?.toString() !== req.user._id.toString()) {
      return denyPrivateResourceAccess(res);
    }

    if (
      session.caseId &&
      !(await canAccessCase(session.caseId, req.user._id))
    ) {
      return denyPrivateResourceAccess(res);
    }

    return next();
  } catch (error) {
    return next(error);
  }
};
