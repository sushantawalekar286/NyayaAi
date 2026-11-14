import api from './api';

/**
 * NyayaAI Legal Chatbot & RAG Assistant API Service (Phase 6)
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
   * Send a query in a conversation thread and receive verified statutory RAG response
   */
  async sendMessage(convId, content) {
    const response = await api.post(`/chat/conversations/${convId}/messages`, { content });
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
