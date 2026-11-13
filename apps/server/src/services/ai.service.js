import axios from 'axios';

/**
 * Checks the health status of the Python FastAPI AI service.
 * Performs a server-to-server call with optional secret authentication header.
 */
export const checkAiServiceHealth = async () => {
  const aiServiceUrl = process.env.AI_SERVICE_URL || 'http://localhost:8000';
  const secret = process.env.AI_SERVICE_SECRET?.trim();

  const headers = {
    'Accept': 'application/json',
  };

  if (secret) {
    headers['X-AI-Service-Secret'] = secret;
  }

  try {
    const response = await axios.get(`${aiServiceUrl.replace(/\/+$/, '')}/api/v1/health`, {
      headers,
      timeout: 4000,
    });

    return {
      available: true,
      statusCode: response.status,
      data: response.data,
      serviceUrl: aiServiceUrl,
    };
  } catch (error) {
    let errorMessage = 'Failed to connect to AI service';
    let statusCode = 503;

    if (error.code === 'ECONNREFUSED') {
      errorMessage = `Connection refused at ${aiServiceUrl}. Ensure the Python FastAPI service is running.`;
    } else if (error.code === 'ETIMEDOUT' || error.code === 'ECONNABORTED') {
      errorMessage = `Connection to AI service timed out at ${aiServiceUrl}.`;
    } else if (error.response) {
      statusCode = error.response.status;
      errorMessage = error.response.data?.detail || error.response.data?.message || `AI service responded with HTTP ${error.response.status}`;
    } else if (error.message) {
      errorMessage = error.message;
    }

    return {
      available: false,
      statusCode,
      error: errorMessage,
      serviceUrl: aiServiceUrl,
    };
  }
};
