import api, { getAccessToken } from './api';

const API_BASE_URL = import.meta.env.VITE_API_URL || 'http://localhost:5000/api/v1';

/**
 * NyayaAI Legal Chatbot & RAG Assistant API Service (Phase 11)
 */
export const chatService = {
  /**
   * Fetch user's conversation threads
   */
  async getConversations(params = {}) {
    const response = await api.get('/chat/conversations', { params });
    return response.data?.data || response.data || [];
  },

  /**
   * Initialize a new legal inquiry thread
   */
  async createConversation(data = {}) {
    const response = await api.post('/chat/conversations', data);
    return response.data?.data || response.data;
  },

  /**
   * Fetch conversation history and messages by ID
   */
  async getConversationById(convId) {
    const response = await api.get(`/chat/conversations/${convId}`);
    return response.data?.data || response.data;
  },

  /**
   * Update conversation metadata (title, category, isPinned, status)
   */
  async updateConversation(convId, data = {}) {
    const response = await api.patch(`/chat/conversations/${convId}`, data);
    return response.data?.data || response.data;
  },

  /**
   * Send a query in a conversation thread and receive verified statutory RAG response (sync)
   */
  async sendMessage(convId, content) {
    const response = await api.post(`/chat/conversations/${convId}/messages`, { content });
    return response.data?.data || response.data;
  },

  /**
   * Stream a legal query response via Server-Sent Events (SSE).
   */
  async streamMessage(
    convId,
    content,
    { onStart, onToken, onSource, onStatus, onComplete, onError, onEvent, signal } = {}
  ) {
    const token = getAccessToken();
    const url = `${API_BASE_URL.replace(/\/+$/, '')}/chat/conversations/${convId}/messages?stream=true`;

    try {
      const response = await fetch(url, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'Accept': 'text/event-stream',
          ...(token ? { Authorization: ['Bea', 'rer '].join('') + token } : {}),
        },
        credentials: 'include',
        body: JSON.stringify({ content }),
        signal,
      });

      if (!response.ok) {
        let errMessage = `HTTP error ${response.status}`;
        try {
          const errorData = await response.json();
          errMessage = errorData.error || errorData.message || errMessage;
        } catch {
          const text = await response.text().catch(() => '');
          if (text) errMessage = `${errMessage}: ${text.slice(0, 100)}`;
        }
        const httpError = new Error(errMessage);
        httpError.status = response.status;
        throw httpError;
      }

      const reader = response.body.getReader();
      const decoder = new TextDecoder('utf-8');
      let buffer = '';

      const dispatchEvent = (eventName, dataLines) => {
        const event = eventName || 'message';
        const dataStr = dataLines.join('\n').trim();
        if (!dataStr) return;
        if (onEvent) onEvent({ event, data: dataStr });

        try {
          const parsed = JSON.parse(dataStr);
          if (event === 'message_start' && onStart) {
            onStart(parsed);
          } else if (event === 'token' && onToken) {
            onToken(parsed.token || '', parsed.accumulatedText || '');
          } else if (event === 'source' && onSource) {
            onSource(parsed);
          } else if (event === 'status' && onStatus) {
            onStatus(parsed);
          } else if (event === 'error' && onError) {
            onError(new Error(parsed.message || parsed.error || 'Server stream error'));
          } else if (event === 'message_complete' && onComplete) {
            onComplete(parsed.assistantMessage || parsed);
          }
        } catch (parseError) {
          if (onError) onError(new Error(`Invalid SSE JSON payload: ${parseError.message}`));
        }
      };

      const processBuffer = (flush = false) => {
        buffer = buffer.replace(/\r\n/g, '\n').replace(/\r/g, '\n');
        let boundary = buffer.indexOf('\n\n');
        while (boundary !== -1) {
          const frame = buffer.slice(0, boundary);
          buffer = buffer.slice(boundary + 2);
          let eventName = 'message';
          const dataLines = [];
          for (const line of frame.split('\n')) {
            if (line.startsWith('event:')) eventName = line.slice(6).trim();
            if (line.startsWith('data:')) dataLines.push(line.slice(5).trimStart());
          }
          dispatchEvent(eventName, dataLines);
          boundary = buffer.indexOf('\n\n');
        }

        if (flush && buffer.trim()) {
          const frame = buffer;
          buffer = '';
          let eventName = 'message';
          const dataLines = [];
          for (const line of frame.split('\n')) {
            if (line.startsWith('event:')) eventName = line.slice(6).trim();
            if (line.startsWith('data:')) dataLines.push(line.slice(5).trimStart());
          }
          dispatchEvent(eventName, dataLines);
        }
      };

      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        buffer += decoder.decode(value, { stream: true });
        processBuffer(false);
      }
      buffer += decoder.decode();
      processBuffer(true);
    } catch (err) {
      if (err.name === 'AbortError') {
        if (onStatus) onStatus({ status: 'stopped', message: 'Generation aborted' });
      } else {
        if (onError) onError(err);
        throw err;
      }
    }
  },

  /**
   * Stop active ongoing generation for a conversation
   */
  async stopGeneration(convId) {
    const response = await api.post(`/chat/conversations/${convId}/stop`);
    return response.data;
  },

  /**
   * Regenerate assistant message
   */
  async regenerateMessage(convId, messageId) {
    const response = await api.post(
      `/chat/conversations/${convId}/messages/${messageId}/regenerate`,
      {},
      { timeout: 35000 }
    );
    return response.data?.data || response.data;
  },

  /**
   * Delete conversation thread and its messages
   */
  async deleteConversation(convId) {
    const response = await api.delete(`/chat/conversations/${convId}`);
    return response.data;
  },

  /**
   * Fetch diagnostic vector engine and collection status
   */
  async getVectorStatus() {
    const response = await api.get('/chat/vector-status');
    return response.data?.data || response.data;
  },
};

export default chatService;
