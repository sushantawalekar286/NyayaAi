import api from './api';

/**
 * Case Management & Litigation Dossier API Services (Phase 4)
 */

export const caseService = {
  /**
   * Fetch all accessible cases for the current authenticated user
   */
  async getCases(params = {}) {
    const response = await api.get('/cases', { params });
    return response.data;
  },

  /**
   * Fetch single case overview by MongoDB ID
   */
  async getCaseById(caseId) {
    const response = await api.get(`/cases/${caseId}`);
    return response.data;
  },

  /**
   * Create a new litigation case
   */
  async createCase(caseData) {
    const response = await api.post('/cases', caseData);
    return response.data;
  },

  /**
   * Update existing case attributes
   */
  async updateCase(caseId, caseData) {
    const response = await api.put(`/cases/${caseId}`, caseData);
    return response.data;
  },

  /**
   * Archive / soft-delete a case (Owner only)
   */
  async archiveCase(caseId) {
    const response = await api.delete(`/cases/${caseId}`);
    return response.data;
  },

  /**
   * Fetch case collaboration members
   */
  async getCaseMembers(caseId) {
    const response = await api.get(`/cases/${caseId}/members`);
    return response.data;
  },

  /**
   * Add a collaborator to the case
   */
  async addCaseMember(caseId, memberData) {
    const response = await api.post(`/cases/${caseId}/members`, memberData);
    return response.data;
  },

  /**
   * Remove a collaborator from the case
   */
  async removeCaseMember(caseId, memberId) {
    const response = await api.delete(`/cases/${caseId}/members/${memberId}`);
    return response.data;
  },

  /**
   * Fetch chronological timeline events
   */
  async getCaseTimeline(caseId) {
    const response = await api.get(`/cases/${caseId}/timeline`);
    return response.data;
  },

  /**
   * Record a new hearing milestone / order
   */
  async addTimelineEvent(caseId, eventData) {
    const response = await api.post(`/cases/${caseId}/timeline`, eventData);
    return response.data;
  },

  /**
   * Fetch evidentiary exhibits for a case
   */
  async getCaseEvidence(caseId) {
    const response = await api.get(`/cases/${caseId}/evidence`);
    return response.data;
  },

  /**
   * Register a new exhibit compliant with BSA 2023
   */
  async addEvidenceItem(caseId, evidenceData) {
    const response = await api.post(`/cases/${caseId}/evidence`, evidenceData);
    return response.data;
  },

  /**
   * Fetch document metadata associated with a case
   */
  async getCaseDocuments(caseId) {
    const response = await api.get(`/cases/${caseId}/documents`);
    return response.data;
  },

  /**
   * Register document upload intent and receive pre-signed URL
   */
  async createDocumentUploadIntent(caseId, docData) {
    const response = await api.post(`/cases/${caseId}/documents/upload-intent`, docData);
    return response.data;
  },

  /**
   * Retrieve pre-signed download URL for a document
   */
  async getDocumentDownloadUrl(documentId) {
    const response = await api.get(`/documents/${documentId}/download-url`);
    return response.data;
  },
};

export default caseService;
