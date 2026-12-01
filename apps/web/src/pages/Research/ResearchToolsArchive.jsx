import React, { useState, useEffect } from 'react';
import {
  Search,
  BookOpen,
  Calendar,
  Scale,
  ExternalLink,
  Bookmark,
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
  Database,
  BookmarkPlus,
} from 'lucide-react';
import PageHeader from '../../components/common/PageHeader';
import Button from '../../components/common/Button';
import Badge from '../../components/common/Badge';
import LoadingSpinner from '../../components/common/LoadingSpinner';
import {
  searchJudgments,
  getJudgmentById,
  compareJudgments,
  getJudgmentsByStatute,
} from '../../services/judgment.service';

// Modular Phase 10 Components
import LegalResearchAssistantTab from './components/LegalResearchAssistantTab';
import JudgmentSearchTab from './components/JudgmentSearchTab';
import PrecedentAnalysisTab from './components/PrecedentAnalysisTab';
import JudgmentDetailModal from './components/JudgmentDetailModal';
import SaveToCaseModal from './components/SaveToCaseModal';
import SituationResearchTab from './components/SituationResearchTab';

export default function ResearchToolsArchive() {
  const [activeTab, setActiveTab] = useState('assistant'); // 'assistant' | 'situation' | 'search' | 'analysis' | 'comparison' | 'statute-linker'

  // Modals state
  const [selectedDetailJudgment, setSelectedDetailJudgment] = useState(null);
  const [detailModalOpen, setDetailModalOpen] = useState(false);
  const [selectedSaveJudgment, setSelectedSaveJudgment] = useState(null);
  const [saveModalOpen, setSaveModalOpen] = useState(false);

  // --- Comparison Tab State ---
  const [compareJ1Id, setCompareJ1Id] = useState('');
  const [compareJ2Id, setCompareJ2Id] = useState('');
  const [comparisonResult, setComparisonResult] = useState(null);
  const [loadingComparison, setLoadingComparison] = useState(false);
  const [corpusJudgments, setCorpusJudgments] = useState([]);

  // --- Statute Linker Tab State ---
  const [selectedAct, setSelectedAct] = useState('BNSS 2023');
  const [selectedSection, setSelectedSection] = useState('35');
  const [statuteLinkResult, setStatuteLinkResult] = useState(null);
  const [loadingStatuteLink, setLoadingStatuteLink] = useState(false);

  // Load benchmark judgments on mount for comparison options
  useEffect(() => {
    fetchCorpusForComparison();
  }, []);

  const fetchCorpusForComparison = async () => {
    try {
      const data = await searchJudgments({ limit: 50 });
      const list = data.judgments || [];
      setCorpusJudgments(list);
      if (list.length >= 2 && !compareJ1Id) {
        setCompareJ1Id(list[0]._id || list[0].id);
        setCompareJ2Id(list[1]._id || list[1].id);
      }
    } catch (err) {
      console.warn('Could not pre-load judgments for comparison:', err);
    }
  };

  const handleOpenDetail = async (j) => {
    const jId = j._id || j.id || j.judgmentId;
    if (!jId) {
      setSelectedDetailJudgment(j);
      setDetailModalOpen(true);
      return;
    }
    try {
      const fullDoc = await getJudgmentById(jId);
      setSelectedDetailJudgment(fullDoc);
    } catch (err) {
      console.warn('Could not fetch full judgment, using preview:', err);
      setSelectedDetailJudgment(j);
    }
    setDetailModalOpen(true);
  };

  const handleOpenSaveToCase = (j) => {
    setSelectedSaveJudgment(j);
    setSaveModalOpen(true);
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

  return (
    <div className="space-y-6 animate-in fade-in duration-200">
      <PageHeader
        title="Legal Research & Precedent Intelligence"
        subtitle="Search authoritative ratio decidendi, analyze judicial decisions, and discover binding precedents with temporal statutory tracking."
        badge={
          <Badge variant="primary" size="sm">
            Phase 10 Precedent Intelligence
          </Badge>
        }
        breadcrumbs={[{ label: 'Case Law & Precedents' }]}
        actions={
          <div className="flex items-center gap-2">
            <span className="text-xs text-slate-500 font-mono">
              Indexed: Supreme Court &bull; INSC &bull; SCC &bull; AIR
            </span>
          </div>
        }
      />

      {/* Mandatory Bar Council Legal Disclaimer Banner */}
      <div className="p-4 rounded-xl bg-amber-50/80 border border-amber-200/90 flex items-start gap-3 text-xs text-amber-950">
        <ShieldAlert className="w-5 h-5 text-[#C49A52] shrink-0 mt-0.5" />
        <div className="space-y-1">
          <div className="flex flex-wrap items-center gap-2">
            <strong className="font-bold">Indian Legal Disclaimer & Bar Council Advisory:</strong>
            <span className="bg-amber-100 text-[#C49A52] text-[10px] font-semibold px-2 py-0.5 rounded border border-amber-300">
              Assistive Drafting Tool
            </span>
          </div>
          <p className="leading-relaxed text-amber-900">
            AI-generated legal research, authority rankings, and statutory synthesis are strictly assistive in nature and do not constitute formal legal counsel or legal opinions. All statutory provisions, historical cross-mappings (BNS/BNSS/BSA vs. IPC/CrPC/IEA), and judicial precedents must be verified independently by an advocate enrolled with the Bar Council of India before submission in court pleadings.
          </p>
        </div>
      </div>

      {/* Benchmark Corpus Transparency Strip */}
      <div className="p-3 bg-slate-50 rounded-xl border border-slate-200 flex flex-wrap items-center justify-between gap-3 text-xs text-slate-700">
        <div className="flex items-center gap-2">
          <Database className="w-4 h-4 text-[#315E91] shrink-0" />
          <span>
            <strong>Benchmark Research Corpus: </strong>
            7 Central Acts (Constitution, BNS, BNSS, BSA, IPC, CrPC, IEA) &bull; 6 Landmark Supreme Court Judgments &bull; 0 High Court Judgments.
          </span>
        </div>
        <span className="text-[11px] font-medium text-slate-500 bg-white px-2.5 py-1 rounded-md border border-slate-200">
          Corpus Limitation Disclosed
        </span>
      </div>

      {/* Navigation Tabs Bar */}
      <div className="flex border-b border-slate-200 gap-1 bg-white p-1 rounded-xl shadow-2xs overflow-x-auto">
        <button
          type="button"
          onClick={() => setActiveTab('assistant')}
          className={`flex items-center gap-2 px-4 py-2.5 text-xs font-bold rounded-lg transition-all cursor-pointer whitespace-nowrap ${
            activeTab === 'assistant'
              ? 'bg-[#14243A] text-white shadow-xs'
              : 'text-slate-600 hover:text-slate-900 hover:bg-slate-100'
          }`}
        >
          <Sparkles className="w-4 h-4 text-[#C49A52]" />
          <span>Legal Research Assistant</span>
        </button>

        <button
          type="button"
          onClick={() => setActiveTab('situation')}
          className={`flex items-center gap-2 px-4 py-2.5 text-xs font-bold rounded-lg transition-all cursor-pointer whitespace-nowrap ${
            activeTab === 'situation'
              ? 'bg-[#14243A] text-white shadow-xs'
              : 'text-slate-600 hover:text-slate-900 hover:bg-slate-100'
          }`}
        >
          <Scale className="w-4 h-4 text-[#C49A52]" />
          <span>Situation Case Research</span>
        </button>

        <button
          type="button"
          onClick={() => setActiveTab('search')}
          className={`flex items-center gap-2 px-4 py-2.5 text-xs font-bold rounded-lg transition-all cursor-pointer whitespace-nowrap ${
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
          onClick={() => setActiveTab('analysis')}
          className={`flex items-center gap-2 px-4 py-2.5 text-xs font-bold rounded-lg transition-all cursor-pointer whitespace-nowrap ${
            activeTab === 'analysis'
              ? 'bg-[#14243A] text-white shadow-xs'
              : 'text-slate-600 hover:text-slate-900 hover:bg-slate-100'
          }`}
        >
          <Scale className="w-4 h-4 text-[#315E91]" />
          <span>Precedent Analysis & Treatment</span>
        </button>

        <button
          type="button"
          onClick={() => {
            setActiveTab('comparison');
            if (corpusJudgments.length >= 2 && !compareJ1Id) {
              setCompareJ1Id(corpusJudgments[0]._id || corpusJudgments[0].id);
              setCompareJ2Id(corpusJudgments[1]._id || corpusJudgments[1].id);
            }
          }}
          className={`flex items-center gap-2 px-4 py-2.5 text-xs font-bold rounded-lg transition-all cursor-pointer whitespace-nowrap ${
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
          className={`flex items-center gap-2 px-4 py-2.5 text-xs font-bold rounded-lg transition-all cursor-pointer whitespace-nowrap ${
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
      {/* TAB 1: AI LEGAL RESEARCH ASSISTANT                       */}
      {/* ======================================================== */}
      {activeTab === 'assistant' && (
        <LegalResearchAssistantTab
          onOpenJudgmentDetail={handleOpenDetail}
          onOpenSaveToCase={handleOpenSaveToCase}
        />
      )}

      {activeTab === 'situation' && <SituationResearchTab />}

      {/* ======================================================== */}
      {/* TAB 2: JUDGMENT SEARCH                                    */}
      {/* ======================================================== */}
      {activeTab === 'search' && (
        <JudgmentSearchTab
          onOpenJudgmentDetail={handleOpenDetail}
          onOpenSaveToCase={handleOpenSaveToCase}
        />
      )}

      {/* ======================================================== */}
      {/* TAB 3: PRECEDENT ANALYSIS & TREATMENT                    */}
      {/* ======================================================== */}
      {activeTab === 'analysis' && (
        <PrecedentAnalysisTab
          onOpenJudgmentDetail={handleOpenDetail}
          onOpenSaveToCase={handleOpenSaveToCase}
        />
      )}

      {/* ======================================================== */}
      {/* TAB 4: JUDGMENT COMPARISON MATRIX                         */}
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
                Compare two judicial rulings to evaluate bench strength, doctrine of precedent (Article 141), and determine whether one authority has been overruled or distinguished.
              </p>
            </div>

            <form onSubmit={handleCompareSubmit} className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label className="block text-[11px] font-bold uppercase tracking-wider text-slate-500 mb-1">
                  Primary Authority (Judgment 1):
                </label>
                <select
                  value={compareJ1Id}
                  onChange={(e) => setCompareJ1Id(e.target.value)}
                  className="w-full text-xs rounded-lg border border-slate-300 bg-white p-2.5 text-slate-800 focus:outline-none focus:border-[#315E91]"
                >
                  <option value="">Select Judgment 1</option>
                  {corpusJudgments.map((j) => (
                    <option key={j._id || j.id} value={j._id || j.id}>
                      {j.caseName} [{j.neutralCitation || j.officialCitation}]
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="block text-[11px] font-bold uppercase tracking-wider text-slate-500 mb-1">
                  Comparative Authority (Judgment 2):
                </label>
                <select
                  value={compareJ2Id}
                  onChange={(e) => setCompareJ2Id(e.target.value)}
                  className="w-full text-xs rounded-lg border border-slate-300 bg-white p-2.5 text-slate-800 focus:outline-none focus:border-[#315E91]"
                >
                  <option value="">Select Judgment 2</option>
                  {corpusJudgments.map((j) => (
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
      {/* TAB 5: STATUTE-TO-CASE LINKAGE                            */}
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
                      <strong>
                        {statuteLinkResult.targetStatute.act} Section {statuteLinkResult.targetStatute.section}
                      </strong>{' '}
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

                      <div className="flex items-center gap-2">
                        <Badge variant="success" size="sm">
                          {p.classification.toUpperCase()}
                        </Badge>
                        <Button
                          variant="secondary"
                          size="xs"
                          onClick={() => handleOpenSaveToCase(p)}
                          className="flex items-center gap-1"
                        >
                          <BookmarkPlus className="w-3.5 h-3.5" />
                          <span>Attach to Case</span>
                        </Button>
                      </div>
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
      {/* MODAL: COMPREHENSIVE JUDGMENT DETAIL & HEADNOTE          */}
      {/* ======================================================== */}
      {detailModalOpen && selectedDetailJudgment && (
        <JudgmentDetailModal
          isOpen={detailModalOpen}
          onClose={() => {
            setDetailModalOpen(false);
            setSelectedDetailJudgment(null);
          }}
          judgment={selectedDetailJudgment}
          onOpenSaveToCase={handleOpenSaveToCase}
        />
      )}

      {/* ======================================================== */}
      {/* MODAL: ATTACH PRECEDENT TO CASE DOSSIER                  */}
      {/* ======================================================== */}
      {saveModalOpen && selectedSaveJudgment && (
        <SaveToCaseModal
          isOpen={saveModalOpen}
          onClose={() => {
            setSaveModalOpen(false);
            setSelectedSaveJudgment(null);
          }}
          judgment={selectedSaveJudgment}
          onAttached={(prec) => {
            // Can show notification if needed
          }}
        />
      )}
    </div>
  );
}