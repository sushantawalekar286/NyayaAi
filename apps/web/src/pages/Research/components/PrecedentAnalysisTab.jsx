import React, { useState } from 'react';
import {
  Sparkles,
  Scale,
  Gavel,
  AlertTriangle,
  CheckCircle2,
  BookmarkPlus,
  ChevronRight,
  ShieldAlert,
  Info,
} from 'lucide-react';
import Button from '../../../components/common/Button';
import Badge from '../../../components/common/Badge';
import LoadingSpinner from '../../../components/common/LoadingSpinner';
import { findPrecedents } from '../../../services/judgment.service';

export default function PrecedentAnalysisTab({
  onOpenJudgmentDetail,
  onOpenSaveToCase,
}) {
  const [legalIssue, setLegalIssue] = useState('');
  const [loading, setLoading] = useState(false);
  const [result, setResult] = useState(null);
  const [error, setError] = useState(null);

  const handleDiscover = async (e) => {
    if (e) e.preventDefault();
    if (!legalIssue.trim()) return;

    setLoading(true);
    setError(null);
    try {
      const res = await findPrecedents({
        legalIssue: legalIssue.trim(),
        maxResults: 6,
      });
      setResult(res);
    } catch (err) {
      console.error('Failed to discover precedents:', err);
      setError(
        err?.response?.data?.message || 'Failed to analyze precedent treatment. Check network connection.'
      );
    } finally {
      setLoading(false);
    }
  };

  const sampleControversies = [
    {
      label: 'Bail & Section 41A Notice',
      text: 'Mandatory compliance with Section 41A CrPC / Section 35 BNSS notice prior to arrest, and conditions under which bail must be granted.',
    },
    {
      label: 'Right to Privacy & State Intrusion',
      text: 'Right to privacy under Article 21 and the three-fold proportionality test against state surveillance.',
    },
    {
      label: 'Custodial Torture & Arrest Safeguards',
      text: 'Custodial torture and mandatory memo of arrest guidelines under Article 21 and D.K. Basu jurisprudence.',
    },
    {
      label: 'Overruled Search-and-Seizure Privacy',
      text: 'Scope of Article 20(3) protection against search and seizure and overruling of M.P. Sharma v. Satish Chandra.',
    },
  ];

  return (
    <div className="space-y-6">
      <div className="p-6 rounded-2xl bg-white border border-slate-200/90 shadow-2xs space-y-4">
        <div>
          <h3 className="text-base font-bold text-[#14243A] flex items-center gap-2">
            <Scale className="w-5 h-5 text-[#315E91]" />
            <span>Precedent Authority & Judicial Treatment Analysis</span>
          </h3>
          <p className="text-xs text-slate-600 mt-1">
            Analyze judicial hierarchy, determine whether precedents are Binding (Article 141), Persuasive, Distinguishable, or Overruled by subsequent benches.
          </p>
        </div>

        <form onSubmit={handleDiscover} className="space-y-3">
          <textarea
            value={legalIssue}
            onChange={(e) => setLegalIssue(e.target.value)}
            placeholder="Describe the factual dispute, statutory ambiguity, or legal controversy (e.g. Failure to record reasons for arrest under Section 41A)..."
            rows={3}
            className="w-full text-xs rounded-xl border border-slate-300 p-3.5 text-slate-800 focus:outline-none focus:border-[#315E91] resize-none"
          />

          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex flex-wrap gap-1.5 text-xs">
              {sampleControversies.map((item, idx) => (
                <button
                  key={idx}
                  type="button"
                  onClick={() => setLegalIssue(item.text)}
                  className="px-2.5 py-1 rounded-md bg-slate-100 hover:bg-slate-200 text-slate-700 cursor-pointer text-[11px]"
                >
                  {item.label}
                </button>
              ))}
            </div>

            <Button
              type="submit"
              variant="primary"
              size="sm"
              disabled={loading || !legalIssue.trim()}
              className="flex items-center gap-1.5"
            >
              <Sparkles className="w-3.5 h-3.5 text-[#C49A52]" />
              <span>{loading ? 'Analyzing Authority...' : 'Evaluate Precedent Treatment'}</span>
            </Button>
          </div>
        </form>
      </div>

      {error && (
        <div className="p-4 rounded-xl bg-rose-50 border border-rose-200 text-rose-700 text-xs flex items-start gap-2">
          <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5 text-rose-600" />
          <span>{error}</span>
        </div>
      )}

      {loading && (
        <div className="py-12 flex justify-center">
          <LoadingSpinner size="lg" label="Evaluating judicial hierarchy and doctrine of precedent..." />
        </div>
      )}

      {result && (
        <div className="space-y-4 animate-in fade-in">
          <div className="flex items-center justify-between text-xs text-slate-500">
            <span>
              Found <strong className="text-slate-800">{result.totalPrecedentsFound || result.precedents?.length}</strong> governing precedents for controversy
            </span>
            <span className="text-[11px] font-mono bg-slate-100 px-2 py-0.5 rounded">
              Mode: {result.retrievalMode || 'Hybrid Vector / BM25'}
            </span>
          </div>

          <div className="space-y-4">
            {result.precedents.map((p, idx) => (
              <div
                key={idx}
                className="p-5 rounded-2xl bg-white border border-slate-200/90 shadow-2xs space-y-3"
              >
                <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-2">
                  <div>
                    <div className="flex items-center gap-2 mb-1">
                      <span className="text-xs font-bold text-[#315E91] uppercase">
                        {p.court || 'Supreme Court of India'}
                      </span>
                      <span>&bull;</span>
                      <span className="text-xs font-mono text-slate-500">{p.citation}</span>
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

                {/* Relevance Explanation */}
                <div className="p-3.5 rounded-xl bg-blue-50/60 border border-blue-200/70 text-xs text-[#14243A] leading-relaxed">
                  <strong className="text-[#315E91]">Why this governs: </strong>
                  {p.relevanceExplanation}
                </div>

                {/* Ratio Decidendi */}
                {p.ratioDecidendi && (
                  <div className="text-xs text-slate-700 bg-slate-50 p-3 rounded-lg border border-slate-200">
                    <strong className="text-slate-900 block mb-1">Ratio Decidendi:</strong>
                    <p>{p.ratioDecidendi}</p>
                  </div>
                )}

                {/* Supporting Paragraphs */}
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

                {/* Statutory Links */}
                {p.statutoryProvisions && (
                  <div className="pt-2 flex flex-wrap gap-1.5 border-t border-slate-100">
                    {p.statutoryProvisions.map((prov, provIdx) => (
                      <span
                        key={provIdx}
                        className="text-[11px] px-2 py-0.5 rounded bg-slate-100 text-slate-700 font-medium"
                      >
                        {prov}
                      </span>
                    ))}
                  </div>
                )}
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}