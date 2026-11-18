import React, { useState, useEffect } from 'react';
import {
  Scale,
  BookmarkPlus,
  Filter,
  CheckCircle2,
  AlertCircle,
  Archive,
  Trash2,
  Edit3,
  FileQuestion,
  Hash,
  Clock,
  User,
  Gavel,
  BookOpen,
  ChevronRight,
  Shield,
  Search,
} from 'lucide-react';
import Button from '../../../components/common/Button';
import Badge from '../../../components/common/Badge';
import Modal from '../../../components/common/Modal';
import LoadingSpinner from '../../../components/common/LoadingSpinner';
import EmptyState from '../../../components/common/EmptyState';
import caseService from '../../../services/case.service';
import { searchJudgments, getJudgmentById } from '../../../services/judgment.service';
import JudgmentDetailModal from '../../Research/components/JudgmentDetailModal';
import SaveToCaseModal from '../../Research/components/SaveToCaseModal';

const TREATMENT_CONFIG = {
  relied_upon: { label: 'Relied Upon', badge: 'success', color: 'text-emerald-700 bg-emerald-50 border-emerald-200' },
  binding: { label: 'Binding (Art. 141)', badge: 'primary', color: 'text-blue-700 bg-blue-50 border-blue-200' },
  persuasive: { label: 'Persuasive', badge: 'info', color: 'text-sky-700 bg-sky-50 border-sky-200' },
  distinguishable: { label: 'Distinguishable', badge: 'warning', color: 'text-amber-700 bg-amber-50 border-amber-200' },
  overruled: { label: 'Overruled / Inapplicable', badge: 'danger', color: 'text-rose-700 bg-rose-50 border-rose-200' },
  pending_verification: { label: 'Pending Verification', badge: 'secondary', color: 'text-slate-700 bg-slate-50 border-slate-200' },
};

