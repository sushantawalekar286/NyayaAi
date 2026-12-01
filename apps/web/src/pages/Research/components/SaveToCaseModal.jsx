import React, { useState, useEffect } from 'react';
import {
  BookmarkPlus,
  Scale,
  FolderGit2,
  FileQuestion,
  CheckCircle2,
  AlertCircle,
  HelpCircle,
  Hash,
  X,
} from 'lucide-react';
import Modal from '../../../components/common/Modal';
import Button from '../../../components/common/Button';
import Badge from '../../../components/common/Badge';
import LoadingSpinner from '../../../components/common/LoadingSpinner';
import caseService from '../../../services/case.service';

const PRECEDENT_TREATMENTS = [
  { value: 'relied_upon', label: 'Relied Upon (Favorable authority supporting our case)', badge: 'success' },
  { value: 'binding', label: 'Binding (Article 141 Constitution precedent by SC larger bench)', badge: 'primary' },
  { value: 'persuasive', label: 'Persuasive (High Court / Coordinate bench guidance)', badge: 'info' },
  { value: 'distinguishable', label: 'Distinguishable (Opposing authority distinguished on facts)', badge: 'warning' },
  { value: 'overruled', label: 'Overruled / Inapplicable (Invalidated by subsequent larger bench)', badge: 'danger' },
  { value: 'pending_verification', label: 'Pending Verification (Awaiting advocate legal review)', badge: 'secondary' },
];

