import axios from 'axios';

/**
 * Axios instance configured to communicate with the NyayaAI Node.js Express backend.
 * Reads base URL from VITE_API_URL environment variable.
 */
const api = axios.create({
  baseURL: import.meta.env.VITE_API_URL || 'http://localhost:5000/api/v1',
  timeout: 5000,
  headers: {
    'Content-Type': 'application/json',
  },
});

/**
 * Fetch core Node.js server health status.
 */
export const checkServerHealth = async () => {
  try {
    const response = await api.get('/health');
    return {
      connected: true,
      status: response.data.status,
      message: response.data.message,
      data: response.data,
    };
  } catch (error) {
    return {
      connected: false,
      status: 'offline',
      message: error.response?.data?.message || error.message || 'Cannot reach Node.js server',
      error,
    };
  }
};

/**
 * Fetch MongoDB database health status through the Node.js server.
 */
export const checkDatabaseHealth = async () => {
  try {
    const response = await api.get('/health/database');
    return {
      connected: response.data.database?.connected ?? false,
      status: response.data.database?.status ?? 'disconnected',
      configured: response.data.database?.configured ?? false,
      message: response.data.database?.message || 'Database status retrieved',
      data: response.data.database,
    };
  } catch (error) {
    return {
      connected: false,
      status: 'error',
      configured: false,
      message: error.response?.data?.message || error.message || 'Failed to query database status',
      error,
    };
  }
};

/**
 * Fetch Python FastAPI AI service health through the Node.js server bridge.
 */
export const checkAiServiceHealth = async () => {
  try {
    const response = await api.get('/health/ai');
    const aiService = response.data.aiService;
    return {
      connected: aiService?.status === 'healthy',
      status: aiService?.status || 'unknown',
      message: aiService?.message || 'AI service response received',
      data: aiService,
    };
  } catch (error) {
    // If Express returned 503 Service Unavailable with JSON details
    const aiService = error.response?.data?.aiService;
    return {
      connected: false,
      status: aiService?.status || 'offline',
      message: aiService?.message || error.response?.data?.message || error.message || 'AI service is unreachable',
      data: aiService,
    };
  }
};

/**
 * Fetch comprehensive system health across all services.
 */
export const fetchSystemHealth = async () => {
  const [server, database, aiService] = await Promise.all([
    checkServerHealth(),
    checkDatabaseHealth(),
    checkAiServiceHealth(),
  ]);

  return {
    server,
    database,
    aiService,
    timestamp: new Date().toISOString(),
  };
};

export default api;
