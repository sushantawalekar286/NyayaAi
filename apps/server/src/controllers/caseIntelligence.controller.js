import mongoose from 'mongoose';
import CaseIntelligenceReport from '../models/CaseIntelligenceReport.js';
import Case from '../models/Case.js';
import Document from '../models/Document.js';
import CaseParty, { CASE_PARTY_ROLES, CASE_PARTY_ENTITY_TYPES } from '../models/CaseParty.js';
import CaseIssue, { CASE_ISSUE_CATEGORIES } from '../models/CaseIssue.js';
import TimelineEvent, { TIMELINE_EVENT_TYPES } from '../models/TimelineEvent.js';
import storageService from '../services/storage.service.js';
import { generateCaseIntelligence } from '../services/ai.service.js';
import { recordAuditLog } from '../utils/audit.util.js';

export const MANDATORY_CASE_INTELLIGENCE_DISCLAIMER =
  'DISCLAIMER: NyayaAI Case Intelligence provides automated analysis for informational, ' +
  'research, and organizational purposes only. It does not constitute formal legal advice, ' +
  'judicial determination, or advocate representation. All AI-extracted facts, dates, issues, ' +
  'and statutory cross-mappings are suggestions subject to professional verification by a licensed ' +
  'advocate under Indian Law. Presumption of innocence is strictly maintained: allegations recorded ' +
  'in complaints or FIRs represent claims made by the informant and do not constitute proven facts ' +
  'until adjudicated by a competent court of law.';

/**
 * POST /api/v1/cases/:caseId/intelligence/generate
 * Orchestrates multi-document legal intelligence generation.
 */