export default function SaveToCaseModal({
  isOpen,
  onClose,
  judgment,
  onAttached,
  initialCaseId = '',
  initialIssueId = '',
}) {
  const [cases, setCases] = useState([]);
  const [loadingCases, setLoadingCases] = useState(false);
  const [selectedCaseId, setSelectedCaseId] = useState(initialCaseId);
  const [issues, setIssues] = useState([]);
  const [loadingIssues, setLoadingIssues] = useState(false);
  const [selectedIssueId, setSelectedIssueId] = useState(initialIssueId);
  const [treatment, setTreatment] = useState('relied_upon');
  const [relevanceRationale, setRelevanceRationale] = useState('');
  const [keyParagraphNumbersInput, setKeyParagraphNumbersInput] = useState('');
  const [advocateNotes, setAdvocateNotes] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState(null);
  const [success, setSuccess] = useState(false);

  // Load cases when modal opens
  useEffect(() => {
    if (isOpen) {
      setError(null);
      setSuccess(false);
      fetchUserCases();
      if (initialCaseId) setSelectedCaseId(initialCaseId);
      if (initialIssueId) setSelectedIssueId(initialIssueId);
    }
  }, [isOpen, initialCaseId, initialIssueId]);

  // Load issues when selected case changes
  useEffect(() => {
    if (selectedCaseId) {
      fetchCaseIssues(selectedCaseId);
    } else {
      setIssues([]);
      setSelectedIssueId('');
    }
  }, [selectedCaseId]);

  const fetchUserCases = async () => {
    setLoadingCases(true);
    try {
      const res = await caseService.getCases({ limit: 100 });
      const caseList = res?.data?.cases || res?.cases || [];
      setCases(caseList);
      if (!selectedCaseId && caseList.length > 0) {
        setSelectedCaseId(caseList[0]._id || caseList[0].id);
      }
    } catch (err) {
      console.error('Failed to load user cases:', err);
      setError('Unable to load your case workspaces. Please verify network or session.');
    } finally {
      setLoadingCases(false);
    }
  };

  const fetchCaseIssues = async (cId) => {
    setLoadingIssues(true);
    try {
      const res = await caseService.getCaseIssues(cId);
      const issueList = res?.data?.issues || res?.issues || [];
      setIssues(issueList);
    } catch (err) {
      console.error('Failed to load case issues:', err);
      setIssues([]);
    } finally {
      setLoadingIssues(false);
    }
  };

  const handleAddParaNumber = (num) => {
    const existing = keyParagraphNumbersInput
      .split(',')
      .map((s) => s.trim())
      .filter(Boolean);
    if (!existing.includes(String(num))) {
      const updated = [...existing, String(num)].join(', ');
      setKeyParagraphNumbersInput(updated);
    }
  };

  const handleSubmit = async (e) => {
    if (e) e.preventDefault();
    if (!selectedCaseId) {
      setError('Please select a target case dossier.');
      return;
    }
    if (!relevanceRationale.trim()) {
      setError('Please provide a legal relevance rationale explaining why this authority is attached.');
      return;
    }

    const jId = judgment?._id || judgment?.id || judgment?.judgmentId;
    if (!jId) {
      setError('Invalid judgment record identifier.');
      return;
    }

    // Parse paragraph numbers
    const parsedParas = keyParagraphNumbersInput
      .split(',')
      .map((s) => parseInt(s.trim(), 10))
      .filter((n) => !isNaN(n) && n > 0);

    setSubmitting(true);
    setError(null);
    try {
      const payload = {
        judgmentId: jId,
        treatment,
        relevanceRationale: relevanceRationale.trim(),
        keyParagraphNumbers: parsedParas,
      };
      if (selectedIssueId) {
        payload.relatedIssueId = selectedIssueId;
      }
      if (advocateNotes.trim()) {
        payload.advocateNotes = advocateNotes.trim();
      }

      const res = await caseService.attachCasePrecedent(selectedCaseId, payload);
      setSuccess(true);
      if (onAttached) {
        onAttached(res?.precedent || res);
      }
      setTimeout(() => {
        onClose();
        setSuccess(false);
        setRelevanceRationale('');
        setKeyParagraphNumbersInput('');
        setAdvocateNotes('');
      }, 1200);
    } catch (err) {
      console.error('Attach precedent error:', err);
      const apiMsg = err?.response?.data?.message || err?.message || 'Failed to attach precedent to case.';
      setError(apiMsg);
    } finally {
      setSubmitting(false);
    }
  };

  if (!isOpen) return null;

  const caseName = judgment?.caseName || judgment?.title || 'Selected Precedent';
  const citation = judgment?.neutralCitation || judgment?.officialCitation || judgment?.citation || '';
  const court = judgment?.court || '';

  return (
    <Modal
      isOpen={isOpen}
      onClose={onClose}
      maxWidth="max-w-2xl"
      title="Attach Legal Authority to Case Dossier"
      subtitle="Preserve binding ratio decidendi and strategic precedent analysis within your verified legal case file"
    >
      <form onSubmit={handleSubmit} className="space-y-4 text-xs">
        {/* Precedent Preview Card */}
        <div className="p-3.5 rounded-xl bg-slate-50 border border-slate-200 space-y-1">
          <div className="flex items-center gap-2">
            <Scale className="w-4 h-4 text-[#315E91] shrink-0" />
            <span className="font-bold text-[#14243A] text-sm">{caseName}</span>
          </div>
          <div className="flex flex-wrap items-center gap-2 text-[11px] text-slate-500 font-mono">
            <span>{citation}</span>
            {court && <span>&bull; {court}</span>}
          </div>
        </div>

        {error && (
          <div className="p-3 rounded-lg bg-rose-50 border border-rose-200 text-rose-700 flex items-start gap-2">
            <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
            <span>{error}</span>
          </div>
        )}

        {success && (
          <div className="p-3 rounded-lg bg-emerald-50 border border-emerald-200 text-emerald-800 flex items-center gap-2">
            <CheckCircle2 className="w-4 h-4 shrink-0 text-emerald-600" />
            <span className="font-semibold">Precedent successfully attached to your case workspace!</span>
          </div>
        )}

        {/* Case Dossier Selector */}
        <div>
          <label className="block font-bold uppercase tracking-wider text-slate-600 mb-1 flex items-center gap-1.5">
            <FolderGit2 className="w-3.5 h-3.5 text-[#315E91]" />
            <span>Target Case Workspace *</span>
          </label>
          {loadingCases ? (
            <div className="p-2 border border-slate-200 rounded-lg text-slate-400">Loading your cases...</div>
          ) : cases.length === 0 ? (
            <div className="p-3 rounded-lg bg-amber-50 border border-amber-200 text-amber-800">
              No active case workspaces found. Create a case first to attach precedents.
            </div>
          ) : (
            <select
              value={selectedCaseId}
              onChange={(e) => setSelectedCaseId(e.target.value)}
              className="w-full text-xs rounded-lg border border-slate-300 bg-white p-2.5 text-slate-800 focus:outline-none focus:border-[#315E91]"
              required
            >
              {cases.map((c) => (
                <option key={c._id || c.id} value={c._id || c.id}>
                  {c.caseRefNumber ? `[${c.caseRefNumber}] ` : ''}
                  {c.title} ({c.court || 'Court Unspecified'})
                </option>
              ))}
            </select>
          )}
        </div>

        {/* Issue Linker (Optional) */}
        <div>
          <label className="block font-bold uppercase tracking-wider text-slate-600 mb-1 flex items-center justify-between">
            <span className="flex items-center gap-1.5">
              <FileQuestion className="w-3.5 h-3.5 text-[#315E91]" />
              <span>Related Legal Issue (Optional)</span>
            </span>
            <span className="text-[10px] text-slate-400 font-normal">Connects authority to specific cause of action</span>
          </label>
          {loadingIssues ? (
            <div className="p-2 border border-slate-200 rounded-lg text-slate-400">Loading case issues...</div>
          ) : (
            <select
              value={selectedIssueId}
              onChange={(e) => setSelectedIssueId(e.target.value)}
              className="w-full text-xs rounded-lg border border-slate-300 bg-white p-2.5 text-slate-800 focus:outline-none focus:border-[#315E91]"
            >
              <option value="">-- General Case Authority (No specific issue) --</option>
              {issues.map((iss) => (
                <option key={iss._id || iss.id} value={iss._id || iss.id}>
                  {iss.issueNumber ? `[Issue #${iss.issueNumber}] ` : ''}
                  {iss.title} ({iss.issueCategory || 'Substantive'})
                </option>
              ))}
            </select>
          )}
        </div>

        {/* Treatment Selector */}
        <div>
          <label className="block font-bold uppercase tracking-wider text-slate-600 mb-1">
            Precedent Judicial Treatment *
          </label>
          <select
            value={treatment}
            onChange={(e) => setTreatment(e.target.value)}
            className="w-full text-xs rounded-lg border border-slate-300 bg-white p-2.5 text-slate-800 focus:outline-none focus:border-[#315E91]"
          >
            {PRECEDENT_TREATMENTS.map((t) => (
              <option key={t.value} value={t.value}>
                {t.label}
              </option>
            ))}
          </select>
        </div>

        {/* Rationale Textarea */}
        <div>
          <label className="block font-bold uppercase tracking-wider text-slate-600 mb-1">
            Advocate Relevance Rationale *
          </label>
          <textarea
            value={relevanceRationale}
            onChange={(e) => setRelevanceRationale(e.target.value)}
            placeholder="Explain how the ratio decidendi in this authority applies to your client's factual proposition or establishes a required threshold under Indian jurisprudence..."
            rows={3}
            className="w-full text-xs rounded-lg border border-slate-300 p-2.5 text-slate-800 focus:outline-none focus:border-[#315E91] resize-none"
            required
          />
        </div>

        {/* Key Paragraph Numbers */}
        <div>
          <label className="block font-bold uppercase tracking-wider text-slate-600 mb-1 flex items-center justify-between">
            <span className="flex items-center gap-1.5">
              <Hash className="w-3.5 h-3.5 text-[#315E91]" />
              <span>Key Authoritative Paragraphs (Optional)</span>
            </span>
            <span className="text-[10px] text-slate-400 font-mono">e.g. 26, 73, 89</span>
          </label>
          <input
            type="text"
            value={keyParagraphNumbersInput}
            onChange={(e) => setKeyParagraphNumbersInput(e.target.value)}
            placeholder="Enter paragraph numbers separated by commas (e.g. 26, 73, 89)"
            className="w-full text-xs rounded-lg border border-slate-300 p-2.5 text-slate-800 focus:outline-none focus:border-[#315E91]"
          />

          {/* Quick-add chips if judgment has authoritative paragraphs */}
          {judgment?.authoritativeParagraphs && judgment.authoritativeParagraphs.length > 0 && (
            <div className="mt-2 flex flex-wrap items-center gap-1.5">
              <span className="text-[10px] text-slate-500 font-medium">Quick Add Paras:</span>
              {judgment.authoritativeParagraphs.map((p, idx) => (
                <button
                  key={idx}
                  type="button"
                  onClick={() => handleAddParaNumber(p.paraNumber)}
                  className="px-2 py-0.5 rounded bg-slate-100 hover:bg-slate-200 text-slate-700 font-mono text-[10px] cursor-pointer"
                >
                  + Para {p.paraNumber}
                </button>
              ))}
            </div>
          )}
        </div>

        {/* Advocate Notes (Optional) */}
        <div>
          <label className="block font-bold uppercase tracking-wider text-slate-600 mb-1">
            Internal Strategy Notes (Optional)
          </label>
          <input
            type="text"
            value={advocateNotes}
            onChange={(e) => setAdvocateNotes(e.target.value)}
            placeholder="e.g. To be cited during preliminary arguments on interim relief; coordinate with lead counsel."
            className="w-full text-xs rounded-lg border border-slate-300 p-2.5 text-slate-800 focus:outline-none focus:border-[#315E91]"
          />
        </div>

        {/* Footer Actions */}
        <div className="pt-3 border-t border-slate-200 flex items-center justify-end gap-2">
          <Button
            type="button"
            variant="ghost"
            size="sm"
            onClick={onClose}
            disabled={submitting}
          >
            Cancel
          </Button>
          <Button
            type="submit"
            variant="primary"
            size="sm"
            disabled={submitting || cases.length === 0 || !relevanceRationale.trim()}
          >
            {submitting ? 'Attaching Precedent...' : 'Attach Authority to Case'}
          </Button>
        </div>
      </form>
    </Modal>
  );
}