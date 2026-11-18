import api from './api';

const AI_WS_URL = import.meta.env.VITE_AI_WS_URL || 'ws://localhost:8000';

export const voiceService = {
  /**
   * Initialize a new voice session
   */
  async createVoiceSession(data = {}) {
    const response = await api.post('/voice/sessions', data);
    return response.data?.data || response.data;
  },

  /**
   * List user's voice sessions
   */
  async getVoiceSessions(params = {}) {
    const response = await api.get('/voice/sessions', { params });
    return response.data?.data || response.data || [];
  },

  /**
   * Retrieve a voice session by ID
   */
  async getVoiceSessionById(sessionId) {
    const response = await api.get(`/voice/sessions/${sessionId}`);
    return response.data?.data || response.data;
  },

  /**
   * Send barge-in interruption signal to server
   */
  async interruptVoiceSession(sessionId, data = {}) {
    const response = await api.post(`/voice/sessions/${sessionId}/interrupt`, data);
    return response.data;
  },

  /**
   * End voice session and persist transcript
   */
  async endVoiceSession(sessionId, data = {}) {
    const response = await api.post(`/voice/sessions/${sessionId}/end`, data);
    return response.data?.data || response.data;
  },

  /**
   * Retrieve session transcript turns
   */
  async getVoiceSessionTranscript(sessionId) {
    const response = await api.get(`/voice/sessions/${sessionId}/transcript`);
    return response.data?.data || response.data;
  },

  /**
   * Establish real-time WebSocket connection to Python AI Voice Session Manager
   */
  createWebSocketConnection(sessionId) {
    const cleanBase = AI_WS_URL.replace(/\/+$/, '');
    const wsUrl = `${cleanBase}/ws/internal/voice/${sessionId}`;
    return new WebSocket(wsUrl);
  },
};

export default voiceService;