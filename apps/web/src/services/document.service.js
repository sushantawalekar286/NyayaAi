import api from './api';

export const documentService = {
  // Document CRUD & Upload
  uploadDocument: async (formData) => {
    const res = await api.post('/documents/upload', formData, {
      headers: { 'Content-Type': 'multipart/form-data' },
    });
    return res.data;
  },

  listDocuments: async (params = {}) => {
    const res = await api.get('/documents', { params });
    return res.data;
  },

  getDocument: async (docId) => {
    const res = await api.get(`/documents/${docId}`);
    return res.data;
  },

  deleteDocument: async (docId) => {
    const res = await api.delete(`/documents/${docId}`);
    return res.data;
  },

  // Extraction & Processing
  processDocument: async (docId) => {
    const res = await api.post(`/documents/${docId}/process`);
    return res.data;
  },

  getExtraction: async (docId) => {
    const res = await api.get(`/documents/${docId}/extraction`);
    return res.data;
  },

  // Legal Notice Deep Analysis (Phase 8 Step 8)
  analyzeLegalNotice: async (docId, payload = {}) => {
    const res = await api.post(`/documents/${docId}/legal-notice-analysis`, payload);
    return res.data;
  },

  getLegalNoticeAnalysis: async (docId) => {
    const res = await api.get(`/documents/${docId}/legal-notice-analysis`);
    return res.data;
  },

  getLegalNoticeAnalysisStatus: async (docId) => {
    const res = await api.get(`/documents/${docId}/legal-notice-analysis/status`);
    return res.data;
  },

  retryLegalNoticeAnalysis: async (docId, payload = {}) => {
    const res = await api.post(`/documents/${docId}/legal-notice-analysis/retry`, payload);
    return res.data;
  },

  // FIR Deep Analysis (Phase 8 Step 7)
  analyzeFIR: async (docId, payload = {}) => {
    const res = await api.post(`/documents/${docId}/fir-analysis`, payload);
    return res.data;
  },

  getFIRAnalysis: async (docId) => {
    const res = await api.get(`/documents/${docId}/fir-analysis`);
    return res.data;
  },

  getFIRAnalysisStatus: async (docId) => {
    const res = await api.get(`/documents/${docId}/fir-analysis/status`);
    return res.data;
  },

  // Contract Deep Analysis (Phase 8 Step 9)
  analyzeContract: async (docId, payload = {}) => {
    const res = await api.post(`/documents/${docId}/contract-analysis`, payload);
    return res.data;
  },

  getContractAnalysis: async (docId) => {
    const res = await api.get(`/documents/${docId}/contract-analysis`);
    return res.data;
  },

  getContractAnalysisStatus: async (docId) => {
    const res = await api.get(`/documents/${docId}/contract-analysis/status`);
    return res.data;
  },

  retryContractAnalysis: async (docId, payload = {}) => {
    const res = await api.post(`/documents/${docId}/contract-analysis/retry`, payload);
    return res.data;
  },
};

export default documentService;
