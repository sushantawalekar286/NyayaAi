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

  // Document-Specific RAG & Chat (Phase 8 Step 10)
  indexDocument: async (docId) => {
    const res = await api.post(`/documents/${docId}/index`);
    return res.data;
  },

  getIndexingStatus: async (docId) => {
    const res = await api.get(`/documents/${docId}/indexing-status`);
    return res.data;
  },

  createChatSession: async (payload) => {
    const res = await api.post('/documents/chat/sessions', payload);
    return res.data;
  },

  listChatSessions: async (params = {}) => {
    const res = await api.get('/documents/chat/sessions', { params });
    return res.data;
  },

  getChatSession: async (sessionId) => {
    const res = await api.get(`/documents/chat/sessions/${sessionId}`);
    return res.data;
  },

  deleteChatSession: async (sessionId) => {
    const res = await api.delete(`/documents/chat/sessions/${sessionId}`);
    return res.data;
  },

  sendChatMessage: async (sessionId, payload) => {
    const res = await api.post(`/documents/chat/sessions/${sessionId}/messages`, payload);
    return res.data;
  },

  getChatMessages: async (sessionId) => {
    const res = await api.get(`/documents/chat/sessions/${sessionId}/messages`);
    return res.data;
  },

  // Multi-Document Comparison Engine (Phase 8 Step 11)
  createComparison: async (payload) => {
    const res = await api.post('/documents/comparisons', payload);
    return res.data;
  },

  listComparisons: async (params = {}) => {
    const res = await api.get('/documents/comparisons', { params });
    return res.data;
  },

  getComparison: async (comparisonId) => {
    const res = await api.get(`/documents/comparisons/${comparisonId}`);
    return res.data;
  },

  getComparisonStatus: async (comparisonId) => {
    const res = await api.get(`/documents/comparisons/${comparisonId}/status`);
    return res.data;
  },

  retryComparison: async (comparisonId) => {
    const res = await api.post(`/documents/comparisons/${comparisonId}/retry`);
    return res.data;
  },

  deleteComparison: async (comparisonId) => {
    const res = await api.delete(`/documents/comparisons/${comparisonId}`);
    return res.data;
  },
};

export default documentService;
