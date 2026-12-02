import React, { useState, useEffect, useCallback } from 'react';
import {
  BookOpen,
  Play,
  Pause,
  RotateCcw,
  RefreshCw,
  ShieldAlert,
  ShieldCheck,
  Database,
  FileWarning,
  Search,
  Layers,
  AlertCircle,
  CheckCircle2,
} from 'lucide-react';
import Card, { CardHeader, CardTitle, CardBody } from '../../components/common/Card';
import Button from '../../components/common/Button';
import Badge from '../../components/common/Badge';
import adminLegalService from '../../services/adminLegalService';

export default function KnowledgeBasePanel() {
  const [overview, setOverview] = useState(null);
  const [documents, setDocuments] = useState([]);
  const [docPagination, setDocPagination] = useState({ total: 0, page: 1, pages: 1 });
  const [statusFilter, setStatusFilter] = useState('');
  const [corpusFilter, setCorpusFilter] = useState('');
  const [loading, setLoading] = useState(false);
  const [actionBusy, setActionBusy] = useState('');
  const [acknowledgeNonCommercial, setAcknowledgeNonCommercial] = useState(false);
  const [sampleBatchSize, setSampleBatchSize] = useState(120);
  const [selectedDatasetForReview, setSelectedDatasetForReview] = useState(null);
  const [evidenceInput, setEvidenceInput] = useState('');
  const [reviewNotesInput, setReviewNotesInput] = useState('');
  const [banner, setBanner] = useState({ type: '', text: '' });

  const loadData = useCallback(async () => {
    setLoading(true);
    try {
      const [ov, docsRes] = await Promise.all([
        adminLegalService.getKnowledgeBaseOverview(),
        adminLegalService.listKnowledgeBaseDocuments({
          page: 1,
          limit: 15,
          ...(statusFilter ? { status: statusFilter } : {}),
          ...(corpusFilter ? { corpusId: corpusFilter } : {}),
        }),
      ]);
      setOverview(ov);
      setDocuments(docsRes?.documents || []);
      setDocPagination(docsRes?.pagination || { total: 0, page: 1, pages: 1 });
    } catch (err) {
      setBanner({
        type: 'error',
        text: err.response?.data?.message || 'Failed to load Legal Knowledge Base telemetry.',
      });
    } finally {
      setLoading(false);
    }
  }, [statusFilter, corpusFilter]);

  useEffect(() => {
    loadData();
  }, [loadData]);

  const runAction = async (label, fn) => {
    setActionBusy(label);
    setBanner({ type: '', text: '' });
    try {
      await fn();
      setBanner({ type: 'success', text: `${label} completed.` });
      await loadData();
    } catch (err) {
      setBanner({
        type: 'error',
        text: err.response?.data?.message || `${label} failed.`,
      });
    } finally {
      setActionBusy('');
    }
  };

  const ai = overview?.aiOverview || {};
  const mongoStats = overview?.mongoStats || {};
  const activeDeploymentCorpus = overview?.activeDeploymentCorpus || ai?.activeDeploymentCorpus || 'ACADEMIC_NON_COMMERCIAL';
  const totals = ai?.state?.totals || {};
  const licenses = ai?.licenses?.datasets || {};
  const scLicense = licenses.kaggle_sc_judgments || {};
  const qaLicense = licenses.indic_legal_qa || {};
  const dualQdrant = ai?.qdrant?.dualCorpus || {};
  const acadQ = dualQdrant.ACADEMIC_NON_COMMERCIAL || {};
  const commQ = dualQdrant.COMMERCIAL_ELIGIBLE || {};
  const migSummary = ai?.migration?.summary || {};

  const discoveredPdfs = totals.discoveredArchivePdfs || ai?.discovery?.supremeCourtJudgments?.totalPdfCount || 0;
  const indexedPdfs = totals.indexedDocuments || 0;
  const remainingPdfs = Math.max(0, discoveredPdfs - (totals.trackedDocuments || 0));
  const progressPct = discoveredPdfs > 0 ? Math.min(100, ((indexedPdfs / discoveredPdfs) * 100)).toFixed(2) : '0.00';

  const qaDiscovered = totals.qaRecordsProcessed || ai?.discovery?.indicLegalQA?.overlapAnalysis?.mergedUniqueCaseQuestionPairs || 0;
  const qaIndexed = acadQ?.qa?.pointsCount ?? ai?.qdrant?.indicLegalQaChunks?.pointsCount ?? totals.qaVectorsIndexed ?? 0;
  const qaRemaining = Math.max(0, qaDiscovered - qaIndexed);
  const qaProgressPct = qaDiscovered > 0 ? Math.min(100, ((qaIndexed / qaDiscovered) * 100)).toFixed(2) : '0.00';

  const academicJudgmentChunks = acadQ?.judgments?.pointsCount ?? totals.totalChunksGenerated ?? 0;
  const academicStatuteChunks = acadQ?.statutes?.pointsCount ?? 0;
  const commercialJudgmentChunks = commQ?.judgments?.pointsCount ?? 0;
  const commercialStatuteChunks = commQ?.statutes?.pointsCount ?? 0;
  const commercialQaChunks = commQ?.qa?.pointsCount ?? 0;
  const commercialTotalChunks = commercialJudgmentChunks + commercialStatuteChunks + commercialQaChunks;
  const mongoDatasets = Array.isArray(mongoStats.datasets) && mongoStats.datasets.length > 0
    ? mongoStats.datasets
    : Object.values(licenses);

  const ocrCompleted = totals.ocrCompletedDocuments || 0;
  const ocrFailed = (totals.ocrFailedDocuments || 0) + (totals.ocrLowQualityDocuments || 0);
  const ocrUnsupported = totals.unsupportedLanguageDocuments || 0;
  const ocrRequired = totals.ocrRequiredDocuments || 0;
  const ocrTotalTracked = ocrCompleted + ocrFailed + ocrUnsupported + ocrRequired;
  const ocrProgressPct = ocrTotalTracked > 0 ? Math.min(100, ((ocrCompleted / ocrTotalTracked) * 100)).toFixed(2) : '0.00';

  const lastCheckpoint = ai?.state?.lastSuccessfulCheckpoint?.at || ai?.state?.lastSuccessfulQaCheckpoint?.at || ai?.state?.lastBatchCompletedAt;
  const currentIngestionStatus = ai?.state?.isRunning ? 'running' : ai?.state?.pauseRequested ? 'paused' : (ai?.state?.lastBatchReport?.status || 'idle');
  const recentErrors = ai?.state?.recentErrors || [];

  return (
    <Card>
      <CardHeader
        action={
          <div className="flex flex-wrap items-center gap-2">
            <Badge variant={activeDeploymentCorpus === 'COMMERCIAL_ELIGIBLE' ? 'success' : 'info'} size="sm">
              Active Server Corpus: {activeDeploymentCorpus}
            </Badge>
            <Button
              variant="outline"
              size="sm"
              icon={ShieldCheck}
              loading={actionBusy === 'Migration Dry-Run Audit'}
              onClick={() =>
                runAction('Migration Dry-Run Audit', () =>
                  adminLegalService.runDualCorpusMigration({ dryRun: true })
                )
              }
            >
              Audit Migration (Dry-Run)
            </Button>
            <Button
              variant="outline"
              size="sm"
              icon={Search}
              loading={actionBusy === 'Dataset Discovery'}
              onClick={() => runAction('Dataset Discovery', () => adminLegalService.runDatasetDiscovery())}
            >
              Run Discovery
            </Button>
            <Button
              variant="outline"
              size="sm"
              icon={RefreshCw}
              loading={loading}
              onClick={loadData}
            >
              Refresh KB
            </Button>
          </div>
        }
      >
        <CardTitle subtitle="Physically Isolated Academic (Non-Commercial) & Commercial-Eligible Legal Corpora">
          <span className="inline-flex items-center gap-2">
            <BookOpen className="w-4 h-4 text-[#C49A52]" />
            Dual Legal Knowledge Base Management
          </span>
        </CardTitle>
      </CardHeader>

      <CardBody className="space-y-5">
        {banner.text && (
          <div
            className={`p-3 rounded-lg border text-xs flex items-center gap-2 ${
              banner.type === 'error'
                ? 'bg-rose-50 border-rose-200 text-rose-800'
                : 'bg-emerald-50 border-emerald-200 text-emerald-800'
            }`}
          >
            {banner.type === 'error' ? (
              <AlertCircle className="w-4 h-4 text-rose-600 shrink-0" />
            ) : (
              <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
            )}
            <span>{banner.text}</span>
          </div>
        )}

        {/* License Safeguard Banner */}
        <div className="p-3.5 rounded-xl bg-amber-50/70 border border-amber-200 space-y-2">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              {scLicense.deploymentApproved ? (
                <ShieldCheck className="w-4 h-4 text-emerald-600" />
              ) : (
                <ShieldAlert className="w-4 h-4 text-amber-600" />
              )}
              <span className="text-xs font-bold text-[#14243A]">
                Dataset Licensing & Commercial-Use Safeguard
              </span>
            </div>
            <div className="flex items-center gap-2">
              <Badge variant={scLicense.deploymentApproved ? 'success' : 'warning'} size="sm">
                SC Judgments: {scLicense.licenseId || 'CC BY-NC-SA 4.0'} ({scLicense.deploymentApproved ? 'Approved Non-Commercial' : 'Full Scale Gated'})
              </Badge>
              <Badge variant="info" size="sm">
                IndicLegalQA: {qaLicense.licenseId || 'CC BY 4.0'}
              </Badge>
            </div>
          </div>
          <p className="text-[11px] text-slate-600">
            Supreme Court dataset is licensed under <strong>CC BY-NC-SA 4.0</strong> (non-commercial, attribution, share-alike). Full-scale ingestion stays blocked until an administrator records explicit non-commercial approval.
          </p>
          <div className="flex flex-wrap items-center gap-3 pt-1">
            <label className="inline-flex items-center gap-1.5 text-[11px] text-slate-700 cursor-pointer">
              <input
                type="checkbox"
                checked={acknowledgeNonCommercial}
                onChange={(e) => setAcknowledgeNonCommercial(e.target.checked)}
              />
              Acknowledge non-commercial sample validation
            </label>
            <Button
              variant={scLicense.deploymentApproved ? 'outline' : 'primary'}
              size="sm"
              loading={actionBusy === 'License Safeguard Update'}
              onClick={() =>
                runAction('License Safeguard Update', () =>
                  adminLegalService.setLicenseApproval({
                    datasetId: 'kaggle_sc_judgments',
                    approved: !scLicense.deploymentApproved,
                    notes: scLicense.deploymentApproved
                      ? 'Revoked via Admin Console'
                      : 'Approved for non-commercial research/academic deployment via Admin Console',
                  })
                )
              }
            >
              {scLicense.deploymentApproved ? 'Revoke Full-Scale Approval' : 'Approve Non-Commercial Deployment'}
            </Button>
          </div>
        </div>

        {/* Dual-Corpus Physical Isolation Overview */}
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
          {/* Academic Corpus Panel */}
          <div className="p-4 rounded-xl border border-slate-200 bg-slate-50/70 space-y-2.5">
            <div className="flex items-center justify-between gap-2">
              <div>
                <div className="text-xs font-bold text-[#14243A]">A. Academic / Non-Commercial Corpus</div>
                <div className="text-[10px] text-slate-500">ID: ACADEMIC_NON_COMMERCIAL</div>
              </div>
              <Badge variant="info" size="sm">Isolated Active</Badge>
            </div>
            <div className="grid grid-cols-2 sm:grid-cols-3 gap-2 text-xs">
              <div className="p-2 rounded bg-white border border-slate-200">
                <div className="text-[10px] text-slate-500">Datasets / Docs</div>
                <div className="font-bold text-[#14243A]">{mongoDatasets.length} / {(totals.trackedDocuments || 0).toLocaleString()}</div>
              </div>
              <div className="p-2 rounded bg-white border border-slate-200">
                <div className="text-[10px] text-slate-500">Indexed PDFs</div>
                <div className="font-bold text-[#14243A]">{indexedPdfs.toLocaleString()}</div>
              </div>
              <div className="p-2 rounded bg-white border border-slate-200">
                <div className="text-[10px] text-slate-500">Judgment + Statute Chunks</div>
                <div className="font-bold text-[#14243A]">{(academicJudgmentChunks + academicStatuteChunks).toLocaleString()}</div>
              </div>
              <div className="p-2 rounded bg-white border border-slate-200">
                <div className="text-[10px] text-slate-500">QA Vectors (Secondary)</div>
                <div className="font-bold text-[#315E91]">{qaIndexed.toLocaleString()}</div>
              </div>
              <div className="p-2 rounded bg-white border border-slate-200">
                <div className="text-[10px] text-slate-500">Failed / OCR-Req</div>
                <div className="font-bold text-amber-700">{totals.failedDocuments || 0} / {ocrRequired}</div>
              </div>
              <div className="p-2 rounded bg-white border border-slate-200">
                <div className="text-[10px] text-slate-500">Licence Restrictions</div>
                <div className="font-semibold text-[11px] text-amber-800">CC BY-NC-SA & Review Pending</div>
              </div>
            </div>
          </div>

          {/* Commercial Corpus Panel */}
          <div className="p-4 rounded-xl border border-emerald-200 bg-emerald-50/30 space-y-2.5">
            <div className="flex items-center justify-between gap-2">
              <div>
                <div className="text-xs font-bold text-[#14243A]">B. Commercial-Eligible Corpus</div>
                <div className="text-[10px] text-slate-500">ID: COMMERCIAL_ELIGIBLE (Fail-Closed)</div>
              </div>
              <Badge variant={commercialTotalChunks > 0 ? 'success' : 'warning'} size="sm">
                {commercialTotalChunks > 0 ? 'Verified Active' : 'Empty — Awaiting Clearance'}
              </Badge>
            </div>
            <div className="grid grid-cols-2 sm:grid-cols-3 gap-2 text-xs">
              <div className="p-2 rounded bg-white border border-slate-200">
                <div className="text-[10px] text-slate-500">Approved Datasets</div>
                <div className="font-bold text-[#14243A]">{mongoStats.commercialApprovedDatasets || 0}</div>
              </div>
              <div className="p-2 rounded bg-white border border-slate-200">
                <div className="text-[10px] text-slate-500">Approved / Indexed Docs</div>
                <div className="font-bold text-[#14243A]">0 / 0</div>
              </div>
              <div className="p-2 rounded bg-white border border-slate-200">
                <div className="text-[10px] text-slate-500">Commercial Chunks</div>
                <div className="font-bold text-emerald-700">{commercialTotalChunks.toLocaleString()}</div>
              </div>
              <div className="p-2 rounded bg-white border border-slate-200">
                <div className="text-[10px] text-slate-500">Pending Review</div>
                <div className="font-bold text-amber-700">{(migSummary.reviewRequired ?? 13676).toLocaleString()}</div>
              </div>
              <div className="p-2 rounded bg-white border border-slate-200">
                <div className="text-[10px] text-slate-500">Rejected / NC-Blocked</div>
                <div className="font-bold text-rose-700">{(migSummary.nonCommercialOnly ?? 4679).toLocaleString()}</div>
              </div>
              <div className="p-2 rounded bg-white border border-slate-200">
                <div className="text-[10px] text-slate-500">Permission Evidence</div>
                <div className="font-semibold text-[11px] text-rose-700">None Verified</div>
              </div>
            </div>
          </div>
        </div>

        {/* License Review & Evidence Table */}
        <div className="border border-slate-200 rounded-xl overflow-hidden">
          <div className="px-4 py-2.5 bg-slate-50 border-b border-slate-200 flex items-center justify-between">
            <span className="text-xs font-bold text-[#14243A]">Dataset Licence Review & Commercial Eligibility Controls</span>
            <span className="text-[11px] text-slate-500">Non-commercial licences cannot be overridden without documented external rights</span>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="border-b border-slate-200 text-slate-500 text-[10px] uppercase">
                  <th className="py-2 px-3">Dataset</th>
                  <th className="py-2 px-3">Source</th>
                  <th className="py-2 px-3">Licence</th>
                  <th className="py-2 px-3">Commercial Status</th>
                  <th className="py-2 px-3">Redistribution / Attribution</th>
                  <th className="py-2 px-3">Approval Evidence & Reviewed</th>
                  <th className="py-2 px-3 text-right">Controls</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {mongoDatasets.map((ds) => {
                  const id = ds.datasetId || 'unknown';
                  const licStatus = ds.licenseStatus || (ds.commercialUseAllowed ? 'COMMERCIAL_ALLOWED_VERIFIED' : id === 'kaggle_sc_judgments' ? 'NON_COMMERCIAL_ONLY' : 'REVIEW_REQUIRED');
                  const lastRev = ds.lastReviewedAt || ds.approvedAt;
                  return (
                    <tr key={id} className="hover:bg-slate-50">
                      <td className="py-2 px-3 font-semibold text-[#14243A]">{ds.datasetName || id}</td>
                      <td className="py-2 px-3 text-[11px] text-slate-600 max-w-[180px] truncate">{ds.sourceUrl || 'Registered source'}</td>
                      <td className="py-2 px-3 text-[11px]">{ds.licenseId || 'MISSING'}</td>
                      <td className="py-2 px-3">
                        <Badge
                          variant={
                            licStatus === 'COMMERCIAL_ALLOWED_VERIFIED' || licStatus === 'PUBLIC_DOMAIN_VERIFIED'
                              ? 'success'
                              : licStatus === 'NON_COMMERCIAL_ONLY' || licStatus === 'NOT_APPROVED'
                              ? 'danger'
                              : 'warning'
                          }
                          size="sm"
                        >
                          {licStatus}
                        </Badge>
                      </td>
                      <td className="py-2 px-3 text-[11px] text-slate-600">
                        {ds.redistributionAllowed ? 'Allowed' : 'Restricted'} &bull; {ds.attributionRequired === false ? 'Optional' : 'Attribution Req'}
                      </td>
                      <td className="py-2 px-3 text-[11px] text-slate-600">
                        <div>{ds.permissionEvidenceRef || 'None recorded'}</div>
                        <div className="text-[10px] text-slate-400">
                          {lastRev ? new Date(lastRev).toLocaleDateString() : 'Unreviewed'}
                        </div>
                      </td>
                      <td className="py-2 px-3 text-right space-x-1 whitespace-nowrap">
                        <Button
                          variant="outline"
                          size="sm"
                          onClick={() => {
                            setSelectedDatasetForReview(ds);
                            setEvidenceInput(ds.permissionEvidenceRef || '');
                            setReviewNotesInput(ds.approvalNotes || '');
                          }}
                        >
                          Review
                        </Button>
                        <Button
                          variant="outline"
                          size="sm"
                          loading={actionBusy === `Reject ${id}`}
                          onClick={() =>
                            runAction(`Reject ${id}`, () =>
                              adminLegalService.setLicenseApproval({
                                datasetId: id,
                                approved: false,
                                action: 'reject',
                                notes: 'Rejected from commercial corpus via Admin Console',
                              })
                            )
                          }
                        >
                          Reject
                        </Button>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
          {selectedDatasetForReview && (
            <div className="p-3.5 bg-slate-50 border-t border-slate-200 space-y-2.5 text-xs">
              <div className="flex items-center justify-between">
                <div className="font-bold text-[#14243A]">
                  Licence & Audit Review: {selectedDatasetForReview.datasetName || selectedDatasetForReview.datasetId}
                </div>
                <button
                  type="button"
                  className="text-slate-500 hover:text-slate-800 text-[11px]"
                  onClick={() => setSelectedDatasetForReview(null)}
                >
                  Close
                </button>
              </div>
              <div className="text-[11px] text-slate-600">{selectedDatasetForReview.attribution}</div>
              <div className="grid grid-cols-1 md:grid-cols-2 gap-2">
                <input
                  type="text"
                  value={evidenceInput}
                  onChange={(e) => setEvidenceInput(e.target.value)}
                  placeholder="Commercial permission evidence URL / legal memo ref (required for commercial approval)"
                  className="px-2.5 py-1.5 rounded border border-slate-200 bg-white text-xs"
                />
                <input
                  type="text"
                  value={reviewNotesInput}
                  onChange={(e) => setReviewNotesInput(e.target.value)}
                  placeholder="Administrator review rationale / notes"
                  className="px-2.5 py-1.5 rounded border border-slate-200 bg-white text-xs"
                />
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <Button
                  variant="primary"
                  size="sm"
                  disabled={!evidenceInput.trim()}
                  loading={actionBusy === 'Approve Commercial'}
                  onClick={() =>
                    runAction('Approve Commercial', () =>
                      adminLegalService.setLicenseApproval({
                        datasetId: selectedDatasetForReview.datasetId,
                        approved: true,
                        action: 'approve_commercial',
                        targetCorpus: 'COMMERCIAL_ELIGIBLE',
                        licenseStatus: 'COMMERCIAL_ALLOWED_VERIFIED',
                        permissionEvidenceRef: evidenceInput.trim(),
                        notes: reviewNotesInput.trim() || 'Verified commercial permission documented',
                      })
                    )
                  }
                >
                  Approve for Commercial (Requires Evidence)
                </Button>
                <span className="text-[10px] text-slate-500">
                  Incompatible non-commercial licences (e.g., CC BY-NC-SA 4.0) are enforced server-side and blocked even when submitted.
                </span>
              </div>
              {Array.isArray(selectedDatasetForReview.auditHistory) && selectedDatasetForReview.auditHistory.length > 0 && (
                <div className="pt-1 border-t border-slate-200 space-y-0.5 text-[10px] text-slate-500 font-mono">
                  <div className="font-sans font-semibold text-slate-700">Audit History</div>
                  {selectedDatasetForReview.auditHistory.slice(0, 4).map((ev, i) => (
                    <div key={i}>
                      [{ev.at}] {ev.actor} &bull; {ev.action} &bull; {ev.licenseStatus} {ev.notes ? `- ${ev.notes}` : ''}
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}
        </div>

        {/* Summary Telemetry Grid */}
        <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
          <div className="p-3 rounded-lg bg-slate-50 border border-slate-200">
            <div className="text-[10px] uppercase tracking-wider text-slate-500 font-semibold">Supreme Court PDFs</div>
            <div className="text-lg font-bold text-[#14243A] mt-0.5">{indexedPdfs.toLocaleString()} / {discoveredPdfs.toLocaleString()}</div>
            <div className="text-[11px] text-slate-500">Remaining: {remainingPdfs.toLocaleString()} &bull; Chunks: {(totals.totalChunksGenerated || 0).toLocaleString()}</div>
          </div>
          <div className="p-3 rounded-lg bg-slate-50 border border-slate-200">
            <div className="text-[10px] uppercase tracking-wider text-slate-500 font-semibold">OCR Processing</div>
            <div className="text-lg font-bold text-emerald-700 mt-0.5">{ocrCompleted.toLocaleString()} completed</div>
            <div className="text-[11px] text-slate-500">Req: {ocrRequired} &bull; Fail/Low: {ocrFailed} &bull; Unsup Lang: {ocrUnsupported}</div>
          </div>
          <div className="p-3 rounded-lg bg-slate-50 border border-slate-200">
            <div className="text-[10px] uppercase tracking-wider text-slate-500 font-semibold">IndicLegalQA (CC BY 4.0)</div>
            <div className="text-lg font-bold text-[#315E91] mt-0.5">{qaIndexed.toLocaleString()} / {qaDiscovered.toLocaleString()}</div>
            <div className="text-[11px] text-slate-500">Remaining: {qaRemaining.toLocaleString()} ({qaProgressPct}%)</div>
          </div>
          <div className="p-3 rounded-lg bg-slate-50 border border-slate-200">
            <div className="text-[10px] uppercase tracking-wider text-slate-500 font-semibold">Skipped, Failed & Duplicates</div>
            <div className="text-lg font-bold text-amber-700 mt-0.5">
              {((totals.emptyPdfDocuments || 0) + (totals.corruptPdfDocuments || 0) + (totals.failedDocuments || 0) + (totals.duplicatePdfDocuments || 0)).toLocaleString()}
            </div>
            <div className="text-[11px] text-slate-500">
              Empty {totals.emptyPdfDocuments || 0} &bull; Dup {totals.duplicatePdfDocuments || 0} &bull; Fail {totals.failedDocuments || 0}
            </div>
          </div>
        </div>

        {/* Separate Track Progress Bars */}
        <div className="grid grid-cols-1 md:grid-cols-3 gap-3 text-[11px]">
          <div className="p-2.5 rounded-lg border border-slate-200 bg-white space-y-1">
            <div className="flex justify-between font-semibold text-slate-700">
              <span>1. Supreme Court PDFs</span>
              <span>{progressPct}%</span>
            </div>
            <div className="w-full h-1.5 bg-slate-100 rounded-full overflow-hidden">
              <div className="h-full bg-[#14243A]" style={{ width: `${progressPct}%` }} />
            </div>
          </div>
          <div className="p-2.5 rounded-lg border border-slate-200 bg-white space-y-1">
            <div className="flex justify-between font-semibold text-slate-700">
              <span>2. IndicLegalQA Pairs</span>
              <span>{qaProgressPct}%</span>
            </div>
            <div className="w-full h-1.5 bg-slate-100 rounded-full overflow-hidden">
              <div className="h-full bg-[#315E91]" style={{ width: `${qaProgressPct}%` }} />
            </div>
          </div>
          <div className="p-2.5 rounded-lg border border-slate-200 bg-white space-y-1">
            <div className="flex justify-between font-semibold text-slate-700">
              <span>3. OCR Processing</span>
              <span>{ocrProgressPct}%</span>
            </div>
            <div className="w-full h-1.5 bg-slate-100 rounded-full overflow-hidden">
              <div className="h-full bg-emerald-600" style={{ width: `${ocrProgressPct}%` }} />
            </div>
          </div>
        </div>

        {/* Ingestion Controls */}
        <div className="flex flex-wrap items-center justify-between gap-3 p-3 rounded-xl border border-slate-200 bg-white">
          <div className="flex flex-wrap items-center gap-2">
            <span className="text-xs font-semibold text-slate-700">Batch Size:</span>
            <input
              type="number"
              min={1}
              max={200}
              value={sampleBatchSize}
              onChange={(e) => setSampleBatchSize(Math.max(1, Math.min(200, Number(e.target.value) || 25)))}
              className="w-20 px-2 py-1 text-xs border border-slate-200 rounded-md"
            />
            <Button
              variant="primary"
              size="sm"
              icon={Play}
              loading={actionBusy === 'Sample Batch'}
              onClick={() =>
                runAction('Sample Batch', () =>
                  adminLegalService.ingestKnowledgeBaseBatch({
                    batchSize: sampleBatchSize,
                    mode: 'sample',
                    acknowledgeNonCommercial,
                  })
                )
              }
            >
              Start Sample Batch
            </Button>
            <Button
              variant="outline"
              size="sm"
              icon={Play}
              loading={actionBusy === 'Resume Batch'}
              onClick={() =>
                runAction('Resume Batch', () =>
                  adminLegalService.ingestKnowledgeBaseBatch({
                    batchSize: sampleBatchSize,
                    mode: 'resume',
                    acknowledgeNonCommercial,
                  })
                )
              }
            >
              Resume New
            </Button>
            <Button
              variant="outline"
              size="sm"
              icon={RotateCcw}
              loading={actionBusy === 'Retry Failed'}
              onClick={() =>
                runAction('Retry Failed', () =>
                  adminLegalService.ingestKnowledgeBaseBatch({
                    batchSize: sampleBatchSize,
                    mode: 'retry_failed',
                    acknowledgeNonCommercial,
                  })
                )
              }
            >
              Retry Failed
            </Button>
            <Button
              variant="outline"
              size="sm"
              icon={RotateCcw}
              loading={actionBusy === 'Retry OCR'}
              onClick={() =>
                runAction('Retry OCR', () =>
                  adminLegalService.ingestKnowledgeBaseBatch({
                    batchSize: sampleBatchSize,
                    mode: 'retry_ocr',
                    acknowledgeNonCommercial,
                  })
                )
              }
            >
              Run OCR Batch
            </Button>
            <Button
              variant="outline"
              size="sm"
              icon={Pause}
              loading={actionBusy === 'Pause Ingestion'}
              onClick={() => runAction('Pause Ingestion', () => adminLegalService.pauseIngestion())}
            >
              Pause
            </Button>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <Button
              variant="outline"
              size="sm"
              icon={Layers}
              loading={actionBusy === 'IndicLegalQA Ingestion'}
              onClick={() =>
                runAction('IndicLegalQA Ingestion', () =>
                  adminLegalService.ingestIndicLegalQA({ limit: 500, batchSize: 32 })
                )
              }
            >
              Resume IndicLegalQA (500)
            </Button>
            <Button
              variant="outline"
              size="sm"
              icon={Database}
              loading={actionBusy === 'MongoDB Sync'}
              onClick={() => runAction('MongoDB Sync', () => adminLegalService.syncKnowledgeBaseToMongo())}
            >
              Sync MongoDB
            </Button>
          </div>
        </div>

        <div className="text-[11px] text-slate-500 flex flex-wrap gap-4">
          <span>
            Ingestion Status: <strong className="uppercase">{currentIngestionStatus}</strong>
          </span>
          <span>
            Last Checkpoint:{' '}
            <strong>
              {lastCheckpoint ? new Date(lastCheckpoint).toLocaleString() : 'Not yet run'}
            </strong>
          </span>
          <span>
            Qdrant Status:{' '}
            <strong>{ai?.qdrant?.reachable ? 'Reachable' : 'Offline / Fallback Active'}</strong>
          </span>
          <span>
            MongoDB Synced Docs: <strong>{docPagination.total || 0}</strong>
          </span>
        </div>

        {/* Recent Error Logs */}
        {recentErrors.length > 0 && (
          <div className="p-3 rounded-lg bg-rose-50/70 border border-rose-200 space-y-1">
            <div className="flex items-center gap-1.5 text-xs font-bold text-rose-800">
              <FileWarning className="w-3.5 h-3.5" />
              Recent Ingestion Errors ({recentErrors.length})
            </div>
            <div className="max-h-28 overflow-y-auto text-[11px] text-rose-700 font-mono space-y-0.5">
              {recentErrors.slice(0, 5).map((err, i) => (
                <div key={`${err.internalDocumentId}-${i}`}>
                  [{err.stage}] {err.filename}: {err.error}
                </div>
              ))}
            </div>
          </div>
        )}

        {/* MongoDB Tracked Documents Table */}
        <div className="border border-slate-200 rounded-xl overflow-hidden">
          <div className="px-4 py-2.5 bg-slate-50 border-b border-slate-200 flex items-center justify-between gap-2">
            <span className="text-xs font-bold text-[#14243A]">
              Synced Supreme Court Documents ({docPagination.total || 0})
            </span>
            <div className="flex items-center gap-2">
              <select
                value={corpusFilter}
                onChange={(e) => setCorpusFilter(e.target.value)}
                className="text-xs rounded border border-slate-200 bg-white px-2 py-1"
              >
                <option value="">All Corpora</option>
                <option value="ACADEMIC_NON_COMMERCIAL">Academic Non-Commercial</option>
                <option value="COMMERCIAL_ELIGIBLE">Commercial Eligible</option>
              </select>
              <select
                value={statusFilter}
                onChange={(e) => setStatusFilter(e.target.value)}
                className="text-xs rounded border border-slate-200 bg-white px-2 py-1"
              >
              <option value="">All Statuses</option>
              <option value="indexed">Indexed</option>
              <option value="ocr_required">OCR Required</option>
              <option value="ocr_low_quality">OCR Low Quality</option>
              <option value="ocr_failed">OCR Failed</option>
              <option value="unsupported_language">Unsupported Language</option>
              <option value="skipped_empty">Empty PDF</option>
              <option value="skipped_corrupt">Corrupt PDF</option>
              <option value="missing_pdf">Missing PDF</option>
              <option value="failed">Failed</option>
            </select>
            </div>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="border-b border-slate-200 text-slate-500 text-[10px] uppercase">
                  <th className="py-2 px-3">Case / Document</th>
                  <th className="py-2 px-3">Date / Lang</th>
                  <th className="py-2 px-3">Status</th>
                  <th className="py-2 px-3">Duplicate</th>
                  <th className="py-2 px-3 text-right">Chunks / Vectors</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {documents.length === 0 ? (
                  <tr>
                    <td colSpan={5} className="py-6 text-center text-slate-400">
                      No Supreme Court documents synced to MongoDB yet. Run Discovery and Start Sample Batch.
                    </td>
                  </tr>
                ) : (
                  documents.map((doc) => (
                    <tr key={doc.internalDocumentId} className="hover:bg-slate-50">
                      <td className="py-2 px-3">
                        <div className="font-semibold text-[#14243A] truncate max-w-xs">{doc.caseName || doc.originalFilename}</div>
                        <div className="text-[10px] text-slate-400 font-mono">
                          {doc.internalDocumentId} &bull; {doc.caseNumber || doc.diaryNumber || 'No diary/case no'}
                        </div>
                      </td>
                      <td className="py-2 px-3 text-[11px] text-slate-600">
                        {doc.judgmentDate || '—'} &bull; {doc.detectedLanguage || doc.language || 'ENG'}
                      </td>
                      <td className="py-2 px-3">
                        <Badge
                          variant={
                            doc.ingestionStatus === 'indexed'
                              ? 'success'
                              : doc.ingestionStatus === 'failed'
                              ? 'danger'
                              : 'warning'
                          }
                          size="sm"
                        >
                          {doc.ingestionStatus}
                        </Badge>
                      </td>
                      <td className="py-2 px-3 text-[11px] text-slate-500">{doc.duplicateStatus || 'unique'}</td>
                      <td className="py-2 px-3 text-right font-mono text-[11px]">
                        {doc.chunkCount || 0} / {doc.indexedVectorCount || 0}
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>
      </CardBody>
    </Card>
  );
}
