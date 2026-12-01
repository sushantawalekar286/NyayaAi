import { randomUUID } from 'node:crypto';
import { analyzeSituationWithAI } from '../services/situationResearch.ai.service.js';

const OPTIONAL_FIELDS = {
  incidentDate: 100,
  location: 500,
  peopleInvolved: 3000,
  actionsTaken: 3000,
  evidenceAvailable: 3000,
};

export const analyzeSituation = async (req, res, next) => {
  const requestId = randomUUID();
  res.setHeader('X-Research-Request-Id', requestId);

  try {
    const body = req.body || {};
    if (
      typeof body.situation !== 'string' ||
      body.situation.trim().length < 10 ||
      body.situation.length > 12000
    ) {
      return res.status(400).json({
        success: false,
        requestId,
        error: {
          code: 'VALIDATION_ERROR',
          message: 'Describe the situation in at least 10 and no more than 12,000 characters.',
        },
      });
    }

    const payload = { situation: body.situation.trim() };
    for (const [field, maxLength] of Object.entries(OPTIONAL_FIELDS)) {
      const value = body[field];
      if (value === undefined || value === null || value === '') continue;
      if (typeof value !== 'string' || value.length > maxLength) {
        return res.status(400).json({
          success: false,
          requestId,
          error: {
            code: 'VALIDATION_ERROR',
            message: `${field} must be text no longer than ${maxLength} characters.`,
          },
        });
      }
      payload[field] = value.trim();
    }

    if (process.env.NODE_ENV === 'development') {
      console.info('[situation-research] request accepted', {
        requestId,
        situationLength: payload.situation.length,
      });
    }

    const result = await analyzeSituationWithAI(payload, requestId);
    return res.status(200).json({
      success: true,
      data: result,
      message: 'Situation-based legal research completed.',
      requestId,
    });
  } catch (error) {
    if (error.statusCode) {
      return res.status(error.statusCode).json({
        success: false,
        requestId,
        error: {
          code: error.statusCode === 503 ? 'AI_SERVICE_UNAVAILABLE' : 'AI_ANALYSIS_FAILED',
          message: error.message,
        },
      });
    }
    return next(error);
  }
};
