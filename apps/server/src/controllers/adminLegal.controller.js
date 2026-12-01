import axios from 'axios';
import fs from 'fs';
import path from 'path';
import LegalSource from '../models/LegalSource.js';
import LegalProvision from '../models/LegalProvision.js';
import {
  syncLegalSourcesMetadata,
  syncProvisionsFromChunks,
  getCorpusStats,
} from '../services/legalSync.service.js';
import { recordAuditLog } from '../utils/audit.util.js';

const AI_SERVICE_URL = process.env.AI_SERVICE_URL || 'http://localhost:8000';
const AI_SERVICE_SECRET = process.env.AI_SERVICE_SECRET || 'nyaya-ai-local-dev-secret';

/**
 * List all legal sources with admin telemetry
 * GET /api/v1/admin/legal/sources
 */
export const listAdminLegalSources = async (req, res, next) => {
  try {
    const page = Math.max(1, parseInt(req.query.page, 10) || 1);
    const limit = Math.min(50, Math.max(1, parseInt(req.query.limit, 10) || 20));
    const skip = (page - 1) * limit;

    const filter = {};
    if (req.query.sourceType) filter.sourceType = req.query.sourceType;
    if (req.query.ingestionStatus) filter.ingestionStatus = req.query.ingestionStatus;

    const [sources, total] = await Promise.all([
      LegalSource.find(filter).sort({ publicationDate: -1 }).skip(skip).limit(limit).lean(),
      LegalSource.countDocuments(filter),
    ]);

    res.status(200).json({
      success: true,
      data: {
        sources,
        pagination: {
          page,
          limit,
          total,
          pages: Math.ceil(total / limit),
        },
      },
    });
  } catch (error) {
    next(error);
  }
};

/**
 * Get detailed source record with provision count
 * GET /api/v1/admin/legal/sources/:id
 */
export const getAdminLegalSourceDetails = async (req, res, next) => {
  try {
    const source = await LegalSource.findById(req.params.id).lean();
    if (!source) {
      return res.status(404).json({
        success: false,
        message: 'Legal source not found',
      });
    }

    const provisionsCount = await LegalProvision.countDocuments({ sourceId: source._id });

    res.status(200).json({
      success: true,
      data: {
        source,
        provisionsCount,
      },
    });
  } catch (error) {
    next(error);
  }
};

/**
 * Trigger corpus ingestion via internal AI microservice
 * POST /api/v1/admin/legal/ingest
 */
export const triggerCorpusIngestion = async (req, res, next) => {
  try {
    const { sourceIds, dryRun = false, syncDatabase = true } = req.body;

    // Call Python FastAPI intelligence engine
    let aiResponse;
    try {
      const response = await axios.post(
        `${AI_SERVICE_URL}/api/v1/internal/legal/ingest`,
        {
          source_ids: sourceIds || null,
          dry_run: Boolean(dryRun),
        },
        {
          headers: {
            'X-AI-Service-Secret': AI_SERVICE_SECRET,
            'Content-Type': 'application/json',
          },
          timeout: 120000, // 2 minutes timeout for large PDFs
        }
      );
      aiResponse = response.data?.data;
    } catch (aiErr) {
      return res.status(502).json({
        success: false,
        message: `Failed to invoke AI ingestion service: ${aiErr.response?.data?.detail || aiErr.message}`,
        error: {
          code: 'AI_SERVICE_UNAVAILABLE',
          details: [aiErr.message],
        },
      });
    }

    // If live run and syncDatabase is true, persist metadata to MongoDB
    let dbSyncResult = null;
    if (!dryRun && syncDatabase) {
      try {
        const syncedSources = await syncLegalSourcesMetadata();
        dbSyncResult = {
          syncedSourcesCount: syncedSources.length,
        };
      } catch (dbErr) {
        console.warn('Metadata DB sync warning:', dbErr.message);
      }
    }

    await recordAuditLog({
      req,
      action: 'ADMIN_LEGAL_CORPUS_INGESTION',
      resourceType: 'legal_corpus',
      metadata: {
        dryRun: Boolean(dryRun),
        sourceCount: Array.isArray(sourceIds) ? sourceIds.length : null,
        syncDatabase: Boolean(syncDatabase),
      },
    });

    res.status(200).json({
      success: true,
      message: dryRun
        ? 'Corpus ingestion dry-run completed successfully'
        : 'Corpus ingestion executed successfully',
      data: {
        aiReport: aiResponse,
        dbSync: dbSyncResult,
      },
    });
  } catch (error) {
    next(error);
  }
};

