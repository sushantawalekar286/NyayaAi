import api from './api';

export const adminLegalService = {
  async getKnowledgeBaseOverview() {
    const res = await api.get('/admin/legal/kb/overview', { timeout: 20000 });
    return res.data?.data;
  },

  async runDatasetDiscovery() {
    const res = await api.post('/admin/legal/kb/discover', {}, { timeout: 120000 });
    return res.data?.data;
  },

  async setLicenseApproval({
    datasetId,
    approved,
    notes,
    permissionEvidenceRef,
    targetCorpus,
    licenseStatus,
    action,
  }) {
    const res = await api.post('/admin/legal/kb/license-approval', {
      datasetId,
      approved,
      notes,
      permissionEvidenceRef,
      targetCorpus,
      licenseStatus,
      action,
    });
    return res.data?.data;
  },

  async ingestKnowledgeBaseBatch({
    corpus = 'ACADEMIC_NON_COMMERCIAL',
    batchSize = 120,
    mode = 'sample',
    acknowledgeNonCommercial = false,
    dryRun = false,
  }) {
    const res = await api.post(
      '/admin/legal/kb/ingest-batch',
      {
        corpus,
        batchSize,
        mode,
        acknowledgeNonCommercial,
        dryRun,
      },
      { timeout: 300000 }
    );
    return res.data?.data;
  },

  async pauseIngestion() {
    const res = await api.post('/admin/legal/kb/pause');
    return res.data?.data;
  },

  async ingestIndicLegalQA({
    corpus = 'ACADEMIC_NON_COMMERCIAL',
    limit = 200,
    batchSize = 20,
    dryRun = false,
  } = {}) {
    const res = await api.post(
      '/admin/legal/kb/qa/ingest',
      { corpus, limit, batchSize, dryRun },
      { timeout: 180000 }
    );
    return res.data?.data;
  },

  async runDualCorpusMigration({ dryRun = true, batchSize = 128 } = {}) {
    const res = await api.post(
      '/admin/legal/kb/migrate',
      { dryRun, batchSize },
      { timeout: 180000 }
    );
    return res.data?.data;
  },

  async listKnowledgeBaseDocuments(params = {}) {
    const res = await api.get('/admin/legal/kb/documents', { params });
    return res.data?.data;
  },

  async syncKnowledgeBaseToMongo() {
    const res = await api.post('/admin/legal/kb/sync', {}, { timeout: 60000 });
    return res.data?.data;
  },
};

export default adminLegalService;
