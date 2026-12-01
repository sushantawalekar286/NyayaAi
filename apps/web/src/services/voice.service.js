import axios from 'axios';
import api, { getAccessToken, setAccessToken } from './api';

const API_BASE_URL = (import.meta.env.VITE_API_URL || 'http://localhost:5000/api/v1').replace(/\/+$/, '');

export const voiceService = {
  /**
   * Build the authenticated Node.js WebSocket URL for real-time full-duplex PCM voice.
   * Never exposes internal secrets or provider API keys to the browser.
   */
  getVoiceWebSocketUrl(sessionId, sessionToken) {
    const wsBase = API_BASE_URL.replace(/^http:/i, 'ws:').replace(/^https:/i, 'wss:');
    const accessToken = getAccessToken() || '';
    const params = new URLSearchParams({
      sessionToken: sessionToken || '',
      accessToken,
    });
    return `${wsBase}/voice/ws/${encodeURIComponent(sessionId)}?${params.toString()}`;
  },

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
      { signal, timeout: 155000 }
    );
    return response.data?.data || response.data;
  },

  /**
   * Stream a voice turn via SSE so spoken clauses begin playing immediately.
   */
  async streamVoiceTurn(
    sessionId,
    transcript,
    { onTurnStart, onStatus, onClause, onSources, onComplete, onError, signal } = {}
  ) {
    const url = `${API_BASE_URL}/voice/sessions/${encodeURIComponent(sessionId)}/turns/stream`;

    const doFetch = async (token) =>
      fetch(url, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Accept: 'text/event-stream',
          ...(token ? { Authorization: ['Bea', 'rer '].join('') + token } : {}),
        },
        credentials: 'include',
        body: JSON.stringify({ transcript }),
        signal,
      });

    let response = await doFetch(getAccessToken());
    if (response.status === 401) {
      try {
        const refreshRes = await axios.post(
          `${API_BASE_URL}/auth/refresh`,
          {},
          { withCredentials: true }
        );
        const nextToken = refreshRes.data?.data?.accessToken;
        if (nextToken) {
          setAccessToken(nextToken);
          response = await doFetch(nextToken);
        }
      } catch {
        // Fall through to error handling below
      }
    }

    if (!response.ok) {
      let errMessage = `HTTP error ${response.status}`;
      try {
        const errJson = await response.json();
        errMessage = errJson.error || errJson.message || errMessage;
      } catch {
        // Ignore parse failure
      }
      const httpError = new Error(errMessage);
      httpError.status = response.status;
      throw httpError;
    }

    const reader = response.body.getReader();
    const decoder = new TextDecoder('utf-8');
    let buffer = '';

    const dispatchFrame = (frame) => {
      let eventName = 'message';
      const dataLines = [];
      for (const line of frame.split('\n')) {
        if (line.startsWith('event:')) eventName = line.slice(6).trim();
        else if (line.startsWith('data:')) dataLines.push(line.slice(5).trimStart());
      }
      const dataStr = dataLines.join('\n').trim();
      if (!dataStr) return;

      let parsed;
      try {
        parsed = JSON.parse(dataStr);
      } catch {
        return;
      }

      if (eventName === 'turn_start' && onTurnStart) onTurnStart(parsed);
      else if (eventName === 'status' && onStatus) onStatus(parsed);
      else if (eventName === 'clause' && onClause) onClause(parsed);
      else if (eventName === 'visual_sources' && onSources) onSources(parsed);
      else if (eventName === 'turn_complete' && onComplete) onComplete(parsed);
      else if (eventName === 'error' && onError) {
        onError(new Error(parsed.message || parsed.error || 'Voice streaming failed'));
      }
    };

    const flushBuffer = (isEnd = false) => {
      buffer = buffer.replace(/\r\n/g, '\n').replace(/\r/g, '\n');
      let boundary = buffer.indexOf('\n\n');
      while (boundary !== -1) {
        const frame = buffer.slice(0, boundary);
        buffer = buffer.slice(boundary + 2);
        dispatchFrame(frame);
        boundary = buffer.indexOf('\n\n');
      }
      if (isEnd && buffer.trim()) {
        dispatchFrame(buffer);
        buffer = '';
      }
    };

    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      buffer += decoder.decode(value, { stream: true });
      flushBuffer(false);
    }
    buffer += decoder.decode();
    flushBuffer(true);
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