/**
 * Fetch latest ingestion report and status
 * GET /api/v1/admin/legal/status
 */
export const getCorpusIngestionStatus = async (req, res, next) => {
  try {
    const reportPath = path.resolve(process.cwd(), 'data/legal-corpus/metadata/ingestion-report.json');
    if (fs.existsSync(reportPath)) {
      const report = JSON.parse(fs.readFileSync(reportPath, 'utf-8'));
      return res.status(200).json({
        success: true,
        data: report,
      });
    }

    res.status(200).json({
      success: true,
      data: {
        executionMode: 'none',
        message: 'No ingestion report found on disk',
      },
    });
  } catch (error) {
    next(error);
  }
};

/**
 * Retry failed ingestion sources
 * POST /api/v1/admin/legal/retry
 */
export const retryCorpusIngestion = async (req, res, next) => {
  try {
    const reportPath = path.resolve(process.cwd(), 'data/legal-corpus/metadata/ingestion-report.json');
    let failedSourceIds = [];

    if (fs.existsSync(reportPath)) {
      const report = JSON.parse(fs.readFileSync(reportPath, 'utf-8'));
      failedSourceIds = (report.results || [])
        .filter((r) => r.status === 'failed')
        .map((r) => r.sourceId);
    }

    if (failedSourceIds.length === 0) {
      return res.status(200).json({
        success: true,
        message: 'No failed sources found to retry',
        data: { retriedCount: 0 },
      });
    }

    const response = await axios.post(
      `${AI_SERVICE_URL}/api/v1/internal/legal/ingest`,
      {
        source_ids: failedSourceIds,
        dry_run: false,
      },
      {
        headers: {
          'X-AI-Service-Secret': AI_SERVICE_SECRET,
          'Content-Type': 'application/json',
        },
        timeout: 120000,
      }
    );

    await recordAuditLog({
      req,
      action: 'ADMIN_LEGAL_CORPUS_INGESTION_RETRY',
      resourceType: 'legal_corpus',
      metadata: { sourceCount: failedSourceIds.length },
    });

    res.status(200).json({
      success: true,
      message: `Retried ingestion for ${failedSourceIds.length} sources`,
      data: response.data?.data,
    });
  } catch (error) {
    next(error);
  }
};

/**
 * Get aggregated corpus statistics
 * GET /api/v1/admin/legal/statistics
 */
export const getCorpusStatistics = async (req, res, next) => {
  try {
    const stats = await getCorpusStats();
    res.status(200).json({
      success: true,
      data: stats,
    });
  } catch (error) {
    next(error);
  }
};

/**
 * Manually trigger MongoDB synchronization from generated chunk files
 * POST /api/v1/admin/legal/sync-db
 */
export const syncCorpusToDatabase = async (req, res, next) => {
  try {
    // 1. Sync Sources
    const syncedSources = await syncLegalSourcesMetadata();

    // 2. Sync provisions for each source that has chunk files
    const chunksDir = path.resolve(process.cwd(), 'data/legal-corpus/processed/chunks');
    const provisionSyncSummary = [];

    if (fs.existsSync(chunksDir)) {
      const chunkFiles = fs.readdirSync(chunksDir).filter((f) => f.endsWith('_chunks.json'));

      for (const cf of chunkFiles) {
        const sid = cf.replace('_chunks.json', '');
        const matchedSource = syncedSources.find((s) => s.sourceId === sid);
        if (matchedSource) {
          const actShortCode = sid.split('_')[1]?.toUpperCase() || 'ACT';
          const summary = await syncProvisionsFromChunks(
            path.join(chunksDir, cf),
            matchedSource.mongoId,
            actShortCode,
            matchedSource.title
          );
          provisionSyncSummary.push({
            sourceId: sid,
            ...summary,
          });
        }
      }
    }

    await recordAuditLog({
      req,
      action: 'ADMIN_LEGAL_CORPUS_DATABASE_SYNC',
      resourceType: 'legal_corpus',
      metadata: {
        sourcesCount: syncedSources.length,
        provisionsSyncCount: provisionSyncSummary.length,
      },
    });

    res.status(200).json({
      success: true,
      message: 'MongoDB corpus synchronization completed',
      data: {
        sourcesCount: syncedSources.length,
        provisionsSynced: provisionSyncSummary,
      },
    });
  } catch (error) {
    next(error);
  }
};