export default function CasePrecedentsTab({
  caseId,
  caseDoc,
  isOwner = false,
  permissions = [],
  onRefresh,
}) {
  const canEdit = isOwner || permissions.includes('edit_strategy');

  const [precedents, setPrecedents] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);

  // Filters
  const [treatmentFilter, setTreatmentFilter] = useState('All');
  const [statusFilter, setStatusFilter] = useState('Active');
  const [issueFilter, setIssueFilter] = useState('All');
  const [caseIssues, setCaseIssues] = useState([]);

  // Modals
  const [selectedDetailJudgment, setSelectedDetailJudgment] = useState(null);
  const [detailModalOpen, setDetailModalOpen] = useState(false);

  // Edit Modal State
  const [editingPrecedent, setEditingPrecedent] = useState(null);
  const [editTreatment, setEditTreatment] = useState('relied_upon');
  const [editRationale, setEditRationale] = useState('');
  const [editParas, setEditParas] = useState('');
  const [editNotes, setEditNotes] = useState('');
  const [editSubmitting, setEditSubmitting] = useState(false);
  const [editError, setEditError] = useState(null);

  // Quick Attach Modal State
  const [attachModalOpen, setAttachModalOpen] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const [searchResults, setSearchResults] = useState([]);
  const [searching, setSearching] = useState(false);
  const [selectedAttachJudgment, setSelectedAttachJudgment] = useState(null);
  const [saveModalOpen, setSaveModalOpen] = useState(false);

  useEffect(() => {
    if (caseId) {
      loadPrecedents();
      loadCaseIssues();
    }
  }, [caseId, treatmentFilter, statusFilter, issueFilter]);

  const loadPrecedents = async () => {
    setLoading(true);
    setError(null);
    try {
      const params = {};
      if (treatmentFilter !== 'All') params.treatment = treatmentFilter;
      if (statusFilter !== 'All') params.status = statusFilter;
      if (issueFilter !== 'All') params.relatedIssueId = issueFilter;

      const res = await caseService.getCasePrecedents(caseId, params);
      setPrecedents(res.precedents || []);
    } catch (err) {
      console.error('Failed to load case precedents:', err);
      setError('Unable to load case precedents. Please check network connectivity.');
    } finally {
      setLoading(false);
    }
  };

  const loadCaseIssues = async () => {
    try {
      const res = await caseService.getCaseIssues(caseId);
      setCaseIssues(res?.data?.issues || res?.issues || []);
    } catch (err) {
      console.warn('Could not load case issues for filter:', err);
    }
  };

  const handleOpenDetail = async (prec) => {
    const jId = prec.judgmentId?._id || prec.judgmentId;
    if (!jId) return;

    try {
      const fullDoc = await getJudgmentById(jId);
      setSelectedDetailJudgment(fullDoc);
      setDetailModalOpen(true);
    } catch (err) {
      console.warn('Could not fetch full judgment, using embedded data:', err);
      setSelectedDetailJudgment(prec.judgmentId);
      setDetailModalOpen(true);
    }
  };

  const handleOpenEdit = (prec) => {
    setEditingPrecedent(prec);
    setEditTreatment(prec.treatment || 'relied_upon');
    setEditRationale(prec.relevanceRationale || '');
    setEditParas(
      Array.isArray(prec.keyParagraphNumbers)
        ? prec.keyParagraphNumbers.join(', ')
        : ''
    );
    setEditNotes(prec.advocateNotes || '');
    setEditError(null);
  };

  const handleSaveEdit = async (e) => {
    if (e) e.preventDefault();
    if (!editRationale.trim()) {
      setEditError('Relevance rationale cannot be empty.');
      return;
    }

    const parsedParas = editParas
      .split(',')
      .map((s) => parseInt(s.trim(), 10))
      .filter((n) => !isNaN(n) && n > 0);

    setEditSubmitting(true);
    setEditError(null);
    try {
      await caseService.updateCasePrecedent(caseId, editingPrecedent._id, {
        treatment: editTreatment,
        relevanceRationale: editRationale.trim(),
        keyParagraphNumbers: parsedParas,
        advocateNotes: editNotes.trim(),
      });
      setEditingPrecedent(null);
      loadPrecedents();
      if (onRefresh) onRefresh();
    } catch (err) {
      console.error('Update precedent error:', err);
      setEditError(err?.response?.data?.message || 'Failed to update precedent.');
    } finally {
      setEditSubmitting(false);
    }
  };

  const handleDeletePrecedent = async (precedentId, action = 'archive') => {
    const confirmMsg =
      action === 'archive'
        ? 'Archive this legal authority? It will remain in the case archive.'
        : 'Discard this legal authority from active case strategy?';
    if (!window.confirm(confirmMsg)) return;

    try {
      await caseService.deleteCasePrecedent(caseId, precedentId, { action });
      loadPrecedents();
      if (onRefresh) onRefresh();
    } catch (err) {
      console.error('Delete precedent error:', err);
      alert(err?.response?.data?.message || 'Failed to change precedent status.');
    }
  };

  const handleSearchJudgmentsToAttach = async (e) => {
    if (e) e.preventDefault();
    if (!searchQuery.trim()) return;

    setSearching(true);
    try {
      const data = await searchJudgments({ q: searchQuery.trim(), limit: 10 });
      setSearchResults(data.judgments || []);
    } catch (err) {
      console.error('Search judgments error:', err);
    } finally {
      setSearching(false);
    }
  };

  return (
    <div className="space-y-6">
      {/* Top Header & Actions Bar */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 bg-white p-5 rounded-2xl border border-slate-200/90 shadow-2xs">
        <div>
          <div className="flex items-center gap-2">
            <Scale className="w-5 h-5 text-[#315E91]" />
            <h3 className="font-bold text-[#14243A] text-base">
              Case Precedents & Legal Authorities
            </h3>
            <span className="text-xs font-mono bg-slate-100 text-slate-700 px-2 py-0.5 rounded-full font-semibold">
              {precedents.length} {statusFilter}
            </span>
          </div>
          <p className="text-xs text-slate-500 mt-0.5">
            Binding ratio decidendi, authoritative citations, and legal arguments attached to this docket.
          </p>
        </div>

        <div className="flex items-center gap-2">
          {canEdit ? (
            <Button
              variant="primary"
              size="sm"
              onClick={() => setAttachModalOpen(true)}
              className="flex items-center gap-1.5"
            >
              <BookmarkPlus className="w-4 h-4" />
              <span>Attach Legal Authority</span>
            </Button>
          ) : (
            <span className="text-[11px] font-semibold text-slate-500 bg-slate-100 px-2.5 py-1.5 rounded-lg border border-slate-200 flex items-center gap-1">
              <Shield className="w-3.5 h-3.5 text-slate-400" />
              <span>View-Only Access</span>
            </span>
          )}
        </div>
      </div>

      {/* Filter Bar */}
      <div className="p-3.5 bg-white rounded-xl border border-slate-200/90 shadow-2xs flex flex-wrap items-center gap-3 text-xs">
        <div className="flex items-center gap-1.5 text-slate-500 font-bold uppercase tracking-wider text-[11px]">
          <Filter className="w-3.5 h-3.5" />
          <span>Filters:</span>
        </div>

        {/* Treatment Filter */}
        <select
          value={treatmentFilter}
          onChange={(e) => setTreatmentFilter(e.target.value)}
          className="rounded-lg border border-slate-300 bg-white p-1.5 text-xs text-slate-800 focus:outline-none focus:border-[#315E91]"
        >
          <option value="All">All Judicial Treatments</option>
          <option value="relied_upon">Relied Upon</option>
          <option value="binding">Binding (Art. 141)</option>
          <option value="persuasive">Persuasive</option>
          <option value="distinguishable">Distinguishable</option>
          <option value="overruled">Overruled</option>
          <option value="pending_verification">Pending Verification</option>
        </select>

        {/* Status Filter */}
        <select
          value={statusFilter}
          onChange={(e) => setStatusFilter(e.target.value)}
          className="rounded-lg border border-slate-300 bg-white p-1.5 text-xs text-slate-800 focus:outline-none focus:border-[#315E91]"
        >
          <option value="Active">Active Authorities</option>
          <option value="Archived">Archived</option>
          <option value="Discarded">Discarded</option>
          <option value="All">All Statuses</option>
        </select>

        {/* Issue Filter */}
        {caseIssues.length > 0 && (
          <select
            value={issueFilter}
            onChange={(e) => setIssueFilter(e.target.value)}
            className="rounded-lg border border-slate-300 bg-white p-1.5 text-xs text-slate-800 focus:outline-none focus:border-[#315E91]"
          >
            <option value="All">All Case Issues</option>
            {caseIssues.map((iss) => (
              <option key={iss._id || iss.id} value={iss._id || iss.id}>
                {iss.issueNumber ? `[Issue #${iss.issueNumber}] ` : ''}
                {iss.title}
              </option>
            ))}
          </select>
        )}

        {(treatmentFilter !== 'All' || statusFilter !== 'Active' || issueFilter !== 'All') && (
          <button
            type="button"
            onClick={() => {
              setTreatmentFilter('All');
              setStatusFilter('Active');
              setIssueFilter('All');
            }}
            className="text-xs text-rose-600 hover:underline font-semibold ml-auto cursor-pointer"
          >
            Reset Filters
          </button>
        )}
      </div>

      {error && (
        <div className="p-4 rounded-xl bg-rose-50 border border-rose-200 text-rose-700 text-xs flex items-center gap-2">
          <AlertCircle className="w-4 h-4 shrink-0" />
          <span>{error}</span>
        </div>
      )}

      {/* Precedents List */}
      {loading ? (
        <div className="py-12 flex justify-center">
          <LoadingSpinner size="lg" label="Retrieving attached case authorities..." />
        </div>
      ) : precedents.length === 0 ? (
        <EmptyState
          title="No precedents match this view"
          description="You can attach landmark Supreme Court authorities and binding ratio decidendi from the Legal Research workspace or use the 'Attach Legal Authority' button above."
          actionLabel={canEdit ? 'Attach Authority Now' : undefined}
          onAction={canEdit ? () => setAttachModalOpen(true) : undefined}
        />
      ) : (
        <div className="space-y-4">
          {precedents.map((p) => {
            const j = p.judgmentId || {};
            const config = TREATMENT_CONFIG[p.treatment] || TREATMENT_CONFIG.relied_upon;

            return (
              <div
                key={p._id}
                className="p-5 rounded-2xl bg-white border border-slate-200/90 shadow-2xs space-y-3 transition-shadow hover:shadow-xs"
              >
                {/* Header row */}
                <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-2">
                  <div>
                    <div className="flex flex-wrap items-center gap-2 mb-1">
                      <span className="text-xs font-bold text-[#315E91] uppercase">
                        {j.court || 'Supreme Court of India'}
                      </span>
                      <span>&bull;</span>
                      <span className="text-xs font-mono text-slate-500">
                        {j.neutralCitation || j.officialCitation || 'Citation on record'}
                      </span>
                      {j.decisionOutcome && (
                        <>
                          <span>&bull;</span>
                          <span className="text-xs font-medium text-slate-600">
                            Outcome: {j.decisionOutcome}
                          </span>
                        </>
                      )}
                    </div>
                    <h4 className="text-base font-bold text-[#14243A]">
                      {j.caseName || 'Unnamed Authority'}
                    </h4>
                  </div>

                  <div className="flex flex-wrap items-center gap-2 self-start">
                    <span
                      className={`text-[11px] font-bold px-2.5 py-1 rounded-full border ${config.color}`}
                    >
                      {config.label}
                    </span>

                    {p.status !== 'Active' && (
                      <Badge variant="secondary" size="sm">
                        {p.status.toUpperCase()}
                      </Badge>
                    )}
                  </div>
                </div>

                {/* Linked Issue Banner (if any) */}
                {p.relatedIssueId && (
                  <div className="flex items-center gap-2 px-3 py-1.5 rounded-lg bg-slate-50 border border-slate-200 text-xs text-slate-700">
                    <FileQuestion className="w-3.5 h-3.5 text-[#315E91] shrink-0" />
                    <span>
                      <strong>Governs Issue: </strong>
                      {p.relatedIssueId.issueNumber ? `[Issue #${p.relatedIssueId.issueNumber}] ` : ''}
                      {p.relatedIssueId.title || 'Attached Case Issue'}
                    </span>
                  </div>
                )}

                {/* Advocate Relevance Rationale */}
                <div className="p-3.5 rounded-xl bg-blue-50/50 border border-blue-200/70 text-xs text-slate-800 leading-relaxed">
                  <strong className="text-[#315E91] block mb-1">Advocate Legal Rationale:</strong>
                  <p>{p.relevanceRationale}</p>
                </div>

                {/* Ratio Decidendi */}
                {j.ratioDecidendi && (
                  <div className="text-xs text-slate-700 bg-slate-50 p-3 rounded-lg border border-slate-200 leading-relaxed">
                    <strong className="text-slate-900 block mb-0.5">Ratio Decidendi:</strong>
                    <p>{j.ratioDecidendi}</p>
                  </div>
                )}

                {/* Key Paragraph Numbers & Passages */}
                {p.keyParagraphNumbers && p.keyParagraphNumbers.length > 0 && (
                  <div className="space-y-1.5 pt-1">
                    <div className="flex items-center gap-2">
                      <Hash className="w-3.5 h-3.5 text-[#C49A52]" />
                      <span className="text-[11px] font-bold uppercase tracking-wider text-slate-500">
                        Cited Paragraph Numbers:
                      </span>
                      <div className="flex flex-wrap gap-1">
                        {p.keyParagraphNumbers.map((num) => (
                          <span
                            key={num}
                            className="text-[11px] font-mono px-2 py-0.5 rounded bg-amber-50 text-[#C49A52] border border-amber-200 font-semibold"
                          >
                            Para {num}
                          </span>
                        ))}
                      </div>
                    </div>
                  </div>
                )}

                {/* Internal Notes */}
                {p.advocateNotes && (
                  <div className="text-xs text-slate-600 bg-white p-2.5 rounded-lg border border-slate-200">
                    <strong className="text-slate-700">Internal Strategy Note: </strong>
                    <span>{p.advocateNotes}</span>
                  </div>
                )}

                {/* Footer with Metadata & Actions */}
                <div className="pt-3 border-t border-slate-100 flex flex-wrap items-center justify-between gap-2 text-xs">
                  <div className="flex items-center gap-3 text-slate-400 text-[11px]">
                    <span className="flex items-center gap-1">
                      <User className="w-3 h-3" />
                      <span>
                        Attached by{' '}
                        {p.attachedBy?.fullName || p.attachedBy?.email || 'Advocate'}
                      </span>
                    </span>
                    <span>&bull;</span>
                    <span className="flex items-center gap-1">
                      <Clock className="w-3 h-3" />
                      <span>{new Date(p.createdAt).toLocaleDateString('en-IN')}</span>
                    </span>
                  </div>

                  <div className="flex items-center gap-1.5">
                    <Button
                      variant="ghost"
                      size="xs"
                      onClick={() => handleOpenDetail(p)}
                      className="text-slate-600 hover:text-slate-900"
                    >
                      View Full Headnote
                    </Button>

                    {canEdit && (
                      <>
                        <Button
                          variant="secondary"
                          size="xs"
                          onClick={() => handleOpenEdit(p)}
                          className="flex items-center gap-1"
                        >
                          <Edit3 className="w-3 h-3" />
                          <span>Edit</span>
                        </Button>

                        {p.status === 'Active' ? (
                          <Button
                            variant="ghost"
                            size="xs"
                            onClick={() => handleDeletePrecedent(p._id, 'archive')}
                            className="text-slate-500 hover:text-rose-600 flex items-center gap-1"
                          >
                            <Archive className="w-3 h-3" />
                            <span>Archive</span>
                          </Button>
                        ) : (
                          <Button
                            variant="ghost"
                            size="xs"
                            onClick={() => handleDeletePrecedent(p._id, 'discard')}
                            className="text-rose-600 hover:text-rose-700 flex items-center gap-1"
                          >
                            <Trash2 className="w-3 h-3" />
                            <span>Discard</span>
                          </Button>
                        )}
                      </>
                    )}
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* Edit Precedent Modal */}
      {editingPrecedent && (
        <Modal
          isOpen={Boolean(editingPrecedent)}
          onClose={() => setEditingPrecedent(null)}
          title="Edit Case Precedent Treatment & Strategy"
          subtitle={`Updating authority: ${editingPrecedent.judgmentId?.caseName || 'Precedent'}`}
        >
          <form onSubmit={handleSaveEdit} className="space-y-4 text-xs">
            {editError && (
              <div className="p-3 rounded-lg bg-rose-50 border border-rose-200 text-rose-700 flex items-center gap-2">
                <AlertCircle className="w-4 h-4 shrink-0" />
                <span>{editError}</span>
              </div>
            )}

            <div>
              <label className="block font-bold uppercase tracking-wider text-slate-600 mb-1">
                Precedent Treatment *
              </label>
              <select
                value={editTreatment}
                onChange={(e) => setEditTreatment(e.target.value)}
                className="w-full text-xs rounded-lg border border-slate-300 bg-white p-2.5 text-slate-800 focus:outline-none focus:border-[#315E91]"
              >
                <option value="relied_upon">Relied Upon</option>
                <option value="binding">Binding (Article 141)</option>
                <option value="persuasive">Persuasive</option>
                <option value="distinguishable">Distinguishable</option>
                <option value="overruled">Overruled / Inapplicable</option>
                <option value="pending_verification">Pending Verification</option>
              </select>
            </div>

            <div>
              <label className="block font-bold uppercase tracking-wider text-slate-600 mb-1">
                Advocate Legal Rationale *
              </label>
              <textarea
                value={editRationale}
                onChange={(e) => setEditRationale(e.target.value)}
                rows={3}
                className="w-full text-xs rounded-lg border border-slate-300 p-2.5 text-slate-800 focus:outline-none focus:border-[#315E91] resize-none"
                required
              />
            </div>

            <div>
              <label className="block font-bold uppercase tracking-wider text-slate-600 mb-1">
                Key Paragraph Numbers (Comma-separated)
              </label>
              <input
                type="text"
                value={editParas}
                onChange={(e) => setEditParas(e.target.value)}
                placeholder="e.g. 26, 73, 89"
                className="w-full text-xs rounded-lg border border-slate-300 p-2.5 text-slate-800 focus:outline-none focus:border-[#315E91]"
              />
            </div>

            <div>
              <label className="block font-bold uppercase tracking-wider text-slate-600 mb-1">
                Internal Strategy Notes
              </label>
              <input
                type="text"
                value={editNotes}
                onChange={(e) => setEditNotes(e.target.value)}
                placeholder="Strategic instructions for trial or hearing"
                className="w-full text-xs rounded-lg border border-slate-300 p-2.5 text-slate-800 focus:outline-none focus:border-[#315E91]"
              />
            </div>

            <div className="pt-3 border-t border-slate-200 flex justify-end gap-2">
              <Button
                type="button"
                variant="ghost"
                size="sm"
                onClick={() => setEditingPrecedent(null)}
              >
                Cancel
              </Button>
              <Button
                type="submit"
                variant="primary"
                size="sm"
                disabled={editSubmitting || !editRationale.trim()}
              >
                {editSubmitting ? 'Saving...' : 'Update Precedent'}
              </Button>
            </div>
          </form>
        </Modal>
      )}

      {/* Quick Search to Attach Modal */}
      {attachModalOpen && (
        <Modal
          isOpen={attachModalOpen}
          onClose={() => setAttachModalOpen(false)}
          title="Search Benchmark Corpus to Attach"
          subtitle="Search landmark Supreme Court authorities to attach to this case workspace"
        >
          <div className="space-y-4 text-xs">
            <form onSubmit={handleSearchJudgmentsToAttach} className="flex gap-2">
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Search case name (Puttaswamy, Satender Antil, D.K. Basu)..."
                className="flex-1 text-xs rounded-lg border border-slate-300 p-2.5 text-slate-800 focus:outline-none focus:border-[#315E91]"
              />
              <Button
                type="submit"
                variant="primary"
                size="sm"
                disabled={searching || !searchQuery.trim()}
              >
                {searching ? 'Searching...' : 'Search'}
              </Button>
            </form>

            {searchResults.length > 0 && (
              <div className="space-y-2 max-h-72 overflow-y-auto">
                {searchResults.map((j) => (
                  <div
                    key={j._id || j.id}
                    className="p-3 rounded-lg border border-slate-200 hover:border-[#315E91] flex items-center justify-between gap-3 bg-slate-50 transition-colors"
                  >
                    <div>
                      <h5 className="font-bold text-[#14243A]">{j.caseName}</h5>
                      <p className="text-[11px] font-mono text-slate-500">
                        {j.neutralCitation || j.officialCitation} &bull; {j.court}
                      </p>
                    </div>
                    <Button
                      variant="secondary"
                      size="xs"
                      onClick={() => {
                        setSelectedAttachJudgment(j);
                        setAttachModalOpen(false);
                        setSaveModalOpen(true);
                      }}
                      className="shrink-0"
                    >
                      Select
                    </Button>
                  </div>
                ))}
              </div>
            )}
          </div>
        </Modal>
      )}

      {/* Save to Case Modal wired with current caseId */}
      {saveModalOpen && selectedAttachJudgment && (
        <SaveToCaseModal
          isOpen={saveModalOpen}
          onClose={() => {
            setSaveModalOpen(false);
            setSelectedAttachJudgment(null);
          }}
          judgment={selectedAttachJudgment}
          initialCaseId={caseId}
          onAttached={() => {
            loadPrecedents();
            if (onRefresh) onRefresh();
          }}
        />
      )}

      {/* Judgment Detail Modal */}
      {detailModalOpen && selectedDetailJudgment && (
        <JudgmentDetailModal
          isOpen={detailModalOpen}
          onClose={() => {
            setDetailModalOpen(false);
            setSelectedDetailJudgment(null);
          }}
          judgment={selectedDetailJudgment}
          onOpenSaveToCase={
            canEdit
              ? (j) => {
                  setDetailModalOpen(false);
                  setSelectedAttachJudgment(j);
                  setSaveModalOpen(true);
                }
              : undefined
          }
        />
      )}
    </div>
  );
}