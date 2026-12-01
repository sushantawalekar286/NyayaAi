import React, { useState, useEffect, useCallback } from 'react';
import {
  Sparkles,
  RefreshCw,
  AlertTriangle,
  CheckCircle2,
  Clock,
  Users,
  Scale,
  FileText,
  AlertCircle,
  HelpCircle,
  ChevronDown,
  ChevronUp,
  Plus,
  Trash2,
  Check,
  Edit3,
  ExternalLink,
  ShieldAlert,
  Info,
  Calendar,
} from 'lucide-react';
import Button from '../../../components/common/Button';
import Badge from '../../../components/common/Badge';
import Card, { CardHeader, CardTitle, CardBody } from '../../../components/common/Card';
import Modal from '../../../components/common/Modal';
import LoadingSpinner from '../../../components/common/LoadingSpinner';
import caseService from '../../../services/case.service';

export const MANDATORY_CASE_INTELLIGENCE_DISCLAIMER =
  'DISCLAIMER: NyayaAI Case Intelligence provides automated analysis for informational, ' +
  'research, and organizational purposes only. It does not constitute formal legal advice, ' +
  'judicial determination, or advocate representation. All AI-extracted facts, dates, issues, ' +
  'and statutory cross-mappings are suggestions subject to professional verification by a licensed ' +
  'advocate under Indian Law. Presumption of innocence is strictly maintained: allegations recorded ' +
  'in complaints or FIRs represent claims made by the informant and do not constitute proven facts ' +
  'until adjudicated by a competent court of law.';

