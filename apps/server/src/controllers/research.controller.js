import mongoose from 'mongoose';
import Case from '../models/Case.js';
import CaseMember from '../models/CaseMember.js';
import { synthesizeLegalResearch } from '../services/ai.service.js';
import { recordAuditLog } from '../utils/audit.util.js';

/**
 * Synthesize Grounded Legal Research Memorandum
 * POST /api/v1/research/assistant
 */
export const synthesizeResearch = async (req, res, next) => {
  try {
    const {
      query,
      caseId,
      courtFilter,
      includeStatutes = true,
      includeJudgments = true,
      limit = 5,
    } = req.body;

    if (!query || typeof query !== 'string' || query.trim().length < 3) {
      return res.status(400).json({
        success: false,
        error: {
          code: 'VALIDATION_ERROR',
          message: 'A valid research query of at least 3 characters is required',
        },
      });
    }

    const cleanQuery = query.trim();
    let verifiedCaseContext = null;

    // Tenancy & Authorization Verification when caseId is supplied
    if (caseId) {
      if (
        typeof caseId !== 'string' ||
        !/^[a-f\d]{24}$/i.test(caseId) ||
        !mongoose.Types.ObjectId.isValid(caseId)
      ) {
        return res.status(400).json({
          success: false,
          error: {
            code: 'INVALID_ID',
            message: 'Invalid case identifier format',
          },
        });
      }

      const caseDoc = await Case.findById(caseId);
      if (!caseDoc) {
        return res.status(404).json({
          success: false,
          error: {
            code: 'CASE_NOT_FOUND',
            message: 'Specified legal case matter was not found',
          },
        });
      }

      const userId = req.user._id;
      const isOwner = caseDoc.ownerId.equals(userId);

      if (!isOwner) {
        const membership = await CaseMember.findOne({
          caseId: caseDoc._id,
          userId,
          status: 'Accepted',
        });

        const hasPermission =
          membership &&
          Array.isArray(membership.permissions) &&
          membership.permissions.includes('view_research');

        if (!hasPermission) {
          await recordAuditLog({
            req,
            userId,
            action: 'UNAUTHORIZED_CASE_RESEARCH_ATTEMPT',
            resourceType: 'case',
            resourceId: String(caseId),
            metadata: { attemptedQuery: cleanQuery },
          });

          return res.status(403).json({
            success: false,
            error: {
              code: 'FORBIDDEN',
              message: 'You do not have permission to conduct legal research for this case matter',
            },
          });
        }
      }

      verifiedCaseContext = {
        title: caseDoc.title,
        court: caseDoc.court,
        caseType: caseDoc.caseType,
        description: caseDoc.description,
      };
    }

    // Call Internal Python AI Service
    let result = null;
    try {
      result = await synthesizeLegalResearch({
        query: cleanQuery,
        caseId: caseId || null,
        caseContext: verifiedCaseContext,
        courtFilter,
        includeStatutes: Boolean(includeStatutes),
        includeJudgments: Boolean(includeJudgments),
        limit: Math.min(20, Math.max(1, parseInt(limit, 10) || 5)),
      });
    } catch (aiError) {
      console.warn('[Research Assistant AI Service Unavailable]', {
        errorType: aiError.name,
        errorCode: aiError.code || 'AI_RESEARCH_ERROR',
        upstreamStatus: aiError.upstreamStatus || aiError.statusCode || null,
      });
      const statusCode =
        Number.isInteger(aiError.statusCode) && aiError.statusCode >= 500
          ? aiError.statusCode
          : 503;
      return res.status(statusCode).json({
        success: false,
        error: {
          code: statusCode === 503 ? 'AI_SERVICE_UNAVAILABLE' : 'AI_RESEARCH_FAILED',
          message: aiError.message || 'Legal research failed; no research analysis was generated.',
        },
      });
    }

    // Record immutable audit log
    await recordAuditLog({
      req,
      userId: req.user._id,
      action: 'LEGAL_RESEARCH_QUERY',
      resourceType: caseId ? 'case' : 'legal_research',
      resourceId: caseId ? String(caseId) : 'global',
      metadata: {
        query: cleanQuery,
        courtFilter,
        includeStatutes,
        includeJudgments,
        retrievalMode: result.retrievalMode,
        isLiveGenerated: result.isLiveGenerated,
      },
    });

    return res.status(200).json({
      success: true,
      data: result,
      message: 'Legal research synthesized successfully',
    });
  } catch (error) {
    next(error);
  }
};
