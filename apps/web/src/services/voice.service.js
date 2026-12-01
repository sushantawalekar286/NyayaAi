import api from './api';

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

  async submitVoiceTurn(sessionId, transcript, { signal } = {}) {
    const response = await api.post(
      `/voice/sessions/${sessionId}/turns`,
      { transcript },
      { signal }
    );
    return response.data?.data || response.data;
  },

  /**
   * Transcribe an audio Blob using the local Whisper STT engine via Node gateway.
   * Sends multipart/form-data with an `audio` field.
   * Returns { transcript, language, empty, provider }.
   */
  async transcribeAudio(sessionId, audioBlob, { signal } = {}) {
    const form = new FormData();
    form.append('audio', audioBlob);
    const response = await api.post(
      `/voice/sessions/${sessionId}/transcribe`,
      form,
      {
        signal,
        timeout: 70000,
      }
    );
    return response.data?.data || response.data;
  },
};

export default voiceService;
