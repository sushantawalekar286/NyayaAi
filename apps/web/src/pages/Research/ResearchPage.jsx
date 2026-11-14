import React, { useState } from 'react';
import {
  Search,
  Filter,
  BookOpen,
  Calendar,
  Scale,
  ExternalLink,
  Bookmark,
  SlidersHorizontal,
  ChevronRight,
  FileText,
  Check,
  Copy,
  Info,
} from 'lucide-react';
import PageHeader from '../../components/common/PageHeader';
import SearchBar from '../../components/common/SearchBar';
import Button from '../../components/common/Button';
import Badge from '../../components/common/Badge';
import Modal from '../../components/common/Modal';
import CitationCard from '../../components/common/CitationCard';
import EmptyState from '../../components/common/EmptyState';
import { MOCK_JUDGMENTS } from '../../data/mockData';

export default function ResearchPage() {
  const [judgments, setJudgments] = useState(MOCK_JUDGMENTS);
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedCourt, setSelectedCourt] = useState('All');
  const [selectedProvision, setSelectedProvision] = useState('All');
  const [selectedJudgment, setSelectedJudgment] = useState(null);
  const [filterDrawerOpen, setFilterDrawerOpen] = useState(false);
  const [copiedCitation, setCopiedCitation] = useState(false);

  const courts = [
    'All',
    'Supreme Court of India',
    'High Court of Delhi',
    'High Court of Bombay',
    'High Court of Karnataka',
  ];

  const provisions = [
    'All',
    'Article 21 (Privacy / Liberty)',
    'CrPC 41A / BNSS 35 (Arrest)',
    'Section 377 IPC',
    'Section 154 CrPC / 173 BNSS (FIR)',
  ];

  const handleToggleSave = (id) => {
    setJudgments((prev) =>
      prev.map((j) => (j.id === id ? { ...j, saved: !j.saved } : j))
    );
  };

  const filteredJudgments = judgments.filter((j) => {
    const matchesSearch =
      j.caseName.toLowerCase().includes(searchQuery.toLowerCase()) ||
      j.citation.toLowerCase().includes(searchQuery.toLowerCase()) ||
      j.summary.toLowerCase().includes(searchQuery.toLowerCase()) ||
      j.tags.some((t) => t.toLowerCase().includes(searchQuery.toLowerCase()));

    const matchesCourt =
      selectedCourt === 'All' || j.court.toLowerCase().includes(selectedCourt.toLowerCase());

    const matchesProvision =
      selectedProvision === 'All' ||
      j.provisions.some((p) =>
        p.toLowerCase().includes(selectedProvision.split(' ')[0].toLowerCase())
      );

    return matchesSearch && matchesCourt && matchesProvision;
  });

  const handleCopyModalCitation = () => {
    if (!selectedJudgment) return;
    navigator.clipboard.writeText(`${selectedJudgment.caseName}, ${selectedJudgment.citation}`);
    setCopiedCitation(true);
    setTimeout(() => setCopiedCitation(false), 2000);
  };

  return (
    <div className="space-y-6 animate-in fade-in duration-200">
      <PageHeader
        title="Case Precedent Research"
        subtitle="Search authoritative ratio decidendi and binding precedents across the Supreme Court and High Courts of India."
        badge={
          <Badge variant="secondary" size="sm">
            2.5M+ Reported Judgments
          </Badge>
        }
        breadcrumbs={[{ label: 'Case Precedent Research' }]}
        actions={
          <div className="flex items-center gap-2">
            <span className="text-xs text-slate-500 font-mono">
              Indexed: SCR &bull; SCC &bull; INSC &bull; ILR
            </span>
          </div>
        }
      />

      {/* Search and Filter Control Bar */}
      <div className="p-4 rounded-2xl bg-white border border-slate-200/90 shadow-2xs space-y-3">
        <div className="flex flex-col sm:flex-row items-center gap-3">
          <div className="flex-1 w-full">
            <SearchBar
              value={searchQuery}
              onChange={setSearchQuery}
              onClear={() => setSearchQuery('')}
              placeholder="Search by case name (Puttaswamy), citation ((2017) 10 SCC 1), or legal topic..."
              size="lg"
            />
          </div>

          <button
            type="button"
            onClick={() => setFilterDrawerOpen(!filterDrawerOpen)}
            className={`flex items-center gap-2 px-4 py-3 rounded-xl border text-xs font-semibold transition-colors cursor-pointer shrink-0 ${
              selectedCourt !== 'All' || selectedProvision !== 'All'
                ? 'bg-[#14243A] text-white border-[#14243A]'
                : 'bg-white text-slate-700 border-slate-300 hover:bg-slate-50'
            }`}
          >
            <SlidersHorizontal className="w-4 h-4" />
            <span>Filters</span>
            {(selectedCourt !== 'All' || selectedProvision !== 'All') && (
              <span className="w-2 h-2 rounded-full bg-[#C49A52]" />
            )}
          </button>
        </div>

        {/* Filter Drawer / Expandable Options */}
        {filterDrawerOpen && (
          <div className="pt-3 border-t border-slate-100 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3 animate-in fade-in">
            <div>
              <label className="block text-[11px] font-bold uppercase tracking-wider text-slate-500 mb-1">
                Court Registry:
              </label>
              <select
                value={selectedCourt}
                onChange={(e) => setSelectedCourt(e.target.value)}
                className="w-full text-xs rounded-lg border border-slate-300 bg-white p-2 text-slate-800 focus:outline-none focus:border-[#315E91]"
              >
                {courts.map((c) => (
                  <option key={c} value={c}>
                    {c}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="block text-[11px] font-bold uppercase tracking-wider text-slate-500 mb-1">
                Statutory Provision / Subject:
              </label>
              <select
                value={selectedProvision}
                onChange={(e) => setSelectedProvision(e.target.value)}
                className="w-full text-xs rounded-lg border border-slate-300 bg-white p-2 text-slate-800 focus:outline-none focus:border-[#315E91]"
              >
                {provisions.map((p) => (
                  <option key={p} value={p}>
                    {p}
                  </option>
                ))}
              </select>
            </div>

            <div className="flex items-end">
              <button
                type="button"
                onClick={() => {
                  setSelectedCourt('All');
                  setSelectedProvision('All');
                  setSearchQuery('');
                }}
                className="text-xs text-rose-600 hover:underline font-semibold py-2"
              >
                Reset All Filters
              </button>
            </div>
          </div>
        )}
      </div>

      {/* Results Header Count */}
      <div className="flex items-center justify-between text-xs text-slate-500">
        <span>
          Showing <strong className="text-slate-800">{filteredJudgments.length}</strong> landmark precedents (Demonstration Library)
        </span>
        <span className="text-[11px] text-[#C49A52] font-semibold flex items-center gap-1">
          <Info className="w-3.5 h-3.5" /> Neutral Citations Verified
        </span>
      </div>

      {/* Judgments Grid */}
      {filteredJudgments.length === 0 ? (
        <EmptyState
          title="No judgments match your filter criteria"
          description="Try broadening your search term or switching the Court Registry filter to 'All'."
          actionLabel="Reset Search"
          onAction={() => {
            setSearchQuery('');
            setSelectedCourt('All');
            setSelectedProvision('All');
          }}
        />
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {filteredJudgments.map((judgment) => (
            <CitationCard
              key={judgment.id}
              judgment={judgment}
              onViewDetails={() => setSelectedJudgment(judgment)}
              onToggleSave={handleToggleSave}
            />
          ))}
        </div>
      )}

      {/* Comprehensive Judgment Detail Modal */}
      <Modal
        isOpen={Boolean(selectedJudgment)}
        onClose={() => setSelectedJudgment(null)}
        maxWidth="max-w-4xl"
        title={selectedJudgment?.caseName}
        subtitle={`${selectedJudgment?.citation} • ${selectedJudgment?.court} • ${selectedJudgment?.judgmentDate}`}
        footer={
          <div className="flex items-center justify-between w-full">
            <button
              type="button"
              onClick={handleCopyModalCitation}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-300 text-xs font-semibold text-slate-700 hover:bg-slate-100 transition-colors cursor-pointer"
            >
              {copiedCitation ? <Check className="w-3.5 h-3.5 text-emerald-600" /> : <Copy className="w-3.5 h-3.5" />}
              <span>{copiedCitation ? 'Citation Copied' : 'Copy Citation'}</span>
            </button>

            <Button
              variant="primary"
              size="sm"
              onClick={() => setSelectedJudgment(null)}
            >
              Close Judgment
            </Button>
          </div>
        }
      >
        {selectedJudgment && (
          <div className="space-y-6 text-sm">
            {/* Outcome Banner */}
            <div className="p-4 rounded-xl bg-slate-50 border border-slate-200 flex items-start gap-3">
              <Scale className="w-5 h-5 text-[#315E91] shrink-0 mt-0.5" />
              <div>
                <span className="text-xs uppercase font-bold text-slate-500 tracking-wider">
                  Bench & Ruling Outcome:
                </span>
                <p className="font-bold text-[#14243A] mt-0.5">{selectedJudgment.decisionOutcome}</p>
                <p className="text-xs text-slate-600 mt-1">{selectedJudgment.bench}</p>
              </div>
            </div>

            {/* Case Overview & Facts */}
            <div>
              <h4 className="text-xs uppercase font-bold text-slate-500 tracking-wider mb-1.5">
                1. Case Overview & Material Facts
              </h4>
              <p className="text-xs text-slate-700 leading-relaxed bg-white p-3.5 rounded-xl border border-slate-200">
                {selectedJudgment.facts}
              </p>
            </div>

            {/* Key Legal Issues */}
            <div>
              <h4 className="text-xs uppercase font-bold text-slate-500 tracking-wider mb-1.5">
                2. Substantial Questions of Law
              </h4>
              <div className="space-y-2">
                {selectedJudgment.issues.map((issue, idx) => (
                  <div key={idx} className="flex items-start gap-2.5 text-xs text-slate-700 bg-slate-50 p-3 rounded-lg border border-slate-200">
                    <span className="font-bold text-[#315E91] shrink-0">Q{idx + 1}.</span>
                    <span>{issue}</span>
                  </div>
                ))}
              </div>
            </div>

            {/* Court Reasoning & Ratio Decidendi */}
            <div>
              <h4 className="text-xs uppercase font-bold text-slate-500 tracking-wider mb-1.5">
                3. Court Reasoning & Ratio Decidendi
              </h4>
              <p className="text-xs text-slate-700 leading-relaxed bg-white p-3.5 rounded-xl border border-slate-200">
                {selectedJudgment.courtReasoning}
              </p>
            </div>

            {/* Relevant Excerpts / Paragraphs */}
            <div>
              <h4 className="text-xs uppercase font-bold text-slate-500 tracking-wider mb-1.5">
                4. Authoritative Judgment Paragraphs
              </h4>
              <div className="space-y-2">
                {selectedJudgment.relevantParagraphs.map((para, idx) => (
                  <div key={idx} className="p-3.5 rounded-xl bg-amber-50/50 border border-amber-200/70 text-xs text-slate-800 font-serif italic">
                    {para}
                  </div>
                ))}
              </div>
            </div>

            {/* Source Information */}
            <div className="pt-3 border-t border-slate-200 flex items-center justify-between text-xs text-slate-500">
              <span className="text-[11px] font-mono">
                Source: {selectedJudgment.source}
              </span>
              <span className="text-[11px] font-semibold text-emerald-700 bg-emerald-50 px-2 py-0.5 rounded border border-emerald-200">
                Judicially Verified Demonstration Data
              </span>
            </div>
          </div>
        )}
      </Modal>
    </div>
  );
}
