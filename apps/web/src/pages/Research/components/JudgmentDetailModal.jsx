import React, { useState } from 'react';
import {
  Scale,
  Calendar,
  Gavel,
  Check,
  Copy,
  BookmarkPlus,
  BookOpen,
  FileText,
  AlertTriangle,
  Info,
  ExternalLink,
} from 'lucide-react';
import Modal from '../../../components/common/Modal';
import Button from '../../../components/common/Button';
import Badge from '../../../components/common/Badge';

export default function JudgmentDetailModal({
  isOpen,
  onClose,
  judgment,
  onOpenSaveToCase,
}) {
  const [activeTab, setActiveTab] = useState('overview'); // 'overview' | 'facts-issues' | 'reasoning' | 'paragraphs' | 'citations'
  const [copiedCitation, setCopiedCitation] = useState(false);

  if (!isOpen || !judgment) return null;

  const handleCopyCitation = () => {
    const cit = judgment.neutralCitation || judgment.officialCitation || '';
    const textToCopy = `${judgment.caseName}, ${cit} (${judgment.court || 'Supreme Court of India'})`;
    navigator.clipboard.writeText(textToCopy);
    setCopiedCitation(true);
    setTimeout(() => setCopiedCitation(false), 2000);
  };

  const formattedDate = judgment.judgmentDate
    ? new Date(judgment.judgmentDate).toLocaleDateString('en-IN', {
        year: 'numeric',
        month: 'short',
        day: 'numeric',
      })
    : '';

  return (
    <Modal
      isOpen={isOpen}
      onClose={onClose}
      maxWidth="max-w-4xl"
      title={judgment.caseName}
      subtitle={`${judgment.neutralCitation || judgment.officialCitation || ''} • ${judgment.court || 'Supreme Court of India'} • ${formattedDate}`}
      footer={
        <div className="flex items-center justify-between w-full">
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={handleCopyCitation}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-300 text-xs font-semibold text-slate-700 hover:bg-slate-100 transition-colors cursor-pointer"
            >
              {copiedCitation ? (
                <Check className="w-3.5 h-3.5 text-emerald-600" />
              ) : (
                <Copy className="w-3.5 h-3.5 text-slate-500" />
              )}
              <span>{copiedCitation ? 'Citation Copied' : 'Copy Citation'}</span>
            </button>

            {onOpenSaveToCase && (
              <Button
                variant="primary"
                size="sm"
                onClick={() => onOpenSaveToCase(judgment)}
                className="flex items-center gap-1.5"
              >
                <BookmarkPlus className="w-3.5 h-3.5" />
                <span>Attach to Case</span>
              </Button>
            )}
          </div>

          <Button variant="ghost" size="sm" onClick={onClose}>
            Close
          </Button>
        </div>
      }
    >
      <div className="space-y-4">
        {/* Navigation Tabs */}
        <div className="flex border-b border-slate-200 gap-1 pb-1 text-xs font-semibold overflow-x-auto">
          <button
            type="button"
            onClick={() => setActiveTab('overview')}
            className={`px-3 py-1.5 rounded-lg transition-colors cursor-pointer whitespace-nowrap ${
              activeTab === 'overview'
                ? 'bg-[#14243A] text-white shadow-2xs'
                : 'text-slate-600 hover:text-slate-900 hover:bg-slate-100'
            }`}
          >
            Overview & Ratio Decidendi
          </button>
          <button
            type="button"
            onClick={() => setActiveTab('facts-issues')}
            className={`px-3 py-1.5 rounded-lg transition-colors cursor-pointer whitespace-nowrap ${
              activeTab === 'facts-issues'
                ? 'bg-[#14243A] text-white shadow-2xs'
                : 'text-slate-600 hover:text-slate-900 hover:bg-slate-100'
            }`}
          >
            Facts & Questions of Law
          </button>
          <button
            type="button"
            onClick={() => setActiveTab('reasoning')}
            className={`px-3 py-1.5 rounded-lg transition-colors cursor-pointer whitespace-nowrap ${
              activeTab === 'reasoning'
                ? 'bg-[#14243A] text-white shadow-2xs'
                : 'text-slate-600 hover:text-slate-900 hover:bg-slate-100'
            }`}
          >
            Court Deliberations
          </button>
          <button
            type="button"
            onClick={() => setActiveTab('paragraphs')}
            className={`px-3 py-1.5 rounded-lg transition-colors cursor-pointer whitespace-nowrap ${
              activeTab === 'paragraphs'
                ? 'bg-[#14243A] text-white shadow-2xs'
                : 'text-slate-600 hover:text-slate-900 hover:bg-slate-100'
            }`}
          >
            Authoritative Passages ({judgment.authoritativeParagraphs?.length || 0})
          </button>
          <button
            type="button"
            onClick={() => setActiveTab('citations')}
            className={`px-3 py-1.5 rounded-lg transition-colors cursor-pointer whitespace-nowrap ${
              activeTab === 'citations'
                ? 'bg-[#14243A] text-white shadow-2xs'
                : 'text-slate-600 hover:text-slate-900 hover:bg-slate-100'
            }`}
          >
            Precedents & Statutes Cited
          </button>
        </div>

        {/* Tab 1: Overview & Ratio Decidendi */}
        {activeTab === 'overview' && (
          <div className="space-y-4 text-xs">
            {/* Outcome & Authority Banner */}
            <div className="p-4 rounded-xl bg-slate-50 border border-slate-200 flex items-start justify-between gap-3">
              <div className="flex items-start gap-3">
                <Gavel className="w-5 h-5 text-[#315E91] shrink-0 mt-0.5" />
                <div>
                  <span className="text-[11px] uppercase font-bold text-slate-500 tracking-wider">
                    Judicial Outcome & Bench Strength:
                  </span>
                  <p className="font-bold text-[#14243A] text-sm mt-0.5">{judgment.decisionOutcome || 'Judicial Decision Rendered'}</p>
                  <p className="text-slate-600 font-mono text-[11px] mt-1">
                    Bench ({judgment.benchStrength || 'Full'} Judges):{' '}
                    {Array.isArray(judgment.benchMembers)
                      ? judgment.benchMembers.join(', ')
                      : judgment.bench || 'Coram not specified'}
                  </p>
                </div>
              </div>

              <Badge
                variant={judgment.classification === 'overruled' ? 'danger' : 'success'}
                size="md"
              >
                {(judgment.classification || 'binding').toUpperCase()}
              </Badge>
            </div>

            {/* Ratio Decidendi */}
            {judgment.ratioDecidendi && (
              <div className="space-y-1.5">
                <h4 className="text-[11px] uppercase font-bold text-emerald-800 tracking-wider flex items-center gap-1.5">
                  <Scale className="w-4 h-4 text-emerald-600" />
                  <span>Binding Ratio Decidendi (Article 141 Authority)</span>
                </h4>
                <div className="p-4 rounded-xl bg-emerald-50/60 border border-emerald-200 text-slate-900 leading-relaxed font-medium">
                  {judgment.ratioDecidendi}
                </div>
              </div>
            )}

            {/* Classification & Temporal Applicability */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div className="p-3 rounded-xl bg-white border border-slate-200">
                <span className="text-[10px] font-bold uppercase tracking-wider text-slate-500 block">
                  Judicial Classification
                </span>
                <p className="font-semibold text-slate-800 mt-1 capitalize">
                  {judgment.classification || 'Binding Precedent'}
                </p>
                <p className="text-[11px] text-slate-500 mt-0.5">
                  Operative under Constitution of India Article 141 across all subordinate judicial forums.
                </p>
              </div>

              <div className="p-3 rounded-xl bg-white border border-slate-200">
                <span className="text-[10px] font-bold uppercase tracking-wider text-slate-500 block">
                  Source Provenance & Jurisdiction
                </span>
                <p className="font-semibold text-slate-800 mt-1 font-mono text-[11px]">
                  {judgment.jurisdiction || 'Appellate Criminal / Civil'}
                </p>
                <p className="text-[11px] text-slate-500 mt-0.5">
                  Reported in: {judgment.officialCitation || judgment.neutralCitation || 'Official Law Reports'}
                </p>
              </div>
            </div>
          </div>
        )}

        {/* Tab 2: Facts & Questions of Law */}
        {activeTab === 'facts-issues' && (
          <div className="space-y-4 text-xs">
            {judgment.facts ? (
              <div>
                <h4 className="text-[11px] uppercase font-bold text-slate-500 tracking-wider mb-1.5">
                  1. Factual Matrix & Background
                </h4>
                <p className="text-slate-800 leading-relaxed bg-white p-3.5 rounded-xl border border-slate-200">
                  {judgment.facts}
                </p>
              </div>
            ) : (
              <p className="text-slate-400 italic">No detailed factual summary recorded for this landmark authority.</p>
            )}

            {judgment.issues && judgment.issues.length > 0 && (
              <div>
                <h4 className="text-[11px] uppercase font-bold text-slate-500 tracking-wider mb-1.5">
                  2. Substantial Questions of Law Formulated by Court
                </h4>
                <div className="space-y-2">
                  {judgment.issues.map((issue, idx) => (
                    <div
                      key={idx}
                      className="flex items-start gap-2.5 text-slate-800 bg-slate-50 p-3 rounded-lg border border-slate-200"
                    >
                      <span className="font-bold text-[#315E91] shrink-0">Issue {idx + 1}:</span>
                      <span className="leading-relaxed">{issue}</span>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </div>
        )}

        {/* Tab 3: Reasoning & Submissions */}
        {activeTab === 'reasoning' && (
          <div className="space-y-4 text-xs">
            {judgment.petitionerSubmissions && (
              <div>
                <h4 className="text-[11px] uppercase font-bold text-slate-500 tracking-wider mb-1">
                  Submissions of the Petitioner / Appellant
                </h4>
                <p className="p-3 bg-white rounded-xl border border-slate-200 text-slate-700 leading-relaxed">
                  {judgment.petitionerSubmissions}
                </p>
              </div>
            )}

            {judgment.respondentSubmissions && (
              <div>
                <h4 className="text-[11px] uppercase font-bold text-slate-500 tracking-wider mb-1">
                  Submissions of the Respondent / State
                </h4>
                <p className="p-3 bg-white rounded-xl border border-slate-200 text-slate-700 leading-relaxed">
                  {judgment.respondentSubmissions}
                </p>
              </div>
            )}

            {judgment.courtReasoning && (
              <div>
                <h4 className="text-[11px] uppercase font-bold text-[#315E91] tracking-wider mb-1">
                  Court Reasoning & Analytical Synthesis
                </h4>
                <p className="p-3.5 bg-blue-50/50 rounded-xl border border-blue-200 text-slate-800 leading-relaxed">
                  {judgment.courtReasoning}
                </p>
              </div>
            )}
          </div>
        )}

        {/* Tab 4: Authoritative Paragraphs */}
        {activeTab === 'paragraphs' && (
          <div className="space-y-3 text-xs">
            {judgment.authoritativeParagraphs && judgment.authoritativeParagraphs.length > 0 ? (
              judgment.authoritativeParagraphs.map((para, idx) => (
                <div
                  key={idx}
                  className="p-3.5 rounded-xl bg-amber-50/40 border border-amber-200/70 text-slate-800 font-serif"
                >
                  <div className="flex items-center justify-between mb-1.5 font-sans">
                    <span className="font-bold text-[#C49A52] text-xs">
                      [Paragraph {para.paraNumber}]
                    </span>
                    <button
                      type="button"
                      onClick={() => {
                        navigator.clipboard.writeText(`[Para ${para.paraNumber}] "${para.text}"`);
                      }}
                      className="text-[10px] text-slate-500 hover:text-slate-800 flex items-center gap-1 cursor-pointer"
                    >
                      <Copy className="w-3 h-3" />
                      <span>Copy Para</span>
                    </button>
                  </div>
                  <p className="italic leading-relaxed text-slate-900">"{para.text}"</p>
                </div>
              ))
            ) : (
              <div className="p-6 text-center text-slate-400 bg-slate-50 rounded-xl border border-slate-200">
                Authoritative paragraph excerpts have not been individually indexed for this record.
              </div>
            )}
          </div>
        )}

        {/* Tab 5: Precedents & Statutes Cited */}
        {activeTab === 'citations' && (
          <div className="space-y-4 text-xs">
            {/* Statutory Provisions */}
            {judgment.statutoryProvisions && judgment.statutoryProvisions.length > 0 && (
              <div>
                <h4 className="text-[11px] uppercase font-bold text-slate-500 tracking-wider mb-2">
                  Statutory Provisions Interpreted
                </h4>
                <div className="flex flex-wrap gap-1.5">
                  {judgment.statutoryProvisions.map((prov, idx) => (
                    <span
                      key={idx}
                      className="px-2.5 py-1 rounded-md bg-slate-100 border border-slate-200 text-slate-800 font-medium font-mono text-[11px]"
                    >
                      {prov}
                    </span>
                  ))}
                </div>
              </div>
            )}

            {/* Precedents Cited */}
            {judgment.precedentsCited && judgment.precedentsCited.length > 0 && (
              <div>
                <h4 className="text-[11px] uppercase font-bold text-slate-500 tracking-wider mb-2">
                  Precedents Cited & Judicial Treatment
                </h4>
                <div className="space-y-2">
                  {judgment.precedentsCited.map((p, idx) => (
                    <div
                      key={idx}
                      className="p-3 rounded-lg bg-slate-50 border border-slate-200 flex items-start justify-between gap-3"
                    >
                      <div>
                        <strong className="text-slate-900">{p.caseName}</strong>
                        <span className="font-mono text-slate-500 ml-2">({p.citation})</span>
                        {p.relevanceNote && <p className="text-slate-600 mt-1">{p.relevanceNote}</p>}
                      </div>
                      <Badge
                        variant={p.treatment === 'overruled' ? 'danger' : 'secondary'}
                        size="sm"
                      >
                        {(p.treatment || 'cited').toUpperCase()}
                      </Badge>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </div>
        )}

        {/* Footer Provenance Note */}
        <div className="pt-3 border-t border-slate-200 flex items-center justify-between text-[11px] text-slate-500">
          <span className="font-mono">Record ID: {judgment._id || judgment.id}</span>
          <span className="text-emerald-700 bg-emerald-50 px-2 py-0.5 rounded border border-emerald-200 font-semibold">
            Supreme Court Landmark Benchmark Corpus
          </span>
        </div>
      </div>
    </Modal>
  );
}