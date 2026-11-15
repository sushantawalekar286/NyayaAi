import React, { useState, useEffect } from 'react';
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
  Sparkles,
  GitCompare,
  Link as LinkIcon,
  AlertTriangle,
  Gavel,
  ShieldAlert,
} from 'lucide-react';
import PageHeader from '../../components/common/PageHeader';
import SearchBar from '../../components/common/SearchBar';
import Button from '../../components/common/Button';
import Badge from '../../components/common/Badge';
import Modal from '../../components/common/Modal';
import CitationCard from '../../components/common/CitationCard';
import EmptyState from '../../components/common/EmptyState';
import LoadingSpinner from '../../components/common/LoadingSpinner';
import {
  searchJudgments,
  getJudgmentById,
  searchJudgmentsSemantic,
  findPrecedents,
  compareJudgments,
  getJudgmentsByStatute,
} from '../../services/judgment.service';

export default function ResearchPage() {
  const [activeTab, setActiveTab] = useState('search'); // 'search' | 'precedent-finder' | 'comparison' | 'statute-linker'

  // --- Search Tab State ---
  const [judgments, setJudgments] = useState([]);
  const [loadingJudgments, setLoadingJudgments] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const [searchMode, setSearchMode] = useState('lexical'); // 'lexical' | 'semantic'
  const [selectedCourt, setSelectedCourt] = useState('All');
  const [selectedClassification, setSelectedClassification] = useState('All');
  const [selectedJudgment, setSelectedJudgment] = useState(null);
  const [modalLoading, setModalLoading] = useState(false);
  const [filterDrawerOpen, setFilterDrawerOpen] = useState(false);
  const [copiedCitation, setCopiedCitation] = useState(false);
  const [retrievalMeta, setRetrievalMeta] = useState(null);

  // --- Precedent Finder Tab State ---
  const [legalIssueInput, setLegalIssueInput] = useState('');
  const [precedentsResult, setPrecedentsResult] = useState(null);
  const [loadingPrecedents, setLoadingPrecedents] = useState(false);

  // --- Comparison Tab State ---
  const [compareJ1Id, setCompareJ1Id] = useState('');
  const [compareJ2Id, setCompareJ2Id] = useState('');
  const [comparisonResult, setComparisonResult] = useState(null);
  const [loadingComparison, setLoadingComparison] = useState(false);

  // --- Statute Linker Tab State ---
  const [selectedAct, setSelectedAct] = useState('BNSS 2023');
  const [selectedSection, setSelectedSection] = useState('35');
  const [statuteLinkResult, setStatuteLinkResult] = useState(null);
  const [loadingStatuteLink, setLoadingStatuteLink] = useState(false);

  const courts = [
    'All',
    'Supreme Court of India',
    'High Court of Delhi',
    'High Court of Bombay',
    'High Court of Karnataka',
  ];

  const classifications = [
    { label: 'All Precedents', value: 'All' },
    { label: 'Binding Precedent', value: 'binding' },
    { label: 'Overruled Precedent', value: 'overruled' },
    { label: 'Persuasive Precedent', value: 'persuasive' },
  ];

  // Fetch judgments on mount and filter changes
  useEffect(() => {
    fetchJudgmentsList();
  }, [selectedCourt, selectedClassification]);

  const fetchJudgmentsList = async () => {
    setLoadingJudgments(true);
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

        const data = await searchJudgments(params);
        setJudgments(data.judgments || []);
        setRetrievalMeta(null);
      }
    } catch (err) {
      console.error('Failed to fetch judgments:', err);
    } finally {
      setLoadingJudgments(false);
    }
  };

  const handleSearchSubmit = (e) => {
    if (e) e.preventDefault();
    fetchJudgmentsList();
  };

  const handleOpenJudgment = async (j) => {
    const jId = j._id || j.id || j.judgmentId;
    if (!jId) {
      setSelectedJudgment(j);
      return;
    }
    setModalLoading(true);
    setSelectedJudgment(j); // Initial quick preview
    try {
      const fullDoc = await getJudgmentById(jId);
      setSelectedJudgment(fullDoc);
    } catch (err) {
      console.warn('Could not fetch full judgment, using preview:', err);
    } finally {
      setModalLoading(false);
    }
  };

  const handlePrecedentFinder = async (e) => {
    if (e) e.preventDefault();
    if (!legalIssueInput.trim()) return;

    setLoadingPrecedents(true);
    try {
      const res = await findPrecedents({
        legalIssue: legalIssueInput.trim(),
        maxResults: 5,
      });
      setPrecedentsResult(res);
    } catch (err) {
      console.error('Precedent finder failed:', err);
    } finally {
      setLoadingPrecedents(false);
    }
  };

  const handleCompareSubmit = async (e) => {
    if (e) e.preventDefault();
    if (!compareJ1Id || !compareJ2Id) return;

    setLoadingComparison(true);
    try {
      const res = await compareJudgments({
        judgmentId1: compareJ1Id,
        judgmentId2: compareJ2Id,
      });
      setComparisonResult(res.comparisonMatrix);
    } catch (err) {
      console.error('Judgment comparison failed:', err);
    } finally {
      setLoadingComparison(false);
    }
  };

  const handleStatuteLinkSubmit = async (e) => {
    if (e) e.preventDefault();
    if (!selectedAct || !selectedSection) return;

    setLoadingStatuteLink(true);
    try {
      const res = await getJudgmentsByStatute({
        act: selectedAct,
        section: selectedSection,
      });
      setStatuteLinkResult(res);
    } catch (err) {
      console.error('Statute linkage failed:', err);
    } finally {
      setLoadingStatuteLink(false);
    }
  };

  const handleCopyModalCitation = () => {
    if (!selectedJudgment) return;
    const cit = selectedJudgment.neutralCitation || selectedJudgment.officialCitation || '';
    navigator.clipboard.writeText(`${selectedJudgment.caseName}, ${cit}`);
    setCopiedCitation(true);
    setTimeout(() => setCopiedCitation(false), 2000);
  };

  return (
    <div className="space-y-6 animate-in fade-in duration-200">
      <PageHeader
        title="Case Law Research & Precedent Analysis"
        subtitle="Search authoritative ratio decidendi, analyze judicial decisions, and discover binding precedents with temporal statutory tracking."
        badge={
          <Badge variant="primary" size="sm">
            Phase 7 Precedent Engine
          </Badge>
        }
        breadcrumbs={[{ label: 'Case Law & Precedents' }]}
        actions={
          <div className="flex items-center gap-2">
            <span className="text-xs text-slate-500 font-mono">
              Indexed: Supreme Court &bull; High Courts &bull; INSC &bull; SCC
            </span>
          </div>
        }
      />

      {/* Tabs Bar */}
      <div className="flex border-b border-slate-200 gap-1 bg-white p-1 rounded-xl shadow-2xs">
        <button
          type="button"
          onClick={() => setActiveTab('search')}
          className={`flex items-center gap-2 px-4 py-2.5 text-xs font-bold rounded-lg transition-all cursor-pointer ${
            activeTab === 'search'
              ? 'bg-[#14243A] text-white shadow-xs'
              : 'text-slate-600 hover:text-slate-900 hover:bg-slate-100'
          }`}
        >
          <Search className="w-4 h-4" />
          <span>Judgment Search</span>
        </button>

        <button
          type="button"
          onClick={() => setActiveTab('precedent-finder')}
          className={`flex items-center gap-2 px-4 py-2.5 text-xs font-bold rounded-lg transition-all cursor-pointer ${
            activeTab === 'precedent-finder'
              ? 'bg-[#14243A] text-white shadow-xs'
              : 'text-slate-600 hover:text-slate-900 hover:bg-slate-100'
          }`}
        >
          <Sparkles className="w-4 h-4 text-[#C49A52]" />
          <span>Precedent Finder</span>
        </button>

        <button
          type="button"
          onClick={() => {
            setActiveTab('comparison');
            if (judgments.length >= 2 && !compareJ1Id) {
              setCompareJ1Id(judgments[0]._id || judgments[0].id);
              setCompareJ2Id(judgments[1]._id || judgments[1].id);
            }
          }}
          className={`flex items-center gap-2 px-4 py-2.5 text-xs font-bold rounded-lg transition-all cursor-pointer ${
            activeTab === 'comparison'
              ? 'bg-[#14243A] text-white shadow-xs'
              : 'text-slate-600 hover:text-slate-900 hover:bg-slate-100'
          }`}
        >
          <GitCompare className="w-4 h-4" />
          <span>Judgment Comparison</span>
        </button>

        <button
          type="button"
          onClick={() => {
            setActiveTab('statute-linker');
            if (!statuteLinkResult) handleStatuteLinkSubmit();
          }}
          className={`flex items-center gap-2 px-4 py-2.5 text-xs font-bold rounded-lg transition-all cursor-pointer ${
            activeTab === 'statute-linker'
              ? 'bg-[#14243A] text-white shadow-xs'
              : 'text-slate-600 hover:text-slate-900 hover:bg-slate-100'
          }`}
        >
          <LinkIcon className="w-4 h-4" />
          <span>Statute-to-Case Linkage</span>
        </button>
      </div>

      {/* ======================================================== */}
      {/* TAB 1: JUDGMENT SEARCH                                    */}
      {/* ======================================================== */}
      {activeTab === 'search' && (
        <div className="space-y-4">
          {/* Search Controls */}
          <div className="p-4 rounded-2xl bg-white border border-slate-200/90 shadow-2xs space-y-3">
            <form onSubmit={handleSearchSubmit} className="flex flex-col sm:flex-row items-center gap-3">
              <div className="flex-1 w-full">
                <SearchBar
                  value={searchQuery}
                  onChange={setSearchQuery}
                  onClear={() => {
                    setSearchQuery('');
                    setTimeout(fetchJudgmentsList, 50);
                  }}
                  placeholder="Search case name (Puttaswamy), citation (2017 INSC 644), or legal topic..."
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

              {/* Filter Button */}
              <button
                type="button"
                onClick={() => setFilterDrawerOpen(!filterDrawerOpen)}
                className={`flex items-center gap-2 px-4 py-3 rounded-xl border text-xs font-semibold transition-colors cursor-pointer shrink-0 ${
                  selectedCourt !== 'All' || selectedClassification !== 'All'
                    ? 'bg-[#14243A] text-white border-[#14243A]'
                    : 'bg-white text-slate-700 border-slate-300 hover:bg-slate-50'
                }`}
              >
                <SlidersHorizontal className="w-4 h-4" />
                <span>Filters</span>
                {(selectedCourt !== 'All' || selectedClassification !== 'All') && (
                  <span className="w-2 h-2 rounded-full bg-[#C49A52]" />
                )}
              </button>
            </form>

            {/* Filter Drawer */}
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
                    Precedent Status:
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

                <div className="flex items-end">
                  <button
                    type="button"
                    onClick={() => {
                      setSelectedCourt('All');
                      setSelectedClassification('All');
                      setSearchQuery('');
                      setSearchMode('lexical');
                    }}
                    className="text-xs text-rose-600 hover:underline font-semibold py-2 cursor-pointer"
                  >
                    Reset All Filters
                  </button>
                </div>
              </div>
            )}
          </div>

          {/* Retrieval Status Notice if in Semantic Mode */}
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

          {/* Results Grid */}
          {loadingJudgments ? (
            <div className="py-12 flex justify-center">
              <LoadingSpinner size="lg" label="Retrieving judicial corpus..." />
            </div>
          ) : judgments.length === 0 ? (
            <EmptyState
              title="No judgments match your filter criteria"
              description="Try broadening your search term or setting Precedent Status to 'All Precedents'."
              actionLabel="Reset Search"
              onAction={() => {
                setSearchQuery('');
                setSelectedCourt('All');
                setSelectedClassification('All');
                fetchJudgmentsList();
              }}
            />
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              {judgments.map((j) => (
                <CitationCard
                  key={j._id || j.id || j.chunkId}
                  judgment={j}
                  onViewDetails={() => handleOpenJudgment(j)}
                />
              ))}
            </div>
          )}
        </div>
      )}

      {/* ======================================================== */}
      {/* TAB 2: PRECEDENT FINDER                                   */}
      {/* ======================================================== */}
      {activeTab === 'precedent-finder' && (
        <div className="space-y-6">
          <div className="p-6 rounded-2xl bg-white border border-slate-200/90 shadow-2xs space-y-4">
            <div>
              <h3 className="text-base font-bold text-[#14243A] flex items-center gap-2">
                <Sparkles className="w-5 h-5 text-[#C49A52]" />
                <span>AI Precedent Finder & Authority Synthesis</span>
              </h3>
              <p className="text-xs text-slate-600 mt-1">
                Describe a legal question, factual dispute, or controversy to find governing Indian precedents with source-grounded ratio decidendi.
              </p>
            </div>

            <form onSubmit={handlePrecedentFinder} className="space-y-3">
              <textarea
                value={legalIssueInput}
                onChange={(e) => setLegalIssueInput(e.target.value)}
                placeholder="Example: Mandatory compliance with Section 41A CrPC / Section 35 BNSS notice prior to arrest, and conditions under which bail must be granted."
                rows={3}
                className="w-full text-xs rounded-xl border border-slate-300 p-3 text-slate-800 focus:outline-none focus:border-[#315E91] resize-none"
              />

              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex gap-2 text-xs">
                  <button
                    type="button"
                    onClick={() => setLegalIssueInput('Bail guidelines for offenses punishable up to 7 years and compliance with Section 41A notice')}
                    className="px-2.5 py-1 rounded-md bg-slate-100 hover:bg-slate-200 text-slate-700 cursor-pointer text-[11px]"
                  >
                    Bail & Arrest Notice
                  </button>
                  <button
                    type="button"
                    onClick={() => setLegalIssueInput('Right to privacy under Article 21 and the three-fold proportionality test')}
                    className="px-2.5 py-1 rounded-md bg-slate-100 hover:bg-slate-200 text-slate-700 cursor-pointer text-[11px]"
                  >
                    Right to Privacy
                  </button>
                  <button
                    type="button"
                    onClick={() => setLegalIssueInput('Custodial torture and mandatory memo of arrest guidelines under Article 21')}
                    className="px-2.5 py-1 rounded-md bg-slate-100 hover:bg-slate-200 text-slate-700 cursor-pointer text-[11px]"
                  >
                    Custodial Guidelines
                  </button>
                </div>

                <Button
                  type="submit"
                  variant="primary"
                  size="sm"
                  disabled={loadingPrecedents || !legalIssueInput.trim()}
                >
                  {loadingPrecedents ? 'Synthesizing...' : 'Discover Precedents'}
                </Button>
              </div>
            </form>
          </div>

          {loadingPrecedents && (
            <div className="py-12 flex justify-center">
              <LoadingSpinner size="lg" label="Searching judicial rulings and classifying authority..." />
            </div>
          )}

          {precedentsResult && (
            <div className="space-y-4 animate-in fade-in">
              <div className="flex items-center justify-between text-xs text-slate-500">
                <span>
                  Found <strong className="text-slate-800">{precedentsResult.totalPrecedentsFound}</strong> authoritative precedents for controversy
                </span>
                <span className="text-[11px] font-mono bg-slate-100 px-2 py-0.5 rounded">
                  Mode: {precedentsResult.retrievalMode}
                </span>
              </div>

              <div className="space-y-4">
                {precedentsResult.precedents.map((p, idx) => (
                  <div
                    key={idx}
                    className="p-5 rounded-2xl bg-white border border-slate-200/90 shadow-2xs space-y-3"
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div>
                        <div className="flex items-center gap-2 mb-1">
                          <span className="text-xs font-bold text-[#315E91] uppercase">
                            {p.court}
                          </span>
                          <span>&bull;</span>
                          <span className="text-xs font-mono text-slate-500">{p.citation}</span>
                        </div>
                        <h4 className="text-base font-bold text-[#14243A]">{p.caseName}</h4>
                      </div>

                      <Badge
                        variant={p.classification === 'overruled' ? 'danger' : 'success'}
                        size="sm"
                      >
                        {p.classification.toUpperCase()}
                      </Badge>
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
      )}

      {/* ======================================================== */}
      {/* TAB 3: JUDGMENT COMPARISON MATRIX                         */}
      {/* ======================================================== */}
      {activeTab === 'comparison' && (
        <div className="space-y-6">
          <div className="p-6 rounded-2xl bg-white border border-slate-200/90 shadow-2xs space-y-4">
            <div>
              <h3 className="text-base font-bold text-[#14243A] flex items-center gap-2">
                <GitCompare className="w-5 h-5 text-[#315E91]" />
                <span>Side-by-Side Precedent Authority Comparison</span>
              </h3>
              <p className="text-xs text-slate-600 mt-1">
                Compare two judicial rulings to evaluate bench strength, doctrine of precedent (Article 141), and identify whether one judgment has been overruled or distinguished.
              </p>
            </div>

            <form onSubmit={handleCompareSubmit} className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label className="block text-[11px] font-bold uppercase tracking-wider text-slate-500 mb-1">
                  Primary Judgment:
                </label>
                <select
                  value={compareJ1Id}
                  onChange={(e) => setCompareJ1Id(e.target.value)}
                  className="w-full text-xs rounded-lg border border-slate-300 bg-white p-2.5 text-slate-800 focus:outline-none focus:border-[#315E91]"
                >
                  <option value="">Select Judgment 1</option>
                  {judgments.map((j) => (
                    <option key={j._id || j.id} value={j._id || j.id}>
                      {j.caseName} [{j.neutralCitation || j.officialCitation}]
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="block text-[11px] font-bold uppercase tracking-wider text-slate-500 mb-1">
                  Comparative Judgment:
                </label>
                <select
                  value={compareJ2Id}
                  onChange={(e) => setCompareJ2Id(e.target.value)}
                  className="w-full text-xs rounded-lg border border-slate-300 bg-white p-2.5 text-slate-800 focus:outline-none focus:border-[#315E91]"
                >
                  <option value="">Select Judgment 2</option>
                  {judgments.map((j) => (
                    <option key={j._id || j.id} value={j._id || j.id}>
                      {j.caseName} [{j.neutralCitation || j.officialCitation}]
                    </option>
                  ))}
                </select>
              </div>

              <div className="sm:col-span-2 flex justify-end">
                <Button
                  type="submit"
                  variant="primary"
                  size="sm"
                  disabled={loadingComparison || !compareJ1Id || !compareJ2Id}
                >
                  {loadingComparison ? 'Comparing...' : 'Generate Precedent Comparison'}
                </Button>
              </div>
            </form>
          </div>

          {loadingComparison && (
            <div className="py-12 flex justify-center">
              <LoadingSpinner size="lg" label="Analyzing judicial hierarchy and precedent treatment..." />
            </div>
          )}

          {comparisonResult && (
            <div className="space-y-6 animate-in fade-in">
              {/* Hierarchy Banner */}
              <div className="p-4 rounded-xl bg-amber-50 border border-amber-200/80 flex items-start gap-3">
                <Gavel className="w-5 h-5 text-[#C49A52] shrink-0 mt-0.5" />
                <div className="text-xs space-y-1">
                  <strong className="text-slate-900 block font-bold text-sm">
                    Precedent Hierarchy Assessment (Article 141):
                  </strong>
                  <p className="text-slate-800 leading-relaxed">
                    {comparisonResult.comparativeAnalysis.hierarchyEffect}
                  </p>
                  <p className="text-slate-600 font-mono text-[11px]">
                    Governing Rule: {comparisonResult.comparativeAnalysis.governingAuthority}
                  </p>
                </div>
              </div>

              {/* Side-by-Side Matrix */}
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                {/* Column 1 */}
                <div className="p-5 rounded-2xl bg-white border border-slate-200 shadow-2xs space-y-4">
                  <div className="flex items-center justify-between">
                    <Badge variant="primary" size="sm">Judgment 1</Badge>
                    <Badge
                      variant={comparisonResult.judgment1.status === 'overruled' ? 'danger' : 'success'}
                      size="sm"
                    >
                      {comparisonResult.judgment1.status.toUpperCase()}
                    </Badge>
                  </div>
                  <div>
                    <h4 className="text-base font-bold text-[#14243A]">
                      {comparisonResult.judgment1.caseName}
                    </h4>
                    <p className="text-xs font-mono text-slate-500 mt-0.5">
                      {comparisonResult.judgment1.neutralCitation || comparisonResult.judgment1.officialCitation}
                    </p>
                  </div>

                  <div className="text-xs space-y-2">
                    <div className="flex justify-between py-1 border-b border-slate-100">
                      <span className="text-slate-500">Bench Strength:</span>
                      <strong className="text-slate-800">{comparisonResult.judgment1.benchStrength} Judges</strong>
                    </div>
                    <div className="flex justify-between py-1 border-b border-slate-100">
                      <span className="text-slate-500">Court:</span>
                      <strong className="text-slate-800">{comparisonResult.judgment1.court}</strong>
                    </div>
                  </div>

                  <div>
                    <strong className="text-xs text-slate-700 block mb-1">Ratio Decidendi:</strong>
                    <p className="text-xs text-slate-600 bg-slate-50 p-3 rounded-lg border border-slate-200 leading-relaxed">
                      {comparisonResult.judgment1.ratioDecidendi}
                    </p>
                  </div>
                </div>

                {/* Column 2 */}
                <div className="p-5 rounded-2xl bg-white border border-slate-200 shadow-2xs space-y-4">
                  <div className="flex items-center justify-between">
                    <Badge variant="secondary" size="sm">Judgment 2</Badge>
                    <Badge
                      variant={comparisonResult.judgment2.status === 'overruled' ? 'danger' : 'success'}
                      size="sm"
                    >
                      {comparisonResult.judgment2.status.toUpperCase()}
                    </Badge>
                  </div>
                  <div>
                    <h4 className="text-base font-bold text-[#14243A]">
                      {comparisonResult.judgment2.caseName}
                    </h4>
                    <p className="text-xs font-mono text-slate-500 mt-0.5">
                      {comparisonResult.judgment2.neutralCitation || comparisonResult.judgment2.officialCitation}
                    </p>
                  </div>

                  <div className="text-xs space-y-2">
                    <div className="flex justify-between py-1 border-b border-slate-100">
                      <span className="text-slate-500">Bench Strength:</span>
                      <strong className="text-slate-800">{comparisonResult.judgment2.benchStrength} Judges</strong>
                    </div>
                    <div className="flex justify-between py-1 border-b border-slate-100">
                      <span className="text-slate-500">Court:</span>
                      <strong className="text-slate-800">{comparisonResult.judgment2.court}</strong>
                    </div>
                  </div>

                  <div>
                    <strong className="text-xs text-slate-700 block mb-1">Ratio Decidendi:</strong>
                    <p className="text-xs text-slate-600 bg-slate-50 p-3 rounded-lg border border-slate-200 leading-relaxed">
                      {comparisonResult.judgment2.ratioDecidendi}
                    </p>
                  </div>
                </div>
              </div>
            </div>
          )}
        </div>
      )}

      {/* ======================================================== */}
      {/* TAB 4: STATUTE-TO-CASE LINKAGE                            */}
      {/* ======================================================== */}
      {activeTab === 'statute-linker' && (
        <div className="space-y-6">
          <div className="p-6 rounded-2xl bg-white border border-slate-200/90 shadow-2xs space-y-4">
            <div>
              <h3 className="text-base font-bold text-[#14243A] flex items-center gap-2">
                <LinkIcon className="w-5 h-5 text-[#315E91]" />
                <span>Statute-to-Case Linkage & Predecessor Code Continuity</span>
              </h3>
              <p className="text-xs text-slate-600 mt-1">
                Link new statutory provisions (BNS 2023, BNSS 2023, BSA 2023) directly to established judicial authorities while maintaining temporal distinction from colonial codes (IPC, CrPC, IEA).
              </p>
            </div>

            <form onSubmit={handleStatuteLinkSubmit} className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <div>
                <label className="block text-[11px] font-bold uppercase tracking-wider text-slate-500 mb-1">
                  Act / Code:
                </label>
                <select
                  value={selectedAct}
                  onChange={(e) => setSelectedAct(e.target.value)}
                  className="w-full text-xs rounded-lg border border-slate-300 bg-white p-2.5 text-slate-800 focus:outline-none focus:border-[#315E91]"
                >
                  <option value="BNSS 2023">BNSS 2023 (Bharatiya Nagarik Suraksha Sanhita)</option>
                  <option value="BNS 2023">BNS 2023 (Bharatiya Nyaya Sanhita)</option>
                  <option value="BSA 2023">BSA 2023 (Bharatiya Sakshya Adhiniyam)</option>
                  <option value="Constitution of India">Constitution of India</option>
                  <option value="CrPC 1973">CrPC 1973 (Historical Code)</option>
                  <option value="IPC 1860">IPC 1860 (Historical Code)</option>
                </select>
              </div>

              <div>
                <label className="block text-[11px] font-bold uppercase tracking-wider text-slate-500 mb-1">
                  Section / Article Number:
                </label>
                <input
                  type="text"
                  value={selectedSection}
                  onChange={(e) => setSelectedSection(e.target.value)}
                  placeholder="e.g. 35, 103, 21, 482"
                  className="w-full text-xs rounded-lg border border-slate-300 bg-white p-2.5 text-slate-800 focus:outline-none focus:border-[#315E91]"
                />
              </div>

              <div className="flex items-end">
                <Button
                  type="submit"
                  variant="primary"
                  size="sm"
                  className="w-full"
                  disabled={loadingStatuteLink || !selectedSection.trim()}
                >
                  {loadingStatuteLink ? 'Resolving...' : 'Find Precedents for Statute'}
                </Button>
              </div>
            </form>
          </div>

          {loadingStatuteLink && (
            <div className="py-12 flex justify-center">
              <LoadingSpinner size="lg" label="Linking statutory provisions and historical cross-mappings..." />
            </div>
          )}

          {statuteLinkResult && (
            <div className="space-y-4 animate-in fade-in">
              {/* Historical Continuity Notice */}
              {statuteLinkResult.targetStatute.historicalEquivalent && (
                <div className="p-4 rounded-xl bg-slate-50 border border-slate-200 flex items-start gap-3">
                  <Info className="w-5 h-5 text-[#315E91] shrink-0 mt-0.5" />
                  <div className="text-xs space-y-1">
                    <strong className="text-slate-900 block font-bold">
                      Statutory Continuity Cross-Mapping:
                    </strong>
                    <p className="text-slate-700">
                      <strong>{statuteLinkResult.targetStatute.act} Section {statuteLinkResult.targetStatute.section}</strong>{' '}
                      corresponds historically to{' '}
                      <span className="font-mono bg-white px-2 py-0.5 rounded border border-slate-200">
                        {statuteLinkResult.targetStatute.historicalEquivalent}
                      </span>.
                    </p>
                    <p className="text-slate-500 text-[11px]">
                      Under established Indian jurisprudence, authoritative interpretations of predecessor statutory provisions remain valid and binding unless superseded by explicit legislative amendment.
                    </p>
                  </div>
                </div>
              )}

              {/* Linked Precedents List */}
              <div className="space-y-4">
                {statuteLinkResult.precedents.map((p, idx) => (
                  <div
                    key={idx}
                    className="p-5 rounded-2xl bg-white border border-slate-200/90 shadow-2xs space-y-3"
                  >
                    <div className="flex items-start justify-between">
                      <div>
                        <div className="flex items-center gap-2 mb-1">
                          <span className="text-xs font-bold text-[#315E91] uppercase">
                            {p.court}
                          </span>
                          <span>&bull;</span>
                          <span className="text-xs font-mono text-slate-500">
                            {p.neutralCitation || p.officialCitation}
                          </span>
                        </div>
                        <h4 className="text-base font-bold text-[#14243A]">{p.caseName}</h4>
                      </div>

                      <Badge variant="success" size="sm">
                        {p.classification.toUpperCase()}
                      </Badge>
                    </div>

                    <div className="p-3 rounded-lg bg-slate-50 border border-slate-200 text-xs text-slate-700">
                      <strong className="text-slate-900 block mb-0.5">Statutory Relationship:</strong>
                      <p>{p.relationship}</p>
                    </div>

                    <div className="text-xs text-slate-700">
                      <strong className="text-slate-900 block mb-1">Ratio Decidendi:</strong>
                      <p className="leading-relaxed bg-white p-3 rounded-lg border border-slate-200">
                        {p.ratioDecidendi}
                      </p>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
      )}

      {/* ======================================================== */}
      {/* COMPREHENSIVE JUDGMENT DETAIL MODAL                      */}
      {/* ======================================================== */}
      <Modal
        isOpen={Boolean(selectedJudgment)}
        onClose={() => setSelectedJudgment(null)}
        maxWidth="max-w-4xl"
        title={selectedJudgment?.caseName}
        subtitle={`${selectedJudgment?.neutralCitation || selectedJudgment?.officialCitation} • ${selectedJudgment?.court} • ${selectedJudgment?.judgmentDate ? new Date(selectedJudgment.judgmentDate).toLocaleDateString('en-IN', { year: 'numeric', month: 'short', day: 'numeric' }) : ''}`}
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
                <p className="text-xs text-slate-600 mt-1 font-mono">
                  {Array.isArray(selectedJudgment.benchMembers)
                    ? selectedJudgment.benchMembers.join(', ')
                    : selectedJudgment.bench}
                </p>
              </div>
            </div>

            {/* Facts */}
            {selectedJudgment.facts && (
              <div>
                <h4 className="text-xs uppercase font-bold text-slate-500 tracking-wider mb-1.5">
                  1. Case Overview & Facts
                </h4>
                <p className="text-xs text-slate-700 leading-relaxed bg-white p-3.5 rounded-xl border border-slate-200">
                  {selectedJudgment.facts}
                </p>
              </div>
            )}

            {/* Questions of Law */}
            {selectedJudgment.issues && selectedJudgment.issues.length > 0 && (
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
            )}

            {/* Court Reasoning */}
            {selectedJudgment.courtReasoning && (
              <div>
                <h4 className="text-xs uppercase font-bold text-slate-500 tracking-wider mb-1.5">
                  3. Court Reasoning & Intellectual Deliberations
                </h4>
                <p className="text-xs text-slate-700 leading-relaxed bg-white p-3.5 rounded-xl border border-slate-200">
                  {selectedJudgment.courtReasoning}
                </p>
              </div>
            )}

            {/* Ratio Decidendi */}
            {selectedJudgment.ratioDecidendi && (
              <div>
                <h4 className="text-xs uppercase font-bold text-emerald-700 tracking-wider mb-1.5 flex items-center gap-1.5">
                  <Gavel className="w-4 h-4" />
                  <span>4. Ratio Decidendi (Binding Legal Principle)</span>
                </h4>
                <div className="p-4 rounded-xl bg-emerald-50/60 border border-emerald-200/80 text-xs text-[#14243A] leading-relaxed">
                  {selectedJudgment.ratioDecidendi}
                </div>
              </div>
            )}

            {/* Precedents Cited */}
            {selectedJudgment.precedentsCited && selectedJudgment.precedentsCited.length > 0 && (
              <div>
                <h4 className="text-xs uppercase font-bold text-slate-500 tracking-wider mb-1.5">
                  5. Precedents Cited & Judicial Treatment
                </h4>
                <div className="space-y-2">
                  {selectedJudgment.precedentsCited.map((p, idx) => (
                    <div key={idx} className="p-3 rounded-lg bg-slate-50 border border-slate-200 text-xs flex items-start justify-between gap-3">
                      <div>
                        <strong className="text-slate-900">{p.caseName}</strong>
                        <span className="font-mono text-slate-500 ml-2">({p.citation})</span>
                        {p.relevanceNote && <p className="text-slate-600 mt-1">{p.relevanceNote}</p>}
                      </div>
                      <Badge
                        variant={p.treatment === 'overruled' ? 'danger' : 'secondary'}
                        size="sm"
                      >
                        {p.treatment.toUpperCase()}
                      </Badge>
                    </div>
                  ))}
                </div>
              </div>
            )}

            {/* Authoritative Paragraphs */}
            {selectedJudgment.authoritativeParagraphs && selectedJudgment.authoritativeParagraphs.length > 0 && (
              <div>
                <h4 className="text-xs uppercase font-bold text-slate-500 tracking-wider mb-1.5">
                  6. Authoritative Paragraphs
                </h4>
                <div className="space-y-2">
                  {selectedJudgment.authoritativeParagraphs.map((para, idx) => (
                    <div key={idx} className="p-3.5 rounded-xl bg-amber-50/50 border border-amber-200/70 text-xs text-slate-800 font-serif italic">
                      <span className="font-sans font-bold text-[#C49A52] mr-2">
                        [Paragraph {para.paraNumber}]
                      </span>
                      "{para.text}"
                    </div>
                  ))}
                </div>
              </div>
            )}

            {/* Provenance Footer */}
            <div className="pt-3 border-t border-slate-200 flex items-center justify-between text-xs text-slate-500">
              <span className="text-[11px] font-mono">
                Source Document: {selectedJudgment.sourceFile || 'Official Law Report'}
              </span>
              <span className="text-[11px] font-semibold text-emerald-700 bg-emerald-50 px-2 py-0.5 rounded border border-emerald-200">
                Judicially Verified Legal Record
              </span>
            </div>
          </div>
        )}
      </Modal>
    </div>
  );
}
