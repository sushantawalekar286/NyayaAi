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

  // ==========================================
  // Case Intelligence API (Phase 9)
  // ==========================================

  /**
   * Trigger case intelligence analysis
   */
  async generateIntelligence(caseId, payload = {}) {
    const response = await api.post(`/cases/${caseId}/intelligence/generate`, payload);
    return response.data;
  },

  /**
   * Get intelligence analysis status
   */
  async getIntelligenceStatus(caseId) {
    const response = await api.get(`/cases/${caseId}/intelligence/status`);
    return response.data;
  },

  /**
   * Get active case intelligence report & synthesized artifacts
   */
  async getActiveIntelligenceReport(caseId) {
    const response = await api.get(`/cases/${caseId}/intelligence`);
    return response.data;
  },

  /**
   * Get intelligence report versions history
   */
  async getIntelligenceHistory(caseId) {
    const response = await api.get(`/cases/${caseId}/intelligence/history`);
    return response.data;
  },

  /**
   * Get specific historical version of intelligence report
   */
  async getIntelligenceReportVersion(caseId, reportId) {
    const response = await api.get(`/cases/${caseId}/intelligence/reports/${reportId}`);
    return response.data;
  },

  /**
   * Retry failed or partial intelligence analysis
   */
  async retryIntelligence(caseId) {
    const response = await api.post(`/cases/${caseId}/intelligence/retry`);
    return response.data;
  },

  // ==========================================
  // Timeline Milestones Management & Verification
  // ==========================================

  async updateTimelineEvent(caseId, eventId, eventData) {
    const response = await api.put(`/cases/${caseId}/timeline/${eventId}`, eventData);
    return response.data;
  },

  async deleteTimelineEvent(caseId, eventId) {
    const response = await api.delete(`/cases/${caseId}/timeline/${eventId}`);
    return response.data;
  },

  async verifyTimelineEvent(caseId, eventId) {
    const response = await api.post(`/cases/${caseId}/timeline/${eventId}/verify`);
    return response.data;
  },

  // ==========================================
  // Case Parties Management & Verification
  // ==========================================

  async getCaseParties(caseId, params = {}) {
    const response = await api.get(`/cases/${caseId}/parties`, { params });
    return response.data;
  },

  async createCaseParty(caseId, partyData) {
    const response = await api.post(`/cases/${caseId}/parties`, partyData);
    return response.data;
  },

  async updateCaseParty(caseId, partyId, partyData) {
    const response = await api.put(`/cases/${caseId}/parties/${partyId}`, partyData);
    return response.data;
  },

  async deleteCaseParty(caseId, partyId) {
    const response = await api.delete(`/cases/${caseId}/parties/${partyId}`);
    return response.data;
  },

  async verifyCaseParty(caseId, partyId) {
    const response = await api.post(`/cases/${caseId}/parties/${partyId}/verify`);
    return response.data;
  },

  // ==========================================
  // Case Legal Issues & Statutory Mapping
  // ==========================================

  async getCaseIssues(caseId, params = {}) {
    const response = await api.get(`/cases/${caseId}/issues`, { params });
    return response.data;
  },

  async createCaseIssue(caseId, issueData) {
    const response = await api.post(`/cases/${caseId}/issues`, issueData);
    return response.data;
  },

  async updateCaseIssue(caseId, issueId, issueData) {
    const response = await api.put(`/cases/${caseId}/issues/${issueId}`, issueData);
    return response.data;
  },

  async deleteCaseIssue(caseId, issueId) {
    const response = await api.delete(`/cases/${caseId}/issues/${issueId}`);
    return response.data;
  },

  async verifyCaseIssue(caseId, issueId) {
    const response = await api.post(`/cases/${caseId}/issues/${issueId}/verify`);
    return response.data;
  },

  // ==========================================
  // Case Precedents & Legal Authorities (Phase 10)
  // ==========================================

  async getCasePrecedents(caseId, params = {}) {
    const response = await api.get(`/cases/${caseId}/precedents`, { params });
    return response.data?.data || response.data;
  },

  async getCasePrecedentById(caseId, precedentId) {
    const response = await api.get(`/cases/${caseId}/precedents/${precedentId}`);
    return response.data?.data?.precedent || response.data?.precedent || response.data;
  },

  async attachCasePrecedent(caseId, precedentData) {
    const response = await api.post(`/cases/${caseId}/precedents`, precedentData);
    return response.data?.data || response.data;
  },

  async updateCasePrecedent(caseId, precedentId, precedentData) {
    const response = await api.patch(`/cases/${caseId}/precedents/${precedentId}`, precedentData);
    return response.data?.data || response.data;
  },

  async deleteCasePrecedent(caseId, precedentId, params = {}) {
    const response = await api.delete(`/cases/${caseId}/precedents/${precedentId}`, { params });
    return response.data?.data || response.data;
  },
};

export default caseService;
