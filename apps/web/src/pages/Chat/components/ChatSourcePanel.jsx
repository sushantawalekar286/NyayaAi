import React from 'react';
import {
  X,
  BookOpen,
  Scale,
  AlertTriangle,
  FileText,
  ExternalLink,
  Shield,
  Hash,
} from 'lucide-react';
import Badge from '../../../components/common/Badge';
import Button from '../../../components/common/Button';

const RETRIEVAL_LABELS = {
  lexical_exact_section: 'Lexical — exact section',
  lexical_keyword: 'Lexical — keyword match',
  dense_semantic: 'Semantic vector',
  hybrid_exact_section: 'Hybrid — vector and exact section',
  hybrid_vector_lexical: 'Hybrid — vector and keywords',
  mock_vector_test_only: 'Mock vector — tests only',
};

const SEMANTIC_STATUS_LABELS = {
  service_unavailable: 'Qdrant is unavailable',
  authentication_failed: 'Qdrant authentication failed',
  collection_missing: 'Qdrant collection is missing',
  collection_uninitialized: 'Qdrant collection has no vectors',
  vector_dimension_mismatch: 'Qdrant vector dimensions do not match',
  distance_metric_mismatch: 'Qdrant distance metric does not match',
  collection_incompatible: 'Qdrant collection is incompatible',
  embedding_provider_unavailable: 'NVIDIA Nemotron embeddings are unavailable',
  semantic_search_failed: 'Semantic search failed',
  not_available_mock_vectors: 'Mock vectors are not semantic retrieval',
  not_verified_provider_probe_required: 'Semantic retrieval has not been verified',
};

