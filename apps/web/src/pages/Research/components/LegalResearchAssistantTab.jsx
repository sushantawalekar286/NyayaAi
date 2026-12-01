import React, { useState, useEffect } from 'react';
import {
  Sparkles,
  Scale,
  FolderGit2,
  FileQuestion,
  BookOpen,
  Gavel,
  BookmarkPlus,
  Info,
  AlertTriangle,
  CheckCircle2,
  ExternalLink,
  ChevronRight,
  ShieldAlert,
} from 'lucide-react';
import Button from '../../../components/common/Button';
import Badge from '../../../components/common/Badge';
import LoadingSpinner from '../../../components/common/LoadingSpinner';
import { synthesizeResearchAssistant } from '../../../services/judgment.service';
import caseService from '../../../services/case.service';

export default function LegalResearchAssistantTab({
  onOpenJudgmentDetail,
  onOpenSaveToCase,
}) {
  const [query, setQuery] = useState('');
  const [userCases, setUserCases] = useState([]);
  const [selectedCaseId, setSelectedCaseId] = useState('');
  const [caseIssues, setCaseIssues] = useState([]);
  const [selectedIssueId, setSelectedIssueId] = useState('');
  const [loading, setLoading] = useState(false);
  const [result, setResult] = useState(null);
  const [error, setError] = useState(null);

  useEffect(() => {
    fetchCases();
  }, []);

  useEffect(() => {
    if (selectedCaseId) {
      fetchIssuesForCase(selectedCaseId);
    } else {
      setCaseIssues([]);
      setSelectedIssueId('');
    }
  }, [selectedCaseId]);

  const fetchCases = async () => {
    try {
      const res = await caseService.getCases({ limit: 50 });
      const list = res?.data?.cases || res?.cases || [];
      setUserCases(list);
    } catch (err) {
      console.warn('Could not load user cases for research assistant context:', err);
    }
  };

  const fetchIssuesForCase = async (cId) => {
    try {
      const res = await caseService.getCaseIssues(cId);
      const list = res?.data?.issues || res?.issues || [];
      setCaseIssues(list);
    } catch (err) {
      console.warn('Could not load issues for case:', err);
      setCaseIssues([]);
    }
  };

  const updateQuery = (value) => {
    setQuery(value);
    setResult(null);
    setError(null);
  };

  const handleSynthesize = async (e) => {
    if (e) e.preventDefault();
    if (!query.trim()) return;

    setLoading(true);
    setResult(null);
    setError(null);
    try {
      const payload = {
        query: query.trim(),
      };
      if (selectedCaseId) payload.caseId = selectedCaseId;
      if (selectedIssueId) payload.relatedIssueId = selectedIssueId;

      const data = await synthesizeResearchAssistant(payload);
      setResult(data);
    } catch (err) {
      setResult(null);
      setError(
        err?.response?.data?.error?.message ||
          err?.response?.data?.message ||
          'Failed to synthesize research authorities. Please verify AI microservice connection.'
      );
    } finally {
      setLoading(false);
    }
  };

  const quickPrompts = [
    {
      title: 'Section 41A CrPC / 35 BNSS Bail Guidelines',
      text: 'What are the mandatory guidelines for arrest and bail under Section 41A CrPC and Section 35 BNSS for offenses punishable up to 7 years imprisonment?',
    },
    {
      title: 'Right to Privacy & Three-Fold Proportionality',
      text: 'Does Article 21 encompass a fundamental right to privacy, and what three-fold test must state surveillance satisfy under Indian constitutional law?',
    },
    {
      title: 'Custodial Violence & Arrest Memo Protocol',
      text: 'What mandatory procedural safeguards must police adhere to during arrest and detention to prevent custodial torture under Article 21?',
    },
    {
      title: 'Overruling of M.P. Sharma on Privacy',
      text: 'How was M.P. Sharma v. Satish Chandra overruled regarding Article 20(3) search-seizure and the right to privacy?',
    },
  ];

  return (
    <div className="space-y-6">
      {/* Research Query & Context Panel */}
      <div className="p-6 rounded-2xl bg-white border border-slate-200/90 shadow-2xs space-y-4">
        <div>
          <h3 className="text-base font-bold text-[#14243A] flex items-center gap-2">
            <Sparkles className="w-5 h-5 text-[#C49A52]" />
            <span>AI Legal Research Assistant & Precedent Synthesizer</span>
          </h3>
          <p className="text-xs text-slate-600 mt-1">
            Pose a complex legal inquiry or controversy. The engine retrieves governing Indian statutory provisions, landmark Supreme Court ratio decidendi, and exact paragraph references.
          </p>
        </div>

        <form onSubmit={handleSynthesize} className="space-y-4">
          <div>
            <textarea
              value={query}
              onChange={(e) => updateQuery(e.target.value)}
              disabled={loading}
              placeholder="State the legal proposition, dispute, or question of law to be researched (e.g. Failure to issue Section 41A CrPC notice and its consequence on default bail)..."
              rows={3}
              className="w-full text-xs rounded-xl border border-slate-300 p-3.5 text-slate-800 focus:outline-none focus:border-[#315E91] resize-none"
            />
          </div>

          {/* Quick Prompts */}
          <div className="flex flex-wrap items-center gap-2">
            <span className="text-[11px] font-bold uppercase tracking-wider text-slate-400">
              Suggested Legal Queries:
            </span>
            {quickPrompts.map((item, idx) => (
              <button
                key={idx}
                type="button"
                onClick={() => updateQuery(item.text)}
                disabled={loading}
                className="text-[11px] px-2.5 py-1 rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-700 transition-colors cursor-pointer"
              >
                {item.title}
              </button>
            ))}
          </div>

          {/* Optional Case Dossier Linkage */}
          <div className="pt-2 border-t border-slate-100 grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-[11px] font-bold uppercase tracking-wider text-slate-500 mb-1 flex items-center gap-1.5">
                <FolderGit2 className="w-3.5 h-3.5 text-[#315E91]" />
                <span>Ground in Case Workspace (Optional):</span>
              </label>
              <select
                value={selectedCaseId}
                onChange={(e) => {
                  setSelectedCaseId(e.target.value);
                  setResult(null);
                  setError(null);
                }}
                disabled={loading}
                className="w-full text-xs rounded-lg border border-slate-300 bg-white p-2 text-slate-800 focus:outline-none focus:border-[#315E91]"
              >
                <option value="">-- No specific case (General Research) --</option>
                {userCases.map((c) => (
                  <option key={c._id || c.id} value={c._id || c.id}>
                    {c.caseRefNumber ? `[${c.caseRefNumber}] ` : ''}
                    {c.title}
                  </option>
                ))}
              </select>
            </div>

            {selectedCaseId && (
              <div>
                <label className="block text-[11px] font-bold uppercase tracking-wider text-slate-500 mb-1 flex items-center gap-1.5">
                  <FileQuestion className="w-3.5 h-3.5 text-[#315E91]" />
                  <span>Relate to Case Issue (Optional):</span>
                </label>
                <select
                  value={selectedIssueId}
                  onChange={(e) => {
                    setSelectedIssueId(e.target.value);
                    setResult(null);
                    setError(null);
                  }}
                  disabled={loading}
                  className="w-full text-xs rounded-lg border border-slate-300 bg-white p-2 text-slate-800 focus:outline-none focus:border-[#315E91]"
                >
                  <option value="">-- General Case Authority --</option>
                  {caseIssues.map((iss) => (
                    <option key={iss._id || iss.id} value={iss._id || iss.id}>
                      {iss.issueNumber ? `[Issue #${iss.issueNumber}] ` : ''}
                      {iss.title}
                    </option>
                  ))}
                </select>
              </div>
            )}
          </div>

          <div className="flex items-center justify-between pt-1">
            <span className="text-[11px] text-slate-500">
              Retrieval combines Qdrant hybrid vector embeddings and keyword BM25 fallback.
            </span>

            <Button
              type="submit"
              variant="primary"
              size="md"
              disabled={loading || !query.trim()}
              className="flex items-center gap-2"
            >
              {loading ? (
                <>
                  <LoadingSpinner size="xs" />
                  <span>Synthesizing Legal Authorities...</span>
                </>
              ) : (
                <>
                  <Sparkles className="w-4 h-4 text-[#C49A52]" />
                  <span>Synthesize Legal Research</span>
                </>
              )}
            </Button>
          </div>
        </form>
      </div>

      {error && (
        <div className="p-4 rounded-xl bg-rose-50 border border-rose-200 text-rose-700 text-xs flex items-start gap-2.5">
          <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5 text-rose-600" />
          <span>{error}</span>
        </div>
      )}

      {/* Synthesis Results Display */}
      {result && (
        <div className="space-y-6 animate-in fade-in">
          {/* Executive Legal Synthesis Card */}
          <div className="p-6 rounded-2xl bg-white border border-slate-200 shadow-2xs space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2 pb-3 border-b border-slate-100">
              <div className="flex items-center gap-2">
                <Gavel className="w-5 h-5 text-[#315E91]" />
                <h4 className="font-bold text-[#14243A] text-sm">
                  Judicial Synthesis & Legal Position
                </h4>
              </div>

              <div className="flex items-center gap-2">
                <Badge variant={result.isLiveGenerated ? 'primary' : 'secondary'} size="sm">
                  {result.isLiveGenerated ? 'NVIDIA Nemotron Synthesis' : 'Deterministic RAG Fallback'}
                </Badge>
                <span className="text-[11px] font-mono text-slate-500 bg-slate-100 px-2 py-0.5 rounded">
                  {result.totalAuthoritiesFound || result.precedents?.length || 0} Authorities Located
                </span>
              </div>
            </div>

            {/* Synthesized Answer */}
            <div className="p-4 rounded-xl bg-slate-50/70 border border-slate-200 text-xs text-slate-800 leading-relaxed space-y-2 whitespace-pre-line">
              {result.synthesis || result.legalAnalysis || result.summary}
            </div>
          </div>

          {/* Statutory Framework & Colonial Cross-Mapping */}
          {result.statutoryFramework && result.statutoryFramework.length > 0 && (
            <div className="p-6 rounded-2xl bg-white border border-slate-200 shadow-2xs space-y-3">
              <h4 className="text-xs font-bold uppercase tracking-wider text-slate-500 flex items-center gap-2">
                <BookOpen className="w-4 h-4 text-[#315E91]" />
                <span>Statutory Framework & Predecessor Code Continuity</span>
              </h4>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                {result.statutoryFramework.map((st, idx) => (
                  <div
                    key={idx}
                    className="p-3.5 rounded-xl bg-slate-50 border border-slate-200 text-xs space-y-1.5"
                  >
                    <div className="flex items-center justify-between">
                      <span className="font-bold text-[#14243A]">
                        {st.act} Section {st.section}
                      </span>
                      {st.historicalEquivalent && (
                        <span className="text-[11px] font-mono bg-amber-50 text-[#C49A52] border border-amber-200 px-1.5 py-0.5 rounded">
                          &equiv; {st.historicalEquivalent}
                        </span>
                      )}
                    </div>
                    {st.title && <p className="text-slate-700 font-medium">{st.title}</p>}
                    {st.relevance && <p className="text-slate-600 text-[11px]">{st.relevance}</p>}
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* Governing Precedents List */}
          {result.precedents && result.precedents.length > 0 && (
            <div className="space-y-4">
              <div className="flex items-center justify-between">
                <h4 className="text-sm font-bold text-[#14243A] flex items-center gap-2">
                  <Scale className="w-4 h-4 text-[#315E91]" />
                  <span>Governing Judicial Precedents & Ratio Decidendi</span>
                </h4>
                <span className="text-xs text-slate-500">
                  Click 'View Headnote' for full judgment details or 'Attach to Case' to bookmark
                </span>
              </div>

              <div className="space-y-4">
                {result.precedents.map((p, idx) => (
                  <div
                    key={idx}
                    className="p-5 rounded-2xl bg-white border border-slate-200 shadow-2xs space-y-3"
                  >
                    <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-2">
                      <div>
                        <div className="flex items-center gap-2 mb-1">
                          <span className="text-xs font-bold text-[#315E91] uppercase">
                            {p.court || 'Supreme Court of India'}
                          </span>
                          <span>&bull;</span>
                          <span className="text-xs font-mono text-slate-500">
                            {p.neutralCitation || p.officialCitation || p.citation}
                          </span>
                          {p.benchStrength && (
                            <>
                              <span>&bull;</span>
                              <span className="text-[11px] text-slate-500 font-mono">
                                Bench: {p.benchStrength} Judges
                              </span>
                            </>
                          )}
                        </div>
                        <h4 className="text-base font-bold text-[#14243A]">{p.caseName}</h4>
                      </div>

                      <div className="flex items-center gap-2 self-start">
                        <Badge
                          variant={p.classification === 'overruled' ? 'danger' : 'success'}
                          size="sm"
                        >
                          {(p.classification || 'binding').toUpperCase()}
                        </Badge>

                        {onOpenSaveToCase && (
                          <Button
                            variant="secondary"
                            size="xs"
                            onClick={() =>
                              onOpenSaveToCase({
                                ...p,
                                _id: p.judgmentId || p._id || p.id,
                              })
                            }
                            className="flex items-center gap-1"
                          >
                            <BookmarkPlus className="w-3.5 h-3.5" />
                            <span>Attach to Case</span>
                          </Button>
                        )}

                        {onOpenJudgmentDetail && (
                          <Button
                            variant="ghost"
                            size="xs"
                            onClick={() =>
                              onOpenJudgmentDetail({
                                ...p,
                                _id: p.judgmentId || p._id || p.id,
                              })
                            }
                            className="flex items-center gap-1"
                          >
                            <span>View Headnote</span>
                            <ChevronRight className="w-3.5 h-3.5" />
                          </Button>
                        )}
                      </div>
                    </div>

                    {/* Ratio Decidendi */}
                    {p.ratioDecidendi && (
                      <div className="p-3.5 rounded-xl bg-emerald-50/50 border border-emerald-200/80 text-xs text-slate-800 leading-relaxed">
                        <strong className="text-emerald-900 block mb-1">Ratio Decidendi:</strong>
                        <p>{p.ratioDecidendi}</p>
                      </div>
                    )}

                    {/* Relevance Explanation */}
                    {p.relevanceExplanation && (
                      <div className="p-3 rounded-lg bg-blue-50/40 border border-blue-200/60 text-xs text-slate-700 leading-relaxed">
                        <strong className="text-[#315E91]">Why this authority applies: </strong>
                        <span>{p.relevanceExplanation}</span>
                      </div>
                    )}

                    {/* Authoritative Paragraphs */}
                    {p.supportingParagraphs && p.supportingParagraphs.length > 0 && (
                      <div className="space-y-2 pt-1">
                        <span className="text-[11px] font-bold uppercase tracking-wider text-slate-500">
                          Authoritative Passages:
                        </span>
                        {p.supportingParagraphs.map((para, pIdx) => (
                          <div
                            key={pIdx}
                            className="p-3 rounded-lg bg-amber-50/40 border border-amber-200/60 text-xs font-serif italic text-slate-800"
                          >
                            <span className="font-sans font-bold text-[#C49A52] mr-2">
                              [Para {para.paraNumber}]
                            </span>
                            "{para.text}"
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  );
}