export const generateCaseIntelligenceHandler = async (req, res) => {
  const caseDoc = req.case;
  const userId = req.user._id;

  try {
    // 1. Concurrency guard: check if already processing
    if (caseDoc.intelligenceStatus === 'processing' && !req.body.force) {
      // Check if it's been processing for more than 5 minutes (stale lock recovery)
      const lastModified = caseDoc.updatedAt ? new Date(caseDoc.updatedAt).getTime() : 0;
      const isStale = Date.now() - lastModified > 5 * 60 * 1000;
      if (!isStale) {
        return res.status(409).json({
          success: false,
          error: {
            code: 'ANALYSIS_ALREADY_IN_PROGRESS',
            message: 'Case intelligence analysis is currently underway for this legal matter. Please await completion.',
          },
        });
      }
    }

    // 2. Update status to processing
    caseDoc.intelligenceStatus = 'processing';
    await caseDoc.save();

    // 3. Gather case documents and their storage extraction artifacts
    const documents = await Document.find({
      caseId: caseDoc._id,
      isArchived: false,
    });

    if (documents.length > 100) {
      return res.status(400).json({
        success: false,
        error: {
          code: 'PAYLOAD_TOO_LARGE',
          message: `Case contains ${documents.length} documents, which exceeds the maximum supported dossier limit of 100 documents.`,
        },
      });
    }

    const docPayloads = [];
    for (const doc of documents) {
      let extData = {};
      try {
        const buf = await storageService.readFile({ storageKey: `${doc.storageKey}.extraction.json` });
        extData = JSON.parse(buf.toString('utf-8'));
      } catch {
        // Fallback to empty if extraction not yet generated
        extData = {};
      }

      // Check for specialized Phase 8 artifacts
      let intelligenceArtifact = null;
      for (const suffix of ['fir-analysis', 'legal-notice-analysis', 'contract-analysis', 'summary']) {
        try {
          const aBuf = await storageService.readFile({ storageKey: `${doc.storageKey}.${suffix}.json` });
          intelligenceArtifact = JSON.parse(aBuf.toString('utf-8'));
          break;
        } catch {
          // Continue scanning
        }
      }

      docPayloads.push({
        documentId: doc._id.toString(),
        fileName: doc.fileName,
        documentCategory: doc.documentCategory || 'OTHER',
        extractedText: extData.fullText || (extData.pages ? extData.pages.map((p) => p.text || '').join('\n') : null),
        pages: extData.pages || [],
        intelligenceArtifact,
      });
    }

    // 4. Gather existing manual/user-entered timeline events and parties
    const existingEvents = await TimelineEvent.find({
      caseId: caseDoc._id,
      source: 'manual',
    }).lean();

    const existingParties = await CaseParty.find({
      caseId: caseDoc._id,
      source: { $in: ['user_entered', 'manual'] },
    }).lean();

    // 5. Invoke internal Python FastAPI service
    let aiResult;
    try {
      aiResult = await generateCaseIntelligence({
        caseId: caseDoc._id.toString(),
        ownerId: caseDoc.ownerId.toString(),
        caseRefNumber: caseDoc.caseRefNumber,
        title: caseDoc.title,
        court: caseDoc.court,
        caseType: caseDoc.caseType,
        clientName: caseDoc.clientName,
        opposingParty: caseDoc.opposingParty,
        description: caseDoc.description,
        documents: docPayloads,
        userEnteredEvents: existingEvents,
        userEnteredParties: existingParties,
        focusAreas: req.body.focusAreas || [],
        forceReanalysis: Boolean(req.body.force),
      });
    } catch (aiErr) {
      console.error('[AI Service Error]', aiErr);
      caseDoc.intelligenceStatus = 'failed';
      await caseDoc.save();

      return res.status(aiErr.statusCode || 502).json({
        success: false,
        error: {
          code: aiErr.data?.errorCode || 'INTELLIGENCE_SERVICE_ERROR',
          message: aiErr.message || 'The AI Case Intelligence engine encountered an error while analyzing this matter.',
        },
      });
    }

    // Check if Python engine returned an unhandled failure
    if (!aiResult.success && aiResult.status === 'failed') {
      caseDoc.intelligenceStatus = 'failed';
      await caseDoc.save();

      return res.status(500).json({
        success: false,
        error: {
          code: aiResult.errorCode || 'ANALYSIS_FAILED',
          message: aiResult.error || 'Case intelligence processing failed.',
        },
      });
    }

    // 6. Compute sequential report version
    const latestReport = await CaseIntelligenceReport.findOne({ caseId: caseDoc._id }).sort({ version: -1 });
    const nextVersion = latestReport ? latestReport.version + 1 : 1;

    // 7. Persist complete report artifact to Private Object Storage
    const storageKey = `case-intelligence/${caseDoc._id}/report_v${nextVersion}_${Date.now()}.json`;
    try {
      await storageService.saveFile({
        storageKey,
        buffer: Buffer.from(JSON.stringify(aiResult, null, 2)),
      });
    } catch (storageErr) {
      console.error('[Case Intelligence Storage Error]', storageErr);
      caseDoc.intelligenceStatus = 'failed';
      await caseDoc.save();

      return res.status(500).json({
        success: false,
        error: {
          code: 'STORAGE_PERSISTENCE_FAILED',
          message: 'Failed to securely persist case intelligence report in private object storage.',
        },
      });
    }

    // 8. Create CaseIntelligenceReport record in MongoDB
    const contradictionSummaries = (aiResult.contradictions || []).map((c) => ({
      topic: c.topic,
      description: c.description,
      severity: c.severity,
      involvedDocumentIds: (c.involvedDocumentIds || [])
        .filter((id) => mongoose.Types.ObjectId.isValid(id))
        .map((id) => new mongoose.Types.ObjectId(id)),
    }));

    const missingSummaries = (aiResult.missingInformation || []).map((m) => ({
      item: m.item,
      significance: m.significance,
      recommendedAction: m.recommendedAction,
    }));

    const createdReport = await CaseIntelligenceReport.create({
      caseId: caseDoc._id,
      ownerId: caseDoc.ownerId,
      version: nextVersion,
      status: aiResult.status || 'completed',
      generationMode: aiResult.generationMode || 'nvidia_nemotron',
      model: aiResult.model,
      storageKey,
      sourceDocumentIds: documents.map((d) => d._id),
      sourceDocumentCount: documents.length,
      coverage: {
        totalDocumentsAnalyzed: aiResult.coverage?.documentsAnalyzed ?? documents.length,
        timelineEventsCount: aiResult.timelineEvents?.length || 0,
        partiesIdentifiedCount: aiResult.parties?.length || 0,
        issuesIdentifiedCount: aiResult.issues?.length || 0,
        contradictionsCount: aiResult.contradictions?.length || 0,
        missingInformationCount: aiResult.missingInformation?.length || 0,
      },
      summaryOverview: aiResult.summaryOverview,
      summary: aiResult.summaryOverview,
      contradictionCount: contradictionSummaries.length,
      missingInformationCount: missingSummaries.length,
      contradictionsSummary: contradictionSummaries,
      missingInformationSummary: missingSummaries,
      aiExecutionMetadata: {
        executionTimeMs: aiResult.executionTimeMs,
        isFallback: Boolean(aiResult.isFallback),
      },
      completedAt: new Date(),
    });

    // 9. Synchronize AI-extracted Chronology to TimelineEvent collection (deduplicated & isolated)
    if (Array.isArray(aiResult.timelineEvents)) {
      for (const ev of aiResult.timelineEvents) {
        try {
          if (!ev.eventDate || !ev.title) continue;
          const evDate = new Date(ev.eventDate);
          if (isNaN(evDate.getTime())) continue;

          // Check if matching event already exists
          const exists = await TimelineEvent.findOne({
            caseId: caseDoc._id,
            eventDate: evDate,
            title: ev.title.trim(),
          });

          if (!exists) {
            const docId = ev.documentId && mongoose.Types.ObjectId.isValid(ev.documentId)
              ? new mongoose.Types.ObjectId(ev.documentId)
              : null;

            await TimelineEvent.create({
              caseId: caseDoc._id,
              eventDate: evDate,
              title: ev.title.trim(),
              description: ev.description || ev.title.trim(),
              eventType: TIMELINE_EVENT_TYPES.includes(ev.eventType) ? ev.eventType : 'Other',
              orderSummary: ev.orderSummary || null,
              nextSteps: ev.nextSteps || null,
              source: 'ai_extracted',
              documentId: docId,
              pageNumber: ev.pageNumber || null,
              sourceExcerpt: ev.sourceExcerpt || null,
              confidence: typeof ev.confidence === 'number' ? ev.confidence : 0.9,
              isVerified: false, // Invariant: AI items start strictly unverified
              dateCertainty: ev.dateCertainty || 'exact',
            });
          }
        } catch (syncItemErr) {
          console.warn('[Sync Timeline Item Warning]', syncItemErr.message);
        }
      }
    }

    // 10. Synchronize AI-extracted Parties to CaseParty collection (deduplicated & isolated)
    if (Array.isArray(aiResult.parties)) {
      for (const p of aiResult.parties) {
        try {
          if (!p.name) continue;
          const normName = p.name.trim();

          const exists = await CaseParty.findOne({
            caseId: caseDoc._id,
            name: { $regex: new RegExp(`^${normName}$`, 'i') },
          });

          if (!exists) {
            const docId = p.sourceDocumentId && mongoose.Types.ObjectId.isValid(p.sourceDocumentId)
              ? new mongoose.Types.ObjectId(p.sourceDocumentId)
              : null;

            // Preserve presumption of innocence: allegations are NOT proven facts
            const claims = (p.associatedClaims || []).map((c) => ({
              summary: c.summary,
              documentId: c.documentId && mongoose.Types.ObjectId.isValid(c.documentId)
                ? new mongoose.Types.ObjectId(c.documentId)
                : null,
              pageNumber: c.pageNumber || null,
              isProvenFact: false, // Strict legal rule
            }));

            await CaseParty.create({
              caseId: caseDoc._id,
              ownerId: caseDoc.ownerId,
              name: normName,
              role: CASE_PARTY_ROLES.includes(p.role) ? p.role : 'Other',
              entityType: CASE_PARTY_ENTITY_TYPES.includes(p.entityType) ? p.entityType : 'Individual',
              description: p.description || null,
              representedBy: p.representedBy || null,
              contactInfo: p.contactInfo || {},
              associatedClaims: claims,
              source: 'ai_extracted',
              sourceDocumentId: docId,
              sourcePageNumber: p.sourcePageNumber || null,
              sourceExcerpt: p.sourceExcerpt || null,
              confidence: typeof p.confidence === 'number' ? p.confidence : 0.9,
              isVerified: false, // Invariant: AI items start strictly unverified
              isProvenFact: false, // Presumption of innocence
              notes: p.notes || null,
            });
          }
        } catch (syncPartyErr) {
          console.warn('[Sync Party Item Warning]', syncPartyErr.message);
        }
      }
    }

    // 11. Synchronize AI-extracted Legal Issues to CaseIssue collection (deduplicated & isolated)
    if (Array.isArray(aiResult.issues)) {
      for (const iss of aiResult.issues) {
        try {
          if (!iss.title) continue;
          const normTitle = iss.title.trim();

          const exists = await CaseIssue.findOne({
            caseId: caseDoc._id,
            title: { $regex: new RegExp(`^${normTitle}$`, 'i') },
          });

          if (!exists) {
            const docIds = (iss.relatedDocumentIds || [])
              .filter((id) => mongoose.Types.ObjectId.isValid(id))
              .map((id) => new mongoose.Types.ObjectId(id));

            const facts = (iss.supportingFacts || []).map((f) => ({
              fact: f.fact,
              sourceType: f.sourceType || 'pleading',
              documentId: f.documentId && mongoose.Types.ObjectId.isValid(f.documentId)
                ? new mongoose.Types.ObjectId(f.documentId)
                : null,
              pageNumber: f.pageNumber || null,
              excerpt: f.excerpt || null,
            }));

            const provisions = (iss.relatedStatutoryProvisions || []).map((pr) => ({
              statute: pr.statute,
              section: pr.section,
              title: pr.title || null,
              statutoryVersion: pr.statutoryVersion || 'MODERN_CODE',
              crossReference: pr.crossReference || null,
              applicabilityRationale: pr.applicabilityRationale || null,
            }));

            await CaseIssue.create({
              caseId: caseDoc._id,
              ownerId: caseDoc.ownerId,
              title: normTitle,
              description: iss.description || normTitle,
              issueCategory: CASE_ISSUE_CATEGORIES.includes(iss.issueCategory) ? iss.issueCategory : 'Substantive Law',
              status: iss.status || 'Framed',
              priority: iss.priority || 'Medium',
              supportingFacts: facts,
              relatedDocumentIds: docIds,
              relatedStatutoryProvisions: provisions,
              legalProvisions: provisions,
              uncertaintyNotes: iss.uncertaintyNotes || null,
              source: 'ai_identified',
              isVerified: false, // Invariant: AI items start strictly unverified
            });
          }
        } catch (syncIssueErr) {
          console.warn('[Sync Issue Item Warning]', syncIssueErr.message);
        }
      }
    }

    // 12. Update Case with active report reference
    caseDoc.intelligenceStatus = createdReport.status;
    caseDoc.lastAnalyzedAt = new Date();
    caseDoc.activeIntelligenceReportId = createdReport._id;
    await caseDoc.save();

    // 13. Record audit log
    await recordAuditLog({
      req,
      userId,
      action: 'CASE_INTELLIGENCE_GENERATE',
      resourceType: 'case_intelligence_report',
      resourceId: createdReport._id.toString(),
      metadata: {
        caseId: caseDoc._id.toString(),
        version: nextVersion,
        status: createdReport.status,
        generationMode: createdReport.generationMode,
        isFallback: Boolean(aiResult.isFallback),
      },
    });

    return res.status(200).json({
      success: true,
      data: {
        report: createdReport,
        summaryOverview: createdReport.summaryOverview,
        coverage: createdReport.coverage,
        disclaimer: MANDATORY_CASE_INTELLIGENCE_DISCLAIMER,
        fullIntelligence: aiResult,
      },
      message: 'Case intelligence report generated successfully.',
    });
  } catch (err) {
    console.error('[Case Intelligence Generation Error]', err);
    caseDoc.intelligenceStatus = 'failed';
    try {
      await caseDoc.save();
    } catch {
      // Ignore secondary error
    }

    return res.status(500).json({
      success: false,
      error: {
        code: 'INTELLIGENCE_GENERATION_FAILED',
        message: err.message || 'An unexpected error occurred during case intelligence generation.',
      },
    });
  }
};