export default function ChatSourcePanel({
  isOpen,
  onClose,
  message,
  onOpenHeadnote,
}) {
  if (!isOpen || !message) return null;

  const sourcesUsed = message.sourcesUsed || [];
  const relevantSections = message.relevantSections || [];
  const citations = message.citations || [];

  return (
    <div className="fixed inset-y-0 right-0 z-50 w-full sm:w-96 bg-white border-l border-slate-200 shadow-xl flex flex-col animate-in slide-in-from-right duration-200">
      {/* Header */}
      <div className="p-4 border-b border-slate-200 flex items-center justify-between bg-slate-50">
        <div className="flex items-center gap-2">
          <BookOpen className="w-4 h-4 text-[#315E91]" />
          <h4 className="font-bold text-[#14243A] text-sm">
            Retrieved Legal Sources ({sourcesUsed.length + citations.length})
          </h4>
        </div>
        <button
          type="button"
          onClick={onClose}
          className="p-1 rounded-lg text-slate-400 hover:text-slate-700 hover:bg-slate-200 cursor-pointer"
        >
          <X className="w-4 h-4" />
        </button>
      </div>

      {/* Content */}
      <div className="flex-1 overflow-y-auto p-4 space-y-5 text-xs">
        {/* Corpus provenance notice */}
        <div className="p-3 rounded-xl bg-amber-50 border border-amber-200 text-amber-900 flex items-start gap-2.5">
          <AlertTriangle className="w-4 h-4 text-amber-600 shrink-0 mt-0.5" />
          <div className="space-y-0.5">
            <span className="font-bold text-[11px] block">Local Corpus Sources</span>
            <p className="text-[11px] text-amber-800 leading-relaxed">
              Source grounding uses the configured local corpus. It is not external verification against an official gazette or court record.
            </p>
          </div>
        </div>

        {/* Statutory Provisions */}
        {sourcesUsed.length > 0 && (
          <div className="space-y-3">
            <h5 className="font-bold uppercase tracking-wider text-slate-500 text-[11px] flex items-center gap-1.5">
              <FileText className="w-3.5 h-3.5 text-[#315E91]" />
              <span>Statutory Enactments</span>
            </h5>

            <div className="space-y-2.5">
              {sourcesUsed.map((src, idx) => (
                <div
                  key={idx}
                  className="p-3.5 rounded-xl bg-slate-50 border border-slate-200 space-y-2"
                >
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <span className="font-bold text-[#14243A] text-xs block">
                        {src.actName || src.actShortCode} Section {src.sectionNumber}
                      </span>
                      {src.sectionHeading && (
                        <p className="text-slate-600 italic text-[11px] mt-0.5">
                          "{src.sectionHeading}"
                        </p>
                      )}
                    </div>
                    <Badge
                      variant={src.isVerified ? 'success' : 'secondary'}
                      size="sm"
                    >
                      {src.isVerified ? 'GROUNDED' : 'PENDING'}
                    </Badge>
                  </div>

                  <div className="pt-2 border-t border-slate-200/70 flex flex-wrap items-center justify-between gap-1 text-[10px] text-slate-500 font-mono">
                    <span>Source: {src.sourceFile || src.sourceId || 'Source not recorded'}</span>
                    {src.pageNumber && <span>Page {src.pageNumber}</span>}
                  </div>
                  {(src.effectiveFrom || src.effectiveTo || src.validationStatus) && (
                    <div className="text-[10px] text-slate-500 flex flex-wrap gap-2">
                      {src.effectiveFrom && <span>Effective: {src.effectiveFrom}</span>}
                      {src.effectiveTo && <span>To: {src.effectiveTo}</span>}
                      {src.validationStatus && <span>Status: {src.validationStatus}</span>}
                    </div>
                  )}

                  <div className="text-[10px] text-slate-600">
                    Retrieval: {RETRIEVAL_LABELS[src.retrievalType] || 'Retrieval method not recorded'}
                  </div>

                  {!src.isSemanticVector && (
                    <div className="p-2 rounded bg-amber-50 border border-amber-200 text-amber-800 text-[10px]">
                      {src.semanticSearchStatus === 'operational'
                        ? 'This source was retrieved lexically; semantic retrieval was available.'
                        : `Semantic retrieval unavailable: ${
                            SEMANTIC_STATUS_LABELS[src.semanticSearchStatus] ||
                            src.semanticSearchStatus ||
                            'status not verified'
                          }.`}
                    </div>
                  )}

                  {src.mappingNote && (
                    <div className="p-2 rounded bg-amber-50 border border-amber-200 text-amber-800 text-[10px]">
                      {src.mappingNote}
                    </div>
                  )}
                </div>
              ))}
            </div>
          </div>
        )}

        {/* Judicial Citations */}
        {citations.length > 0 && (
          <div className="space-y-3">
            <h5 className="font-bold uppercase tracking-wider text-slate-500 text-[11px] flex items-center gap-1.5">
              <Scale className="w-3.5 h-3.5 text-[#315E91]" />
              <span>Judicial Authorities</span>
            </h5>

            <div className="space-y-2.5">
              {citations.map((c, idx) => (
                <div
                  key={idx}
                  className="p-3.5 rounded-xl bg-slate-50 border border-slate-200 space-y-1.5"
                >
                  <div className="flex items-start justify-between gap-2">
                    <span className="font-bold text-[#14243A]">{c.title}</span>
                    <div className="flex items-center gap-1 shrink-0">
                      <Badge variant="primary" size="sm">
                        {c.court || 'SC'}
                      </Badge>
                      <Badge
                        variant={c.verificationStatus === 'VERIFIED' ? 'success' : 'warning'}
                        size="sm"
                      >
                        {c.verificationStatus || 'PENDING_VERIFICATION'}
                      </Badge>
                    </div>
                  </div>
                  <p className="text-[11px] font-mono text-slate-500">
                    {c.citation}
                    {c.judgmentDate ? ` · ${String(c.judgmentDate).slice(0, 10)}` : ''}
                    {c.paraNumber !== undefined && c.paraNumber !== null
                      ? c.paraNumber > 0
                        ? ` · Para ${c.paraNumber}`
                        : c.paraNumber === 0
                          ? ' · Ratio Decidendi'
                          : ' · Court Reasoning'
                      : ''}
                  </p>
                  {c.summary && <p className="text-slate-700 text-[11px] leading-relaxed">{c.summary}</p>}
                </div>
              ))}
            </div>
          </div>
        )}

        {sourcesUsed.length === 0 && citations.length === 0 && (
          <div className="p-8 text-center text-slate-400 text-xs">
            No specific source chunks recorded for this response.
          </div>
        )}
      </div>

      {/* Footer */}
      <div className="p-3 border-t border-slate-200 bg-slate-50 text-[11px] text-slate-500 flex items-center justify-between">
        <span>NyayaAI RAG Intelligence</span>
        <Button variant="ghost" size="xs" onClick={onClose}>
          Close Panel
        </Button>
      </div>
    </div>
  );
}
