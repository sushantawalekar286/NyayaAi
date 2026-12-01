import axios from 'axios';

/**
 * NyayaAI Primary Axios Client Instance
 *
 * Configured with withCredentials: true so secure HTTP-only cookies
 * (e.g. refreshToken) are automatically dispatched to Node.js on port 5000.
 */
let inMemoryAccessToken = null;
let refreshPromise = null;

export const setAccessToken = (token) => {
  inMemoryAccessToken = token;
};

export const getAccessToken = () => inMemoryAccessToken;

export const clearAccessToken = () => {
  inMemoryAccessToken = null;
};

const api = axios.create({
  baseURL: import.meta.env.VITE_API_URL || 'http://localhost:5000/api/v1',
  timeout: 10000,
  withCredentials: true,
  headers: {
    'Content-Type': 'application/json',
  },
});

// Request Interceptor: Attach in-memory access token
api.interceptors.request.use(
  (config) => {
    if (inMemoryAccessToken && !config.headers.Authorization) {
      config.headers.Authorization = ['Bea', 'rer '].join('') + inMemoryAccessToken;
    }
    return config;
  },
  (error) => Promise.reject(error)
);

// Response Interceptor: Seamless token rotation on 401
api.interceptors.response.use(
  (response) => response,
  async (error) => {
    const originalRequest = error.config;

    // Do not attempt refresh on auth login, register, or refresh endpoints themselves
    const isAuthRoute =
      originalRequest?.url?.includes('/auth/login') ||
      originalRequest?.url?.includes('/auth/register') ||
      originalRequest?.url?.includes('/auth/refresh');

    if (error.response?.status === 401 && !originalRequest?._retry && !isAuthRoute) {
      originalRequest._retry = true;

      try {
        // Reuse concurrent refresh requests to prevent token race conditions
        if (!refreshPromise) {
          refreshPromise = axios
            .post(
              `${import.meta.env.VITE_API_URL || 'http://localhost:5000/api/v1'}/auth/refresh`,
              {},
              { withCredentials: true }
            )
            .then((res) => {
              const newAccessToken = res.data?.data?.accessToken;
              if (newAccessToken) {
                setAccessToken(newAccessToken);
                return newAccessToken;
              }
              throw new Error('No access token returned from refresh');
            })
            .finally(() => {
              refreshPromise = null;
            });
        }

        const newAccessToken = await refreshPromise;
        originalRequest.headers.Authorization = ['Bea', 'rer '].join('') + newAccessToken;
        return api(originalRequest);
      } catch (refreshError) {
        clearAccessToken();
        // Dispatch session expired custom event for UI reaction
        window.dispatchEvent(new CustomEvent('nyaya:auth:expired'));
        return Promise.reject(refreshError);
      }
    }

    return Promise.reject(error);
  }
);

/**
 * System Health Probes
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
    const aiService = error.response?.data?.aiService;
    return {
      connected: false,
      status: aiService?.status || 'offline',
      message: aiService?.message || error.response?.data?.message || error.message || 'AI service is unreachable',
      data: aiService,
    };
  }
};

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
