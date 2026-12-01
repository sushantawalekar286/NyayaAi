import { getDatabaseStatus } from '../config/database.js';
import { checkAiServiceHealth } from '../services/ai.service.js';

/**
 * Controller: Basic Node.js server health check
 * GET /api/v1/health
 */
export const getHealth = (req, res) => {
  return res.status(200).json({
    success: true,
    message: 'NyayaAI backend is running',
    service: 'node-server',
    status: 'healthy',
  });
};

/**
 * Controller: MongoDB connection health check
 * GET /api/v1/health/database
 */
export const getDatabaseHealth = (req, res) => {
  const dbStatus = getDatabaseStatus();

  return res.status(200).json({
    success: true,
    service: 'node-server',
    database: dbStatus,
  });
};

/**
 * Controller: Python FastAPI AI service health proxy
 * GET /api/v1/health/ai
 */
export const getAiServiceHealth = async (req, res) => {
  const aiResult = await checkAiServiceHealth();

  if (aiResult.available) {
    const aiStatus = aiResult.data?.status;
    const isDegraded = aiStatus && aiStatus !== 'healthy';

    return res.status(isDegraded ? 503 : 200).json({
      success: !isDegraded,
      service: 'node-server',
      aiService: {
        status: isDegraded ? aiStatus : 'healthy',
        message: aiResult.data.message || 'AI service is healthy',
        serviceUrl: aiResult.serviceUrl,
        details: aiResult.data,
      },
    });
  }

  return res.status(503).json({
    success: false,
    service: 'node-server',
    aiService: {
      status: 'unavailable',
      message: aiResult.error,
      serviceUrl: aiResult.serviceUrl,
      httpStatus: aiResult.statusCode,
    },
  });
};