/**
 * GET /api/v1/cases/:caseId/intelligence/status
 * Retrieves current case intelligence processing status.
 */
export const getIntelligenceStatusHandler = async (req, res) => {
  const caseDoc = req.case;

  return res.status(200).json({
    success: true,
    data: {
      caseId: caseDoc._id,
      intelligenceStatus: caseDoc.intelligenceStatus || 'not_generated',
      lastAnalyzedAt: caseDoc.lastAnalyzedAt,
      activeIntelligenceReportId: caseDoc.activeIntelligenceReportId,
      hasActiveReport: Boolean(caseDoc.activeIntelligenceReportId),
    },
    message: 'Case intelligence status retrieved successfully.',
  });
};

/**
 * GET /api/v1/cases/:caseId/intelligence
 * Retrieves the active case intelligence report and synthesized artifacts.
 */
export const getActiveIntelligenceReportHandler = async (req, res) => {
  const caseDoc = req.case;

  try {
    let report = null;
    if (caseDoc.activeIntelligenceReportId) {
      report = await CaseIntelligenceReport.findOne({
        _id: caseDoc.activeIntelligenceReportId,
        caseId: caseDoc._id,
      });
    }

    if (!report) {
      // Fallback: look for latest completed or partial report
      report = await CaseIntelligenceReport.findOne({
        caseId: caseDoc._id,
        status: { $in: ['completed', 'partial'] },
      }).sort({ version: -1 });
    }

    if (!report) {
      return res.status(200).json({
        success: true,
        data: null,
        message: 'No active intelligence report found for this case matter.',
      });
    }

    // Read full JSON report from object storage
    let fullIntelligence = null;
    try {
      const buffer = await storageService.readFile({ storageKey: report.storageKey });
      fullIntelligence = JSON.parse(buffer.toString('utf-8'));
    } catch (storageErr) {
      console.warn('[Read Intelligence Storage Artifact Warning]', storageErr);
      // Fallback to DB summary if file is temporarily unreachable
      fullIntelligence = {
        caseId: caseDoc._id,
        status: report.status,
        summaryOverview: report.summaryOverview,
        contradictions: report.contradictionsSummary,
        missingInformation: report.missingInformationSummary,
        coverage: report.coverage,
      };
    }

    // Gather live verified counts from collections
    const [liveEventCount, livePartyCount, liveIssueCount] = await Promise.all([
      TimelineEvent.countDocuments({ caseId: caseDoc._id }),
      CaseParty.countDocuments({ caseId: caseDoc._id }),
      CaseIssue.countDocuments({ caseId: caseDoc._id }),
    ]);

    return res.status(200).json({
      success: true,
      data: {
        report,
        fullIntelligence,
        liveCounts: {
          timelineEvents: liveEventCount,
          parties: livePartyCount,
          issues: liveIssueCount,
        },
        disclaimer: MANDATORY_CASE_INTELLIGENCE_DISCLAIMER,
      },
      message: 'Active case intelligence report retrieved successfully.',
    });
  } catch (err) {
    console.error('[Get Active Intelligence Report Error]', err);
    return res.status(500).json({
      success: false,
      error: {
        code: 'RETRIEVAL_FAILED',
        message: 'Failed to retrieve active case intelligence report: ' + err.message,
      },
    });
  }
};

