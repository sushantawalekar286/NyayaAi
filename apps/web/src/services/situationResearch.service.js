import api from './api';

export const analyzeSituationResearch = async (payload) => {
  const response = await api.post('/research/situation', payload, { timeout: 125000 });
  const report = response.data?.data || response.data;
  return {
    ...report,
    requestId:
      response.data?.requestId ||
      response.headers?.['x-research-request-id'] ||
      report?.requestId,
  };
};
