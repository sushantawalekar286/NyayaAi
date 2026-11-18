import api from './api';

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
    { onStart, onToken, onSource, onStatus, onComplete, onError, signal } = {}
  ) {
    const token = localStorage.getItem('token');
    const url = `${API_BASE_URL.replace(/\/+$/, '')}/chat/conversations/${convId}/messages?stream=true`;

    try {
      const response = await fetch(url, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'Accept': 'text/event-stream',
          ...(token ? { Authorization: `Bearer ${token}` } : {}),
        },
        body: JSON.stringify({ content }),
        signal,
      });

      if (!response.ok) {
        const errorData = await response.json().catch(() => ({}));
        throw new Error(errorData.error || errorData.message || `HTTP error ${response.status}`);
      }

      const reader = response.body.getReader();
      const decoder = new TextDecoder('utf-8');
      let buffer = '';

      while (true) {
        const { done, value } = await reader.read();
        if (done) break;

        buffer += decoder.decode(value, { stream: true });
        const lines = buffer.split('\n');
        buffer = lines.pop(); // Retain incomplete line

        let currentEvent = 'message';
        for (const line of lines) {
          if (line.startsWith('event:')) {
            currentEvent = line.replace('event:', '').trim();
          } else if (line.startsWith('data:')) {
            const dataStr = line.replace('data:', '').trim();
            try {
              const parsed = JSON.parse(dataStr);
              if (currentEvent === 'message_start' && onStart) {
                onStart(parsed);
              } else if (currentEvent === 'token' && onToken) {
                onToken(parsed.token || '', parsed.accumulatedText || '');
              } else if (currentEvent === 'source' && onSource) {
                onSource(parsed);
              } else if (currentEvent === 'status' && onStatus) {
                onStatus(parsed);
              } else if (currentEvent === 'message_complete' && onComplete) {
                onComplete(parsed.assistantMessage);
              }
            } catch {
              // Ignore malformed JSON line
            }
          }
        }
      }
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
      `/chat/conversations/${convId}/messages/${messageId}/regenerate`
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