/**
 * GET /api/v1/cases/:caseId/intelligence/history
 * Lists historical intelligence reports for version selection with pagination.
 */
export const getIntelligenceHistoryHandler = async (req, res) => {
  const caseDoc = req.case;
  const limit = Math.min(Math.max(parseInt(req.query.limit, 10) || 20, 1), 100);
  const page = Math.max(parseInt(req.query.page, 10) || 1, 1);
  const skip = (page - 1) * limit;

  try {
    const [reports, totalCount] = await Promise.all([
      CaseIntelligenceReport.find({ caseId: caseDoc._id })
        .sort({ version: -1 })
        .skip(skip)
        .limit(limit)
        .select('version status generationMode model coverage sourceDocumentCount completedAt createdAt'),
      CaseIntelligenceReport.countDocuments({ caseId: caseDoc._id }),
    ]);

    return res.status(200).json({
      success: true,
      data: {
        caseId: caseDoc._id,
        activeReportId: caseDoc.activeIntelligenceReportId,
        reports,
        pagination: {
          total: totalCount,
          page,
          limit,
          pages: Math.ceil(totalCount / limit),
        },
      },
      message: 'Case intelligence report history retrieved successfully.',
    });
  } catch (err) {
    console.error('[Get Intelligence History Error]', err);
    return res.status(500).json({
      success: false,
      error: {
        code: 'RETRIEVAL_FAILED',
        message: 'Failed to retrieve report history: ' + err.message,
      },
    });
  }
};

