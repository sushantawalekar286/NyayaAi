import React, { useState, useEffect } from 'react';
import {
  Search,
  Filter,
  SlidersHorizontal,
  Sparkles,
  Scale,
  Calendar,
  Gavel,
  BookmarkPlus,
  ChevronRight,
  ExternalLink,
  BookOpen,
} from 'lucide-react';
import SearchBar from '../../../components/common/SearchBar';
import Button from '../../../components/common/Button';
import Badge from '../../../components/common/Badge';
import EmptyState from '../../../components/common/EmptyState';
import LoadingSpinner from '../../../components/common/LoadingSpinner';
import { searchJudgments, searchJudgmentsSemantic } from '../../../services/judgment.service';

export default function JudgmentSearchTab({
  onOpenJudgmentDetail,
  onOpenSaveToCase,
}) {
  const [searchQuery, setSearchQuery] = useState('');
  const [searchMode, setSearchMode] = useState('lexical'); // 'lexical' | 'semantic'
  const [selectedCourt, setSelectedCourt] = useState('All');
  const [selectedClassification, setSelectedClassification] = useState('All');
  const [selectedAct, setSelectedAct] = useState('All');
  const [selectedSection, setSelectedSection] = useState('');
  const [filterDrawerOpen, setFilterDrawerOpen] = useState(false);
  const [judgments, setJudgments] = useState([]);
  const [loading, setLoading] = useState(false);
  const [retrievalMeta, setRetrievalMeta] = useState(null);

  const courts = [
    'All',
    'Supreme Court of India',
    'High Court of Delhi',
    'High Court of Bombay',
    'High Court of Karnataka',
  ];

  const classifications = [
    { label: 'All Classifications', value: 'All' },
    { label: 'Binding Precedent (Art. 141)', value: 'binding' },
    { label: 'Overruled Precedent', value: 'overruled' },
    { label: 'Persuasive Precedent', value: 'persuasive' },
  ];

  const acts = [
    'All',
    'Constitution of India',
    'BNSS 2023',
    'BNS 2023',
    'BSA 2023',
    'CrPC 1973',
    'IPC 1860',
    'IEA 1872',
  ];

  useEffect(() => {
    fetchJudgments();
  }, [selectedCourt, selectedClassification, selectedAct]);

  const fetchJudgments = async () => {
    setLoading(true);
    try {
      if (searchMode === 'semantic' && searchQuery.trim().length >= 2) {
        const payload = {
          query: searchQuery.trim(),
          limit: 20,
        };
        if (selectedCourt !== 'All') payload.court = selectedCourt;
        if (selectedClassification !== 'All') payload.classification = selectedClassification;

        const data = await searchJudgmentsSemantic(payload);
        setJudgments(data.results || []);
        setRetrievalMeta({
          mode: data.retrievalMode,
          status: data.statusMessage,
          count: data.count,
        });
      } else {
        const params = {
          page: 1,
          limit: 50,
        };
        if (searchQuery.trim()) params.q = searchQuery.trim();
        if (selectedCourt !== 'All') params.court = selectedCourt;
        if (selectedClassification !== 'All') params.classification = selectedClassification;
        if (selectedAct !== 'All') params.act = selectedAct;
        if (selectedSection.trim()) params.section = selectedSection.trim();

        const data = await searchJudgments(params);
        setJudgments(data.judgments || []);
        setRetrievalMeta(null);
      }
    } catch (err) {
      console.error('Failed to query judgments:', err);
    } finally {
      setLoading(false);
    }
  };

  const handleSearchSubmit = (e) => {
    if (e) e.preventDefault();
    fetchJudgments();
  };

  const handleResetFilters = () => {
    setSearchQuery('');
    setSelectedCourt('All');
    setSelectedClassification('All');
    setSelectedAct('All');
    setSelectedSection('');
    setSearchMode('lexical');
    setTimeout(fetchJudgments, 50);
  };

  return (
    <div className="space-y-4">
      {/* Search Header Controls */}
      <div className="p-4 rounded-2xl bg-white border border-slate-200/90 shadow-2xs space-y-3">
        <form onSubmit={handleSearchSubmit} className="flex flex-col sm:flex-row items-center gap-3">
          <div className="flex-1 w-full">
            <SearchBar
              value={searchQuery}
              onChange={setSearchQuery}
              onClear={() => {
                setSearchQuery('');
                setTimeout(fetchJudgments, 50);
              }}
              placeholder="Search case title (Puttaswamy), citation (2017 INSC 644, 2022 INSC 691), or legal topic..."
              size="lg"
            />
          </div>

          {/* Mode Toggle */}
          <div className="flex items-center rounded-xl bg-slate-100 p-1 border border-slate-200 shrink-0 text-xs font-semibold">
            <button
              type="button"
              onClick={() => setSearchMode('lexical')}
              className={`px-3 py-1.5 rounded-lg transition-colors cursor-pointer ${
                searchMode === 'lexical'
                  ? 'bg-white text-slate-900 shadow-2xs'
                  : 'text-slate-500 hover:text-slate-800'
              }`}
            >
              Lexical Search
            </button>
            <button
              type="button"
              onClick={() => setSearchMode('semantic')}
              className={`px-3 py-1.5 rounded-lg flex items-center gap-1 transition-colors cursor-pointer ${
                searchMode === 'semantic'
                  ? 'bg-[#14243A] text-white shadow-2xs'
                  : 'text-slate-500 hover:text-slate-800'
              }`}
            >
              <Sparkles className="w-3.5 h-3.5 text-[#C49A52]" />
              <span>AI Semantic</span>
            </button>
          </div>

          {/* Filter Drawer Toggle */}
          <button
            type="button"
            onClick={() => setFilterDrawerOpen(!filterDrawerOpen)}
            className={`flex items-center gap-2 px-4 py-3 rounded-xl border text-xs font-semibold transition-colors cursor-pointer shrink-0 ${
              selectedCourt !== 'All' ||
              selectedClassification !== 'All' ||
              selectedAct !== 'All' ||
              selectedSection
                ? 'bg-[#14243A] text-white border-[#14243A]'
                : 'bg-white text-slate-700 border-slate-300 hover:bg-slate-50'
            }`}
          >
            <SlidersHorizontal className="w-4 h-4" />
            <span>Filters</span>
            {(selectedCourt !== 'All' ||
              selectedClassification !== 'All' ||
              selectedAct !== 'All' ||
              selectedSection) && (
              <span className="w-2 h-2 rounded-full bg-[#C49A52]" />
            )}
          </button>
        </form>

        {/* Filter Drawer */}
        {filterDrawerOpen && (
          <div className="pt-3 border-t border-slate-100 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 animate-in fade-in">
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
                Precedent Treatment:
              </label>
              <select
                value={selectedClassification}
                onChange={(e) => setSelectedClassification(e.target.value)}
                className="w-full text-xs rounded-lg border border-slate-300 bg-white p-2 text-slate-800 focus:outline-none focus:border-[#315E91]"
              >
                {classifications.map((cl) => (
                  <option key={cl.value} value={cl.value}>
                    {cl.label}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="block text-[11px] font-bold uppercase tracking-wider text-slate-500 mb-1">
                Governing Act:
              </label>
              <select
                value={selectedAct}
                onChange={(e) => setSelectedAct(e.target.value)}
                className="w-full text-xs rounded-lg border border-slate-300 bg-white p-2 text-slate-800 focus:outline-none focus:border-[#315E91]"
              >
                {acts.map((a) => (
                  <option key={a} value={a}>
                    {a}
                  </option>
                ))}
              </select>
            </div>

            <div className="flex items-end gap-2">
              <div className="flex-1">
                <label className="block text-[11px] font-bold uppercase tracking-wider text-slate-500 mb-1">
                  Section:
                </label>
                <input
                  type="text"
                  value={selectedSection}
                  onChange={(e) => setSelectedSection(e.target.value)}
                  placeholder="e.g. 35, 41A, 21"
                  className="w-full text-xs rounded-lg border border-slate-300 bg-white p-2 text-slate-800 focus:outline-none focus:border-[#315E91]"
                />
              </div>

              <button
                type="button"
                onClick={handleResetFilters}
                className="text-xs text-rose-600 hover:underline font-semibold py-2 px-2 cursor-pointer whitespace-nowrap"
              >
                Reset All
              </button>
            </div>
          </div>
        )}
      </div>

      {/* Semantic Notice */}
      {retrievalMeta && (
        <div className="p-3 rounded-xl bg-slate-50 border border-slate-200 text-xs flex items-center justify-between text-slate-700">
          <span className="flex items-center gap-2">
            <Sparkles className="w-4 h-4 text-[#C49A52]" />
            <strong>Retrieval Mode: </strong>
            <span>{retrievalMeta.mode}</span>
            {retrievalMeta.status && (
              <span className="text-slate-500 italic">({retrievalMeta.status})</span>
            )}
          </span>
          <span className="font-semibold text-slate-800">
            {retrievalMeta.count} relevant passages retrieved
          </span>
        </div>
      )}

      {/* Judgments Grid */}
      {loading ? (
        <div className="py-12 flex justify-center">
          <LoadingSpinner size="lg" label="Querying judicial records and citation index..." />
        </div>
      ) : judgments.length === 0 ? (
        <EmptyState
          title="No judgments match your filter criteria"
          description="Try broadening your search term, clearing specific section filters, or switching to AI Semantic search."
          actionLabel="Reset Search"
          onAction={handleResetFilters}
        />
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {judgments.map((j) => {
            const jId = j._id || j.id || j.judgmentId;
            return (
              <div
                key={jId}
                className="p-5 rounded-2xl bg-white border border-slate-200/90 shadow-2xs hover:shadow-xs transition-shadow flex flex-col justify-between space-y-3"
              >
                <div className="space-y-2">
                  <div className="flex items-start justify-between gap-2">
                    <span className="text-xs font-bold text-[#315E91] uppercase">
                      {j.court || 'Supreme Court of India'}
                    </span>
                    <Badge
                      variant={j.classification === 'overruled' ? 'danger' : 'success'}
                      size="sm"
                    >
                      {(j.classification || 'binding').toUpperCase()}
                    </Badge>
                  </div>

                  <h4 className="text-base font-bold text-[#14243A] leading-snug">
                    {j.caseName}
                  </h4>

                  <div className="flex flex-wrap items-center gap-2 text-xs font-mono text-slate-500">
                    {j.neutralCitation && <span>{j.neutralCitation}</span>}
                    {j.neutralCitation && j.officialCitation && <span>&bull;</span>}
                    {j.officialCitation && <span>{j.officialCitation}</span>}
                    {j.judgmentDate && (
                      <>
                        <span>&bull;</span>
                        <span className="font-sans">
                          {new Date(j.judgmentDate).getFullYear()}
                        </span>
                      </>
                    )}
                  </div>

                  {j.ratioDecidendi && (
                    <div className="text-xs text-slate-600 line-clamp-3 bg-slate-50 p-2.5 rounded-lg border border-slate-100 leading-relaxed">
                      <strong className="text-slate-800">Ratio: </strong>
                      {j.ratioDecidendi}
                    </div>
                  )}

                  {/* Statutory Provisions tags */}
                  {j.statutoryProvisions && j.statutoryProvisions.length > 0 && (
                    <div className="flex flex-wrap gap-1 pt-1">
                      {j.statutoryProvisions.slice(0, 3).map((st, sIdx) => (
                        <span
                          key={sIdx}
                          className="text-[10px] px-2 py-0.5 rounded bg-slate-100 text-slate-700 font-mono"
                        >
                          {st}
                        </span>
                      ))}
                      {j.statutoryProvisions.length > 3 && (
                        <span className="text-[10px] text-slate-400 self-center">
                          +{j.statutoryProvisions.length - 3} more
                        </span>
                      )}
                    </div>
                  )}
                </div>

                {/* Card Action Footer */}
                <div className="pt-3 border-t border-slate-100 flex items-center justify-between gap-2">
                  <button
                    type="button"
                    onClick={() => onOpenJudgmentDetail && onOpenJudgmentDetail(j)}
                    className="text-xs font-semibold text-[#315E91] hover:text-[#14243A] flex items-center gap-1 cursor-pointer"
                  >
                    <span>View Headnote</span>
                    <ChevronRight className="w-3.5 h-3.5" />
                  </button>

                  {onOpenSaveToCase && (
                    <Button
                      variant="secondary"
                      size="xs"
                      onClick={() => onOpenSaveToCase(j)}
                      className="flex items-center gap-1.5"
                    >
                      <BookmarkPlus className="w-3.5 h-3.5" />
                      <span>Attach to Case</span>
                    </Button>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}