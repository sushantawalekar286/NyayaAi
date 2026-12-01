import api from './api';

/**
 * NyayaAI Judgment & Case Law API Service
 * Wraps Node.js Express endpoints under /api/v1/judgments/
 */

export const searchJudgments = async (params = {}) => {
  const response = await api.get('/judgments/search', { params });
  return response.data?.data || response.data;
};

export const getJudgmentById = async (id) => {
  const response = await api.get(`/judgments/${id}`);
  return response.data?.data?.judgment || response.data?.judgment || response.data;
};

export const searchJudgmentsSemantic = async (payload) => {
  const response = await api.post('/judgments/semantic-search', payload);
  return response.data?.data || response.data;
};

export const findPrecedents = async (payload) => {
  const response = await api.post('/judgments/precedent-finder', payload);
  return response.data?.data || response.data;
};

export const compareJudgments = async (payload) => {
  const response = await api.post('/judgments/compare', payload);
  return response.data?.data || response.data;
};

export const getJudgmentsByStatute = async (params) => {
  const response = await api.get('/judgments/by-statute', { params });
  return response.data?.data || response.data;
};

export const getJudgmentSummary = async (id) => {
  const response = await api.get(`/judgments/${id}/summary`);
  return response.data?.data?.summary || response.data?.summary || response.data;
};

export const synthesizeResearchAssistant = async (payload) => {
  const response = await api.post('/research/assistant', payload);
  return response.data?.data || response.data;
};
