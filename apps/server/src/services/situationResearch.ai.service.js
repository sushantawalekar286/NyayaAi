import axios from 'axios';
import { getServerDeploymentCorpus } from '../constants/legalCorpus.js';

const AI_SERVICE_TIMEOUT_MS = 120000;

export const analyzeSituationWithAI = async (payload, requestId) => {
  const aiServiceUrl = process.env.AI_SERVICE_URL || 'http://localhost:8000';
  const secret = process.env.AI_SERVICE_SECRET?.trim();
  if (!secret) {
    const error = new Error('Internal AI service authentication is not configured.');
    error.statusCode = 503;
    throw error;
  }

  try {
    const response = await axios.post(
      `${aiServiceUrl.replace(/\/+$/, '')}/api/v1/internal/research/situation`,
      payload,
      {
        headers: {
          'Content-Type': 'application/json',
          Accept: 'application/json',
          'X-AI-Service-Secret': secret,
          'X-Research-Request-Id': requestId,
          'X-Legal-Corpus': getServerDeploymentCorpus(),
        },
        timeout: AI_SERVICE_TIMEOUT_MS,
        proxy: false,
      }
    );
    return response.data;
  } catch (cause) {
    const error = new Error(
      cause.response
        ? cause.response.data?.detail || 'Situation research service rejected the request.'
        : 'Situation research service is temporarily unreachable.'
    );
    error.statusCode = cause.response?.status || 503;
    throw error;
  }
};