export default function CaseIntelligenceTab({ caseId, isLive, onUpdateCase }) {
  const [report, setReport] = useState(null);
  const [fullIntelligence, setFullIntelligence] = useState(null);
  const [history, setHistory] = useState([]);
  const [parties, setParties] = useState([]);
  const [issues, setIssues] = useState([]);
  const [timelineEvents, setTimelineEvents] = useState([]);

  const [isLoading, setIsLoading] = useState(false);
  const [isGenerating, setIsGenerating] = useState(false);
  const [error, setError] = useState(null);

  // Sub-tabs for intelligence dossier
  const [subTab, setSubTab] = useState('brief'); // 'brief' | 'chronology' | 'parties' | 'issues' | 'contradictions'

  // Edit / Add Modal States
  const [partyModalOpen, setPartyModalOpen] = useState(false);
  const [editingParty, setEditingParty] = useState(null);
  const [partyForm, setPartyForm] = useState({ name: '', role: 'Petitioner', entityType: 'Individual', description: '' });

  const [issueModalOpen, setIssueModalOpen] = useState(false);
  const [editingIssue, setEditingIssue] = useState(null);
  const [issueForm, setIssueForm] = useState({ title: '', description: '', issueCategory: 'Substantive Law', priority: 'Medium' });

  const [timelineModalOpen, setTimelineModalOpen] = useState(false);
  const [editingTimeline, setEditingTimeline] = useState(null);
  const [timelineForm, setTimelineForm] = useState({ title: '', description: '', eventDate: '', eventType: 'Hearing' });

  // 1. Fetch live report, history, parties, issues, timeline
  const loadIntelligenceData = useCallback(async () => {
    if (!caseId || !isLive) return;

    try {
      setIsLoading(true);
      setError(null);

      const [reportRes, historyRes, partiesRes, issuesRes, timelineRes] = await Promise.allSettled([
        caseService.getActiveIntelligenceReport(caseId),
        caseService.getIntelligenceHistory(caseId),
        caseService.getCaseParties(caseId),
        caseService.getCaseIssues(caseId),
        caseService.getCaseTimeline(caseId),
      ]);

      if (reportRes.status === 'fulfilled' && reportRes.value?.data) {
        setReport(reportRes.value.data.report);
        setFullIntelligence(reportRes.value.data.fullIntelligence);
      } else {
        setReport(null);
        setFullIntelligence(null);
      }

      if (historyRes.status === 'fulfilled' && historyRes.value?.data?.reports) {
        setHistory(historyRes.value.data.reports);
      }

      if (partiesRes.status === 'fulfilled' && partiesRes.value?.data?.parties) {
        setParties(partiesRes.value.data.parties);
      }

      if (issuesRes.status === 'fulfilled' && issuesRes.value?.data?.issues) {
        setIssues(issuesRes.value.data.issues);
      }

      if (timelineRes.status === 'fulfilled' && timelineRes.value?.data?.events) {
        setTimelineEvents(timelineRes.value.data.events);
      }
    } catch (err) {
      console.error('Failed to load case intelligence data:', err);
      setError(err.response?.data?.error?.message || err.message || 'Failed to load intelligence dossier');
    } finally {
      setIsLoading(false);
    }
  }, [caseId, isLive]);

  useEffect(() => {
    loadIntelligenceData();
  }, [loadIntelligenceData]);

  // 2. Trigger Generation
  const handleGenerateIntelligence = async () => {
    if (!caseId) return;
    try {
      setIsGenerating(true);
      setError(null);

      const res = await caseService.generateIntelligence(caseId, { force: true });
      if (res?.data?.report) {
        setReport(res.data.report);
        setFullIntelligence(res.data.fullIntelligence);
        if (onUpdateCase) onUpdateCase();
        await loadIntelligenceData();
      }
    } catch (err) {
      console.error('Generation error:', err);
      setError(err.response?.data?.error?.message || err.message || 'Intelligence generation failed.');
    } finally {
      setIsGenerating(false);
    }
  };

  // 3. Select Historical Version
  const handleSelectVersion = async (reportId) => {
    try {
      setIsLoading(true);
      const res = await caseService.getIntelligenceReportVersion(caseId, reportId);
      if (res?.data?.report) {
        setReport(res.data.report);
        setFullIntelligence(res.data.fullIntelligence);
      }
    } catch (err) {
      console.error('Version load error:', err);
    } finally {
      setIsLoading(false);
    }
  };

  // 4. Verify & Delete Handlers for Parties
  const handleVerifyParty = async (partyId) => {
    try {
      const res = await caseService.verifyCaseParty(caseId, partyId);
      if (res?.data?.party) {
        setParties((prev) => prev.map((p) => (p._id === partyId ? res.data.party : p)));
      }
    } catch (err) {
      alert('Verification failed: ' + (err.response?.data?.error?.message || err.message));
    }
  };

  const handleDeleteParty = async (partyId) => {
    if (!window.confirm('Are you sure you want to delete this party from the dossier?')) return;
    try {
      await caseService.deleteCaseParty(caseId, partyId);
      setParties((prev) => prev.filter((p) => p._id !== partyId));
    } catch (err) {
      alert('Delete failed: ' + (err.response?.data?.error?.message || err.message));
    }
  };

  // 5. Verify & Delete Handlers for Issues
  const handleVerifyIssue = async (issueId) => {
    try {
      const res = await caseService.verifyCaseIssue(caseId, issueId);
      if (res?.data?.issue) {
        setIssues((prev) => prev.map((i) => (i._id === issueId ? res.data.issue : i)));
      }
    } catch (err) {
      alert('Verification failed: ' + (err.response?.data?.error?.message || err.message));
    }
  };

  const handleDeleteIssue = async (issueId) => {
    if (!window.confirm('Are you sure you want to remove this framed legal issue?')) return;
    try {
      await caseService.deleteCaseIssue(caseId, issueId);
      setIssues((prev) => prev.filter((i) => i._id !== issueId));
    } catch (err) {
      alert('Delete failed: ' + (err.response?.data?.error?.message || err.message));
    }
  };

  // 6. Verify & Delete Handlers for Timeline Milestones
  const handleVerifyTimeline = async (eventId) => {
    try {
      const res = await caseService.verifyTimelineEvent(caseId, eventId);
      if (res?.data?.event) {
        setTimelineEvents((prev) => prev.map((e) => (e._id === eventId ? res.data.event : e)));
      }
    } catch (err) {
      alert('Verification failed: ' + (err.response?.data?.error?.message || err.message));
    }
  };

  const handleDeleteTimeline = async (eventId) => {
    if (!window.confirm('Are you sure you want to remove this chronological milestone?')) return;
    try {
      await caseService.deleteTimelineEvent(caseId, eventId);
      setTimelineEvents((prev) => prev.filter((e) => e._id !== eventId));
    } catch (err) {
      alert('Delete failed: ' + (err.response?.data?.error?.message || err.message));
    }
  };

  // Safe Accessors
  const summaryOverview = report?.summaryOverview || fullIntelligence?.summaryOverview || {};
  const contradictions = fullIntelligence?.contradictions || report?.contradictionsSummary || [];
  const missingInfo = fullIntelligence?.missingInformation || report?.missingInformationSummary || [];
  const coverage = report?.coverage || fullIntelligence?.coverage || {};

  return (
    <div className="space-y-6">
      {/* Top Banner / Actions Card */}
      <div className="p-6 rounded-2xl bg-white border border-slate-200/90 shadow-2xs space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div>
            <div className="flex items-center gap-2">
              <span className="p-2 rounded-xl bg-[#14243A] text-white">
                <Sparkles className="w-5 h-5" />
              </span>
              <div>
                <h3 className="text-base sm:text-lg font-black text-[#14243A]">
                  AI Case Intelligence & Multi-Document Reasoning
                </h3>
                <p className="text-xs text-slate-500">
                  Synthesizes pleadings, notices, FIRs, and contracts into a unified legal brief, chronology, and issue framework.
                </p>
              </div>
            </div>
          </div>

          <div className="flex items-center gap-2 flex-wrap">
            {history.length > 0 && (
              <select
                className="px-3 py-1.5 rounded-xl border border-slate-200 bg-slate-50 text-xs font-semibold text-slate-700"
                value={report?._id || ''}
                onChange={(e) => handleSelectVersion(e.target.value)}
              >
                {history.map((h) => (
                  <option key={h._id} value={h._id}>
                    Report v{h.version} ({h.status}) - {new Date(h.createdAt).toLocaleDateString()}
                  </option>
                ))}
              </select>
            )}

            <Button
              variant="primary"
              size="sm"
              icon={isGenerating ? RefreshCw : Sparkles}
              onClick={handleGenerateIntelligence}
              disabled={isGenerating || !isLive}
              className={isGenerating ? 'animate-pulse' : ''}
            >
              {isGenerating
                ? 'Synthesizing...'
                : report
                ? 'Re-Analyze Case'
                : 'Generate Intelligence'}
            </Button>
          </div>
        </div>

        {/* Status Indicators & Metadata Strip */}
        <div className="flex items-center gap-3 pt-2 border-t border-slate-100 flex-wrap text-xs">
          <div className="flex items-center gap-1.5">
            <span className="text-slate-400 font-medium">Status:</span>
            {report?.status === 'completed' && <Badge variant="success">Completed</Badge>}
            {report?.status === 'partial' && <Badge variant="warning">Partial Coverage</Badge>}
            {report?.status === 'processing' && <Badge variant="primary">Processing...</Badge>}
            {report?.status === 'failed' && <Badge variant="danger">Analysis Failed</Badge>}
            {!report && <Badge variant="secondary">Not Generated</Badge>}
          </div>

          {report?.generationMode && (
            <div className="flex items-center gap-1.5">
              <span className="text-slate-400 font-medium">Engine Mode:</span>
              <span className="font-mono text-slate-700 bg-slate-100 px-2 py-0.5 rounded-md">
                {report.generationMode === 'nvidia_nemotron'
                  ? 'NVIDIA Nemotron 3.5'
                  : report.generationMode === 'gemini'
                    ? 'Legacy Gemini'
                    : 'Deterministic Rule Engine'}
              </span>
            </div>
          )}

          {report?.completedAt && (
            <div className="flex items-center gap-1.5 text-slate-500 font-mono">
              <Clock className="w-3.5 h-3.5" />
              <span>{new Date(report.completedAt).toLocaleString()}</span>
            </div>
          )}

          {coverage?.documentsAnalyzed !== undefined && (
            <div className="flex items-center gap-1.5 text-slate-500">
              <FileText className="w-3.5 h-3.5" />
              <span>{coverage.documentsAnalyzed} Document(s) Analyzed</span>
            </div>
          )}
        </div>

        {/* Warning / Error Banners */}
        {error && (
          <div className="p-3.5 rounded-xl bg-red-50 border border-red-200 text-red-800 text-xs flex items-start gap-2.5">
            <AlertCircle className="w-4 h-4 shrink-0 text-red-600 mt-0.5" />
            <div>
              <p className="font-semibold">Analysis Warning / Error</p>
              <p>{error}</p>
            </div>
          </div>
        )}

        {report?.aiExecutionMetadata?.isFallback && (
          <div className="p-3 rounded-xl bg-amber-50 border border-amber-200 text-amber-900 text-xs flex items-center gap-2">
            <AlertTriangle className="w-4 h-4 text-amber-600 shrink-0" />
            <span>
              <strong>Deterministic Mode Active:</strong> Analysis was synthesized using rule-based parsing and statutory cross-walk tables because the LLM service was offline or policy-restricted.
            </span>
          </div>
        )}

        {report?.status === 'partial' && (
          <div className="p-3 rounded-xl bg-blue-50 border border-blue-200 text-blue-900 text-xs flex items-center gap-2">
            <Info className="w-4 h-4 text-blue-600 shrink-0" />
            <span>
              <strong>Partial Analysis:</strong> Complete case documentation is not yet uploaded. Upload petitions, replies, and notice proof of service for exhaustive intelligence.
            </span>
          </div>
        )}
      </div>

      {/* Mandatory Statutory & Presumption of Innocence Disclaimer */}
      <div className="p-4 rounded-xl bg-slate-900 text-slate-300 text-xs leading-relaxed flex items-start gap-3 border border-slate-800">
        <ShieldAlert className="w-5 h-5 text-amber-400 shrink-0 mt-0.5" />
        <div>
          <strong className="text-amber-300 uppercase tracking-wider block mb-1">
            Indian Law & Legal Presumption Notice
          </strong>
          {MANDATORY_CASE_INTELLIGENCE_DISCLAIMER}
        </div>
      </div>

      {isLoading && (
        <div className="p-12 text-center bg-white rounded-2xl border border-slate-200">
          <LoadingSpinner size="lg" />
          <p className="text-xs text-slate-500 mt-3 font-semibold">Loading case intelligence dossier...</p>
        </div>
      )}

      {!isLoading && !report && (
        <div className="p-12 text-center bg-white rounded-2xl border border-dashed border-slate-300 space-y-3">
          <div className="w-12 h-12 rounded-2xl bg-slate-100 flex items-center justify-center mx-auto text-slate-500">
            <Sparkles className="w-6 h-6 text-[#315E91]" />
          </div>
          <h4 className="text-base font-bold text-slate-800">No Intelligence Report Generated Yet</h4>
          <p className="text-xs text-slate-500 max-w-md mx-auto">
            Click <strong>Generate Intelligence</strong> above to analyze all uploaded documents, synthesize an evidence-grounded chronology, disambiguate parties, and frame statutory legal issues.
          </p>
        </div>
      )}

      {!isLoading && report && (
        <>
          {/* Sub-Navigation Bar */}
          <div className="flex items-center gap-2 overflow-x-auto pb-1 border-b border-slate-200">
            {[
              { id: 'brief', label: 'Executive Brief & Strategy', icon: FileText },
              { id: 'chronology', label: `Chronology (${timelineEvents.length})`, icon: Clock },
              { id: 'parties', label: `Parties & Claims (${parties.length})`, icon: Users },
              { id: 'issues', label: `Framed Issues (${issues.length})`, icon: Scale },
              { id: 'contradictions', label: `Contradictions & Gaps (${contradictions.length + missingInfo.length})`, icon: AlertTriangle },
            ].map((tab) => {
              const Icon = tab.icon;
              return (
                <button
                  key={tab.id}
                  onClick={() => setSubTab(tab.id)}
                  className={`px-4 py-2 rounded-xl text-xs font-bold whitespace-nowrap cursor-pointer flex items-center gap-2 transition-all ${
                    subTab === tab.id
                      ? 'bg-[#14243A] text-white shadow-xs'
                      : 'bg-white text-slate-600 hover:bg-slate-100 border border-slate-200'
                  }`}
                >
                  <Icon className="w-4 h-4" />
                  <span>{tab.label}</span>
                </button>
              );
            })}
          </div>

          {/* VIEW 1: EXECUTIVE BRIEFING */}
          {subTab === 'brief' && (
            <div className="space-y-6">
              {/* Background & Case Theory Card */}
              <div className="p-6 rounded-2xl bg-white border border-slate-200/90 shadow-2xs space-y-4">
                <div>
                  <h4 className="text-xs font-bold text-slate-400 uppercase tracking-wider">
                    Matter Factual Background
                  </h4>
                  <p className="text-sm text-slate-800 mt-2 leading-relaxed whitespace-pre-line">
                    {summaryOverview.background || 'Factual background pending document synthesis.'}
                  </p>
                </div>

                <div className="pt-4 border-t border-slate-100">
                  <h4 className="text-xs font-bold text-[#315E91] uppercase tracking-wider">
                    Formulated Case Theory
                  </h4>
                  <p className="text-sm text-slate-800 mt-2 leading-relaxed font-serif italic bg-slate-50 p-4 rounded-xl border border-slate-200">
                    "{summaryOverview.caseTheory || 'Legal theory formulation pending.'}"
                  </p>
                </div>
              </div>

              {/* Strengths & Vulnerabilities Grid */}
              <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
                {/* Strengths */}
                <div className="p-5 rounded-2xl bg-emerald-50/60 border border-emerald-200/80 space-y-3">
                  <div className="flex items-center gap-2 text-emerald-900 font-bold text-sm">
                    <CheckCircle2 className="w-4 h-4 text-emerald-600" />
                    <span>Identified Case Strengths</span>
                  </div>
                  <ul className="space-y-2 text-xs text-emerald-950">
                    {(summaryOverview.keyStrengths || []).map((s, idx) => (
                      <li key={idx} className="flex items-start gap-2 bg-white/70 p-2.5 rounded-xl border border-emerald-100">
                        <span className="font-mono font-bold text-emerald-600 mt-0.5">•</span>
                        <span>{s}</span>
                      </li>
                    ))}
                    {(!summaryOverview.keyStrengths || summaryOverview.keyStrengths.length === 0) && (
                      <li className="text-slate-400">None identified yet.</li>
                    )}
                  </ul>
                </div>

                {/* Vulnerabilities & Risks */}
                <div className="p-5 rounded-2xl bg-amber-50/60 border border-amber-200/80 space-y-3">
                  <div className="flex items-center gap-2 text-amber-900 font-bold text-sm">
                    <AlertTriangle className="w-4 h-4 text-amber-600" />
                    <span>Key Vulnerabilities & Risks</span>
                  </div>
                  <ul className="space-y-2 text-xs text-amber-950">
                    {(summaryOverview.keyVulnerabilities || []).map((v, idx) => (
                      <li key={idx} className="flex items-start gap-2 bg-white/70 p-2.5 rounded-xl border border-amber-100">
                        <span className="font-mono font-bold text-amber-600 mt-0.5">•</span>
                        <span>{v}</span>
                      </li>
                    ))}
                    {(!summaryOverview.keyVulnerabilities || summaryOverview.keyVulnerabilities.length === 0) && (
                      <li className="text-slate-400">None identified.</li>
                    )}
                  </ul>
                </div>
              </div>

              {/* Strategic Next Steps */}
              <div className="p-5 rounded-2xl bg-white border border-slate-200/90 shadow-2xs space-y-3">
                <div className="flex items-center gap-2 text-slate-800 font-bold text-sm">
                  <Scale className="w-4 h-4 text-[#315E91]" />
                  <span>Advocate Recommended Next Steps & Applications</span>
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
                  {(summaryOverview.recommendedNextSteps || []).map((step, idx) => (
                    <div key={idx} className="p-3.5 rounded-xl bg-slate-50 border border-slate-200 text-xs text-slate-700 flex items-start gap-2.5">
                      <span className="w-5 h-5 rounded-full bg-[#14243A] text-white flex items-center justify-center font-bold text-[10px] shrink-0 mt-0.5">
                        {idx + 1}
                      </span>
                      <span>{step}</span>
                    </div>
                  ))}
                </div>
              </div>
            </div>
          )}

          {/* VIEW 2: PROCEDURAL CHRONOLOGY */}
          {subTab === 'chronology' && (
            <div className="space-y-4">
              <div className="flex items-center justify-between">
                <div>
                  <h4 className="text-sm font-bold text-slate-800">Legal Chronology Stream</h4>
                  <p className="text-xs text-slate-500">
                    Chronologically synthesized milestones. AI-extracted items remain unverified until approved.
                  </p>
                </div>
                <Button
                  variant="outline"
                  size="sm"
                  icon={Plus}
                  onClick={() => {
                    setEditingTimeline(null);
                    setTimelineForm({ title: '', description: '', eventDate: '', eventType: 'Hearing' });
                    setTimelineModalOpen(true);
                  }}
                >
                  Add Milestone
                </Button>
              </div>

              {timelineEvents.length === 0 ? (
                <div className="p-8 text-center bg-white rounded-2xl border border-slate-200 text-slate-400 text-xs">
                  No chronological events recorded for this case matter yet.
                </div>
              ) : (
                <div className="relative pl-6 space-y-4 before:absolute before:left-2 before:top-2 before:bottom-2 before:w-0.5 before:bg-slate-200">
                  {timelineEvents.map((ev) => (
                    <div key={ev._id} className="relative flex items-start gap-4">
                      <div className="absolute -left-6 top-2 w-4 h-4 rounded-full border-2 border-white bg-[#315E91] ring-4 ring-slate-100 shrink-0" />
                      <div className="p-4 rounded-2xl bg-white border border-slate-200/90 shadow-2xs flex-1 space-y-2">
                        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                          <div className="flex items-center gap-2 flex-wrap">
                            <span className="font-mono text-xs font-bold text-[#315E91] bg-slate-100 px-2 py-0.5 rounded-md">
                              {new Date(ev.eventDate).toLocaleDateString('en-IN', {
                                day: '2-digit',
                                month: 'short',
                                year: 'numeric',
                              })}
                            </span>
                            <Badge variant="secondary" size="sm">
                              {ev.eventType}
                            </Badge>
                            {ev.dateCertainty && ev.dateCertainty !== 'exact' && (
                              <Badge variant="warning" size="sm">
                                Certainty: {ev.dateCertainty}
                              </Badge>
                            )}
                            {ev.isVerified ? (
                              <Badge variant="success" size="sm" className="flex items-center gap-1">
                                <Check className="w-3 h-3" />
                                <span>Verified</span>
                              </Badge>
                            ) : (
                              <Badge variant="secondary" size="sm" className="text-amber-700 bg-amber-50 border border-amber-200">
                                Unverified AI Extraction
                              </Badge>
                            )}
                          </div>

                          <div className="flex items-center gap-1 shrink-0">
                            {!ev.isVerified && (
                              <Button
                                variant="outline"
                                size="xs"
                                icon={Check}
                                onClick={() => handleVerifyTimeline(ev._id)}
                              >
                                Verify
                              </Button>
                            )}
                            <Button
                              variant="ghost"
                              size="xs"
                              icon={Trash2}
                              onClick={() => handleDeleteTimeline(ev._id)}
                              className="text-red-600 hover:bg-red-50"
                            />
                          </div>
                        </div>

                        <h5 className="text-sm font-bold text-slate-900">{ev.title}</h5>
                        <p className="text-xs text-slate-600 leading-relaxed">{ev.description}</p>

                        {/* Conflict Warning if present */}
                        {ev.conflictDetails && (
                          <div className="p-2.5 rounded-xl bg-red-50 border border-red-200 text-red-800 text-xs flex items-center gap-2">
                            <AlertTriangle className="w-4 h-4 text-red-600 shrink-0" />
                            <span>{ev.conflictDetails}</span>
                          </div>
                        )}

                        {/* Provenance */}
                        {ev.documentId && (
                          <div className="pt-2 text-[11px] text-slate-400 font-mono flex items-center gap-2">
                            <span>Source Doc: {ev.documentId?.fileName || 'Attached Case File'}</span>
                            {ev.pageNumber && <span>• Page {ev.pageNumber}</span>}
                          </div>
                        )}
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}

          {/* VIEW 3: PARTIES & PARTICIPANTS */}
          {subTab === 'parties' && (
            <div className="space-y-4">
              <div className="flex items-center justify-between">
                <div>
                  <h4 className="text-sm font-bold text-slate-800">Litigation Parties & Accused Persons</h4>
                  <p className="text-xs text-slate-500">
                    Disambiguated entities. Presumption of innocence is strictly maintained: all claims are unproven allegations.
                  </p>
                </div>
                <Button
                  variant="outline"
                  size="sm"
                  icon={Plus}
                  onClick={() => {
                    setEditingParty(null);
                    setPartyForm({ name: '', role: 'Petitioner', entityType: 'Individual', description: '' });
                    setPartyModalOpen(true);
                  }}
                >
                  Add Party
                </Button>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                {parties.map((p) => (
                  <div key={p._id} className="p-5 rounded-2xl bg-white border border-slate-200/90 shadow-2xs space-y-3">
                    <div className="flex items-start justify-between gap-3">
                      <div>
                        <div className="flex items-center gap-2 flex-wrap">
                          <Badge variant="primary" size="sm">
                            {p.role}
                          </Badge>
                          <span className="text-[11px] font-semibold text-slate-500 bg-slate-100 px-2 py-0.5 rounded-md">
                            {p.entityType}
                          </span>
                          {p.isVerified ? (
                            <Badge variant="success" size="sm">Verified</Badge>
                          ) : (
                            <Badge variant="secondary" size="sm" className="bg-amber-50 text-amber-700 border border-amber-200">
                              Unverified
                            </Badge>
                          )}
                        </div>
                        <h5 className="text-base font-bold text-slate-900 mt-2">{p.name}</h5>
                      </div>

                      <div className="flex items-center gap-1">
                        {!p.isVerified && (
                          <Button
                            variant="outline"
                            size="xs"
                            icon={Check}
                            onClick={() => handleVerifyParty(p._id)}
                          >
                            Verify
                          </Button>
                        )}
                        <Button
                          variant="ghost"
                          size="xs"
                          icon={Trash2}
                          onClick={() => handleDeleteParty(p._id)}
                          className="text-red-600 hover:bg-red-50"
                        />
                      </div>
                    </div>

                    {p.description && (
                      <p className="text-xs text-slate-600 leading-relaxed">{p.description}</p>
                    )}

                    {p.representedBy && (
                      <p className="text-xs text-slate-500">
                        <strong className="text-slate-700">Represented by:</strong> {p.representedBy}
                      </p>
                    )}

                    {/* Claims / Allegations with Presumption of Innocence Warning */}
                    {p.associatedClaims && p.associatedClaims.length > 0 && (
                      <div className="pt-2 border-t border-slate-100 space-y-1.5">
                        <span className="text-[11px] font-bold text-slate-400 uppercase tracking-wider block">
                          Recorded Allegations & Demands:
                        </span>
                        {p.associatedClaims.map((claim, cIdx) => (
                          <div key={cIdx} className="p-2.5 rounded-xl bg-slate-50 border border-slate-200 text-xs text-slate-700 space-y-1">
                            <div className="flex items-center gap-2">
                              <Badge variant="warning" size="xs">
                                Allegation (Unproven)
                              </Badge>
                              {claim.pageNumber && (
                                <span className="text-[10px] text-slate-400 font-mono">Page {claim.pageNumber}</span>
                              )}
                            </div>
                            <p>{claim.summary}</p>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* VIEW 4: FRAMED LEGAL ISSUES & STATUTORY MAPPING */}
          {subTab === 'issues' && (
            <div className="space-y-4">
              <div className="flex items-center justify-between">
                <div>
                  <h4 className="text-sm font-bold text-slate-800">Framed Legal Issues & Statutory Cross-Walk</h4>
                  <p className="text-xs text-slate-500">
                    Substantive, procedural, and evidentiary issues cross-mapped between colonial codes (IPC/CrPC/IEA) and new statutory enactments (BNS/BNSS/BSA).
                  </p>
                </div>
                <Button
                  variant="outline"
                  size="sm"
                  icon={Plus}
                  onClick={() => {
                    setEditingIssue(null);
                    setIssueForm({ title: '', description: '', issueCategory: 'Substantive Law', priority: 'Medium' });
                    setIssueModalOpen(true);
                  }}
                >
                  Add Issue
                </Button>
              </div>

              <div className="space-y-4">
                {issues.map((iss) => (
                  <div key={iss._id} className="p-5 rounded-2xl bg-white border border-slate-200/90 shadow-2xs space-y-3">
                    <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-3">
                      <div>
                        <div className="flex items-center gap-2 flex-wrap">
                          <Badge variant="secondary" size="sm">
                            {iss.issueCategory}
                          </Badge>
                          <Badge
                            variant={iss.priority === 'High' ? 'danger' : iss.priority === 'Medium' ? 'warning' : 'secondary'}
                            size="sm"
                          >
                            Priority: {iss.priority}
                          </Badge>
                          <span className="text-xs font-semibold text-slate-600 bg-slate-100 px-2 py-0.5 rounded-md">
                            Status: {iss.status}
                          </span>
                          {iss.isVerified ? (
                            <Badge variant="success" size="sm">Verified</Badge>
                          ) : (
                            <Badge variant="secondary" size="sm" className="bg-amber-50 text-amber-700 border border-amber-200">
                              Unverified AI Issue
                            </Badge>
                          )}
                        </div>
                        <h5 className="text-base font-bold text-slate-900 mt-2">{iss.title}</h5>
                      </div>

                      <div className="flex items-center gap-1 shrink-0">
                        {!iss.isVerified && (
                          <Button
                            variant="outline"
                            size="xs"
                            icon={Check}
                            onClick={() => handleVerifyIssue(iss._id)}
                          >
                            Verify
                          </Button>
                        )}
                        <Button
                          variant="ghost"
                          size="xs"
                          icon={Trash2}
                          onClick={() => handleDeleteIssue(iss._id)}
                          className="text-red-600 hover:bg-red-50"
                        />
                      </div>
                    </div>

                    <p className="text-xs text-slate-600 leading-relaxed">{iss.description}</p>

                    {/* Statutory Cross-Walk Cards */}
                    {iss.relatedStatutoryProvisions && iss.relatedStatutoryProvisions.length > 0 && (
                      <div className="pt-3 border-t border-slate-100 space-y-2">
                        <span className="text-[11px] font-bold text-slate-400 uppercase tracking-wider block">
                          Applicable Statutory Enactments & Cross-Walk:
                        </span>
                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                          {iss.relatedStatutoryProvisions.map((prov, prIdx) => (
                            <div key={prIdx} className="p-3 rounded-xl bg-slate-50 border border-slate-200 text-xs space-y-1">
                              <div className="flex items-center justify-between">
                                <span className="font-bold text-[#14243A]">
                                  {prov.statute} — {prov.section}
                                </span>
                                <Badge variant="gold" size="xs">
                                  {prov.statutoryVersion}
                                </Badge>
                              </div>
                              {prov.crossReference && (
                                <p className="text-[11px] text-[#315E91] font-medium">
                                  ↔ {prov.crossReference}
                                </p>
                              )}
                              {prov.applicabilityRationale && (
                                <p className="text-[11px] text-slate-500 italic">{prov.applicabilityRationale}</p>
                              )}
                            </div>
                          ))}
                        </div>
                      </div>
                    )}
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* VIEW 5: CONTRADICTIONS & EVIDENCE GAPS */}
          {subTab === 'contradictions' && (
            <div className="space-y-6">
              {/* Contradictions Section */}
              <div className="space-y-3">
                <div className="flex items-center gap-2">
                  <AlertTriangle className="w-4 h-4 text-amber-600" />
                  <h4 className="text-sm font-bold text-slate-800">
                    Flagged Inconsistencies & Cross-Document Contradictions
                  </h4>
                </div>

                {contradictions.length === 0 ? (
                  <div className="p-6 text-center bg-white rounded-2xl border border-slate-200 text-slate-400 text-xs">
                    No cross-document factual or financial contradictions detected.
                  </div>
                ) : (
                  <div className="space-y-3">
                    {contradictions.map((c, cIdx) => (
                      <div key={cIdx} className="p-4 rounded-2xl bg-white border border-slate-200/90 shadow-2xs space-y-2.5">
                        <div className="flex items-center justify-between">
                          <span className="text-sm font-bold text-slate-900">{c.topic}</span>
                          <Badge variant={c.severity === 'high' ? 'danger' : 'warning'} size="xs">
                            {c.severity.toUpperCase()} SEVERITY
                          </Badge>
                        </div>
                        <p className="text-xs text-slate-700 leading-relaxed">{c.description}</p>

                        {(c.claimA || c.claimB) && (
                          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 pt-1 text-xs">
                            {c.claimA && (
                              <div className="p-2.5 rounded-xl bg-slate-50 border border-slate-200">
                                <span className="font-semibold text-slate-500 text-[10px] uppercase">Statement A ({c.claimA.source})</span>
                                <p className="mt-1 text-slate-800">{c.claimA.claim}</p>
                              </div>
                            )}
                            {c.claimB && (
                              <div className="p-2.5 rounded-xl bg-slate-50 border border-slate-200">
                                <span className="font-semibold text-slate-500 text-[10px] uppercase">Statement B ({c.claimB.source})</span>
                                <p className="mt-1 text-slate-800">{c.claimB.claim}</p>
                              </div>
                            )}
                          </div>
                        )}

                        {c.conflictRationale && (
                          <p className="text-[11px] text-slate-500 italic">
                            Legal Impact: {c.conflictRationale}
                          </p>
                        )}
                      </div>
                    ))}
                  </div>
                )}
              </div>

              {/* Missing Information & Gaps */}
              <div className="space-y-3 pt-4 border-t border-slate-200">
                <div className="flex items-center gap-2">
                  <HelpCircle className="w-4 h-4 text-[#315E91]" />
                  <h4 className="text-sm font-bold text-slate-800">
                    Missing Evidentiary Items & Case Record Gaps
                  </h4>
                </div>

                {missingInfo.length === 0 ? (
                  <div className="p-6 text-center bg-white rounded-2xl border border-slate-200 text-slate-400 text-xs">
                    No critical evidentiary omissions identified.
                  </div>
                ) : (
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                    {missingInfo.map((m, mIdx) => (
                      <div key={mIdx} className="p-4 rounded-2xl bg-white border border-slate-200/90 shadow-2xs space-y-2">
                        <div className="flex items-center justify-between">
                          <span className="text-xs font-bold text-slate-900">{m.item}</span>
                          <Badge variant="secondary" size="xs">
                            {m.category || 'DOCUMENT'}
                          </Badge>
                        </div>
                        <p className="text-xs text-slate-600">{m.significance}</p>
                        {m.recommendedAction && (
                          <div className="p-2 rounded-lg bg-blue-50/70 border border-blue-100 text-[11px] text-blue-900">
                            <strong>Recommended Action:</strong> {m.recommendedAction}
                          </div>
                        )}
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>
          )}
        </>
      )}

      {/* Add Party Modal */}
      <Modal
        isOpen={partyModalOpen}
        onClose={() => setPartyModalOpen(false)}
        title="Add Case Party / Participant"
      >
        <form
          onSubmit={async (e) => {
            e.preventDefault();
            if (!partyForm.name.trim()) return;
            try {
              const res = await caseService.createCaseParty(caseId, partyForm);
              if (res?.data?.party) {
                setParties((prev) => [...prev, res.data.party]);
                setPartyModalOpen(false);
              }
            } catch (err) {
              alert('Error creating party: ' + err.message);
            }
          }}
          className="space-y-4 text-xs"
        >
          <div>
            <label className="block font-bold text-slate-700 mb-1">Party Full Name / Entity *</label>
            <input
              type="text"
              required
              className="w-full px-3 py-2 rounded-xl border border-slate-200 text-slate-800"
              value={partyForm.name}
              onChange={(e) => setPartyForm({ ...partyForm, name: e.target.value })}
              placeholder="e.g. Ramesh Chandra or Cyber Solutions Pvt Ltd"
            />
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block font-bold text-slate-700 mb-1">Procedural Role</label>
              <select
                className="w-full px-3 py-2 rounded-xl border border-slate-200 text-slate-800"
                value={partyForm.role}
                onChange={(e) => setPartyForm({ ...partyForm, role: e.target.value })}
              >
                {['Petitioner', 'Respondent', 'Complainant', 'Accused', 'Witness', 'Advocate', 'Other'].map((r) => (
                  <option key={r} value={r}>{r}</option>
                ))}
              </select>
            </div>
            <div>
              <label className="block font-bold text-slate-700 mb-1">Entity Type</label>
              <select
                className="w-full px-3 py-2 rounded-xl border border-slate-200 text-slate-800"
                value={partyForm.entityType}
                onChange={(e) => setPartyForm({ ...partyForm, entityType: e.target.value })}
              >
                {['Individual', 'Private Corporation', 'Government Authority', 'Police / Law Enforcement', 'Financial Institution', 'Other'].map((et) => (
                  <option key={et} value={et}>{et}</option>
                ))}
              </select>
            </div>
          </div>

          <div>
            <label className="block font-bold text-slate-700 mb-1">Description / Notes</label>
            <textarea
              rows="3"
              className="w-full px-3 py-2 rounded-xl border border-slate-200 text-slate-800"
              value={partyForm.description}
              onChange={(e) => setPartyForm({ ...partyForm, description: e.target.value })}
              placeholder="Context or representative counsel details..."
            />
          </div>

          <div className="flex justify-end gap-2 pt-2">
            <Button variant="outline" size="sm" onClick={() => setPartyModalOpen(false)}>Cancel</Button>
            <Button variant="primary" size="sm" type="submit">Save Party</Button>
          </div>
        </form>
      </Modal>

      {/* Add Issue Modal */}
      <Modal
        isOpen={issueModalOpen}
        onClose={() => setIssueModalOpen(false)}
        title="Frame Legal Issue"
      >
        <form
          onSubmit={async (e) => {
            e.preventDefault();
            if (!issueForm.title.trim()) return;
            try {
              const res = await caseService.createCaseIssue(caseId, issueForm);
              if (res?.data?.issue) {
                setIssues((prev) => [...prev, res.data.issue]);
                setIssueModalOpen(false);
              }
            } catch (err) {
              alert('Error creating issue: ' + err.message);
            }
          }}
          className="space-y-4 text-xs"
        >
          <div>
            <label className="block font-bold text-slate-700 mb-1">Issue Question / Title *</label>
            <input
              type="text"
              required
              className="w-full px-3 py-2 rounded-xl border border-slate-200 text-slate-800"
              value={issueForm.title}
              onChange={(e) => setIssueForm({ ...issueForm, title: e.target.value })}
              placeholder="Whether the delay in filing complaint violates..."
            />
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block font-bold text-slate-700 mb-1">Category</label>
              <select
                className="w-full px-3 py-2 rounded-xl border border-slate-200 text-slate-800"
                value={issueForm.issueCategory}
                onChange={(e) => setIssueForm({ ...issueForm, issueCategory: e.target.value })}
              >
                {['Substantive Law', 'Evidentiary Admissibility', 'Procedural Compliance', 'Jurisdiction & Forum', 'Limitation & Delay', 'Other'].map((c) => (
                  <option key={c} value={c}>{c}</option>
                ))}
              </select>
            </div>
            <div>
              <label className="block font-bold text-slate-700 mb-1">Priority</label>
              <select
                className="w-full px-3 py-2 rounded-xl border border-slate-200 text-slate-800"
                value={issueForm.priority}
                onChange={(e) => setIssueForm({ ...issueForm, priority: e.target.value })}
              >
                {['High', 'Medium', 'Low'].map((p) => (
                  <option key={p} value={p}>{p}</option>
                ))}
              </select>
            </div>
          </div>

          <div>
            <label className="block font-bold text-slate-700 mb-1">Legal Formulation / Contention</label>
            <textarea
              rows="3"
              className="w-full px-3 py-2 rounded-xl border border-slate-200 text-slate-800"
              value={issueForm.description}
              onChange={(e) => setIssueForm({ ...issueForm, description: e.target.value })}
              placeholder="Arguments and statutory basis..."
            />
          </div>

          <div className="flex justify-end gap-2 pt-2">
            <Button variant="outline" size="sm" onClick={() => setIssueModalOpen(false)}>Cancel</Button>
            <Button variant="primary" size="sm" type="submit">Save Issue</Button>
          </div>
        </form>
      </Modal>

      {/* Add Milestone Modal */}
      <Modal
        isOpen={timelineModalOpen}
        onClose={() => setTimelineModalOpen(false)}
        title="Record Hearing / Procedural Milestone"
      >
        <form
          onSubmit={async (e) => {
            e.preventDefault();
            if (!timelineForm.title.trim() || !timelineForm.eventDate) return;
            try {
              const res = await caseService.addTimelineEvent(caseId, timelineForm);
              if (res?.data?.event) {
                setTimelineEvents((prev) => [res.data.event, ...prev]);
                setTimelineModalOpen(false);
              }
            } catch (err) {
              alert('Error creating milestone: ' + err.message);
            }
          }}
          className="space-y-4 text-xs"
        >
          <div>
            <label className="block font-bold text-slate-700 mb-1">Milestone Title *</label>
            <input
              type="text"
              required
              className="w-full px-3 py-2 rounded-xl border border-slate-200 text-slate-800"
              value={timelineForm.title}
              onChange={(e) => setTimelineForm({ ...timelineForm, title: e.target.value })}
              placeholder="e.g. Notice Issued or Arguments Heard"
            />
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block font-bold text-slate-700 mb-1">Date *</label>
              <input
                type="date"
                required
                className="w-full px-3 py-2 rounded-xl border border-slate-200 text-slate-800"
                value={timelineForm.eventDate}
                onChange={(e) => setTimelineForm({ ...timelineForm, eventDate: e.target.value })}
              />
            </div>
            <div>
              <label className="block font-bold text-slate-700 mb-1">Event Type</label>
              <select
                className="w-full px-3 py-2 rounded-xl border border-slate-200 text-slate-800"
                value={timelineForm.eventType}
                onChange={(e) => setTimelineForm({ ...timelineForm, eventType: e.target.value })}
              >
                {['Hearing', 'Pleading Filed', 'Order Passed', 'Notice Issued', 'Arbitral Award', 'Limitation Deadline', 'Incident', 'Other'].map((et) => (
                  <option key={et} value={et}>{et}</option>
                ))}
              </select>
            </div>
          </div>

          <div>
            <label className="block font-bold text-slate-700 mb-1">Description / Summary</label>
            <textarea
              rows="3"
              className="w-full px-3 py-2 rounded-xl border border-slate-200 text-slate-800"
              value={timelineForm.description}
              onChange={(e) => setTimelineForm({ ...timelineForm, description: e.target.value })}
              placeholder="Order synopsis or hearing outcome..."
            />
          </div>

          <div className="flex justify-end gap-2 pt-2">
            <Button variant="outline" size="sm" onClick={() => setTimelineModalOpen(false)}>Cancel</Button>
            <Button variant="primary" size="sm" type="submit">Save Milestone</Button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