/**
 * GET /api/v1/cases/:caseId/intelligence/reports/:reportId
 * GET /api/v1/cases/:caseId/intelligence/versions/:version
 * Retrieves a specific historical version of the intelligence report.
 */
export const getReportVersionHandler = async (req, res) => {
  const caseDoc = req.case;
  const identifier = req.params.reportId || req.params.version;

  if (!identifier) {
    return res.status(400).json({
      success: false,
      error: { code: 'INVALID_ID', message: 'Report identifier or version is required' },
    });
  }

  try {
    let report = null;
    if (req.params.reportId) {
      if (!/^[a-f\d]{24}$/i.test(identifier) || !mongoose.Types.ObjectId.isValid(identifier)) {
        return res.status(400).json({
          success: false,
          error: { code: 'INVALID_ID', message: 'Invalid report identifier format' },
        });
      }
      report = await CaseIntelligenceReport.findOne({
        _id: identifier,
        caseId: caseDoc._id,
      });
    } else if (/^\d+$/.test(identifier)) {
      report = await CaseIntelligenceReport.findOne({
        caseId: caseDoc._id,
        version: parseInt(identifier, 10),
      });
    } else {
      return res.status(400).json({
        success: false,
        error: { code: 'INVALID_ID', message: 'Invalid report identifier format (expected ObjectId or integer version)' },
      });
    }

    if (!report || !report.caseId.equals(caseDoc._id)) {
      return res.status(404).json({
        success: false,
        error: { code: 'REPORT_NOT_FOUND', message: 'Report version not found for this legal case' },
      });
    }

    // Security check: Guard against storage key manipulation or path traversal
    if (!report.storageKey || report.storageKey.includes('..') || !report.storageKey.startsWith('case-intelligence/')) {
      return res.status(400).json({
        success: false,
        error: { code: 'INVALID_STORAGE_PATH', message: 'Storage key failed security validation' },
      });
    }

    let fullIntelligence = null;
    try {
      const buffer = await storageService.readFile({ storageKey: report.storageKey });
      fullIntelligence = JSON.parse(buffer.toString('utf-8'));
    } catch (storageErr) {
      console.warn('[Read Historical Report Storage Warning]', storageErr);
      fullIntelligence = {
        caseId: caseDoc._id,
        status: report.status,
        summaryOverview: report.summaryOverview,
        coverage: report.coverage,
      };
    }

    return res.status(200).json({
      success: true,
      data: {
        report,
        fullIntelligence,
        disclaimer: MANDATORY_CASE_INTELLIGENCE_DISCLAIMER,
      },
      message: `Report version ${report.version} retrieved successfully.`,
    });
  } catch (err) {
    return res.status(500).json({
      success: false,
      error: { code: 'RETRIEVAL_FAILED', message: err.message },
    });
  }
};

/**
 * POST /api/v1/cases/:caseId/intelligence/retry
 * Retries intelligence analysis after a failed or partial run.
 */
export const retryIntelligenceHandler = async (req, res) => {
  req.body.force = true;
  return generateCaseIntelligenceHandler(req, res);
};

export default {
  generateCaseIntelligenceHandler,
  getIntelligenceStatusHandler,
  getActiveIntelligenceReportHandler,
  getIntelligenceHistoryHandler,
  getReportVersionHandler,
  retryIntelligenceHandler,
  MANDATORY_CASE_INTELLIGENCE_DISCLAIMER,
};
