import React, { useState, useEffect, useCallback } from 'react';
import {
  Briefcase,
  FileText,
  Calendar,
  Scale,
  FolderPlus,
  Clock,
  CheckCircle2,
  AlertCircle,
  ExternalLink,
  Plus,
  ShieldCheck,
  ChevronRight,
  Gavel,
  BookOpen,
  Filter,
  Users,
  Database,
  RefreshCw,
  Sparkles,
} from 'lucide-react';
import PageHeader from '../../components/common/PageHeader';
import Button from '../../components/common/Button';
import Card, { CardHeader, CardTitle, CardBody, CardFooter } from '../../components/common/Card';
import Badge from '../../components/common/Badge';
import Modal from '../../components/common/Modal';
import Tabs from '../../components/common/Tabs';
import { MOCK_CASES } from '../../data/mockData';
import { useAuth } from '../../features/auth/useAuth';
import caseService from '../../services/case.service';
import CaseIntelligenceTab from './components/CaseIntelligenceTab';
import CasePrecedentsTab from './components/CasePrecedentsTab';

export default function CaseWorkspacePage() {
  const { user, isAuthenticated } = useAuth();
  const [cases, setCases] = useState(MOCK_CASES);
  const [selectedCaseId, setSelectedCaseId] = useState(MOCK_CASES[0].id);
  const [activeTab, setActiveTab] = useState('timeline');
  const [isLoading, setIsLoading] = useState(false);
  const [isLiveDatabase, setIsLiveDatabase] = useState(false);

  // New Case Modal state
  const [newCaseModalOpen, setNewCaseModalOpen] = useState(false);
  const [newCaseTitle, setNewCaseTitle] = useState('');
  const [newCaseCourt, setNewCaseCourt] = useState('High Court of Delhi');
  const [newCaseType, setNewCaseType] = useState('Civil');
  const [newCaseClient, setNewCaseClient] = useState('');
  const [newCaseOpposing, setNewCaseOpposing] = useState('');
  const [newCaseDesc, setNewCaseDesc] = useState('');

  // Evidence Modal state
  const [evidenceModalOpen, setEvidenceModalOpen] = useState(false);
  const [exhibitTitle, setExhibitTitle] = useState('');
  const [exhibitCategory, setExhibitCategory] = useState('Primary');
  const [exhibitNumber, setExhibitNumber] = useState('');
  const [isBsaCertified, setIsBsaCertified] = useState(true);

  // Dynamic state for timeline & evidence of current case
  const [liveTimeline, setLiveTimeline] = useState(null);
  const [liveEvidence, setLiveEvidence] = useState(null);

  // Format database case to UI model
  const mapDbCaseToUi = (dbCase) => ({
    id: dbCase._id,
    _id: dbCase._id,
    refId: dbCase.caseRefNumber || `DL-${dbCase._id.slice(-6).toUpperCase()}`,
    title: dbCase.title,
    court: dbCase.court || 'Court of Record',
    status: dbCase.status || 'Active',
    nature: dbCase.caseType || 'Litigation',
    client: dbCase.client || 'Client Representation',
    opposingParty: dbCase.opposingParty || 'Opposite Party',
    nextHearing: dbCase.nextHearingDate
      ? new Date(dbCase.nextHearingDate).toLocaleDateString('en-IN', {
          day: '2-digit',
          month: 'short',
          year: 'numeric',
        })
      : 'Listing Pending',
    judge: dbCase.judge || 'Bench / Single Judge',
    description: dbCase.description || 'Matter pending before court.',
    timeline: [],
    evidence: [],
    precedents: [],
    isLive: true,
  });

  // Load cases from backend if authenticated
  const loadCases = useCallback(async () => {
    if (!isAuthenticated) return;
    try {
      setIsLoading(true);
      const res = await caseService.getCases();
      if (res?.data?.cases && res.data.cases.length > 0) {
        const formattedCases = res.data.cases.map(mapDbCaseToUi);
        setCases(formattedCases);
        setSelectedCaseId(formattedCases[0].id);
        setIsLiveDatabase(true);
      }
    } catch (err) {
      console.warn('Could not load live cases from backend; falling back to sample cases:', err);
      // Graceful fallback to mock data
      setCases(MOCK_CASES);
      setIsLiveDatabase(false);
    } finally {
      setIsLoading(false);
    }
  }, [isAuthenticated]);

  useEffect(() => {
    loadCases();
  }, [loadCases]);

  const selectedCase =
    cases.find((c) => c.id === selectedCaseId) || cases[0] || MOCK_CASES[0];

  // Fetch live timeline and evidence for selected case if it's a MongoDB record
  useEffect(() => {
    const fetchCaseDetails = async () => {
      if (!selectedCase?._id || !selectedCase?.isLive) {
        setLiveTimeline(null);
        setLiveEvidence(null);
        return;
      }
      try {
        const [timelineRes, evidenceRes] = await Promise.allSettled([
          caseService.getCaseTimeline(selectedCase._id),
          caseService.getCaseEvidence(selectedCase._id),
        ]);

        if (timelineRes.status === 'fulfilled' && timelineRes.value?.data?.timeline) {
          const formattedTimeline = timelineRes.value.data.timeline.map((item) => ({
            date: new Date(item.eventDate).toLocaleDateString('en-IN', {
              day: '2-digit',
              month: 'short',
              year: 'numeric',
            }),
            title: item.title,
            description: item.description,
            eventType: item.eventType,
          }));
          setLiveTimeline(formattedTimeline);
        }

        if (evidenceRes.status === 'fulfilled' && evidenceRes.value?.data?.evidence) {
          const formattedEvidence = evidenceRes.value.data.evidence.map((item) => ({
            id: item._id,
            title: item.exhibitNumber ? `[${item.exhibitNumber}] ${item.title}` : item.title,
            type: item.category,
            status: item.admissibilityStatus,
            isBsaCertified: item.isBsaCertified,
          }));
          setLiveEvidence(formattedEvidence);
        }
      } catch (err) {
        console.warn('Failed to fetch details for case:', err);
      }
    };

    fetchCaseDetails();
  }, [selectedCase]);

  // Handle case creation
  const handleCreateCase = async (e) => {
    e.preventDefault();
    if (!newCaseTitle.trim()) return;

    const casePayload = {
      title: newCaseTitle.trim(),
      court: newCaseCourt,
      caseType: newCaseType,
      caseRefNumber: `DL-HC-${new Date().getFullYear()}-${Math.floor(1000 + Math.random() * 9000)}`,
      client: newCaseClient.trim() || 'Client Representation',
      opposingParty: newCaseOpposing.trim() || 'Opposing Party',
      description: newCaseDesc.trim() || 'Litigation matter initialized in Case Workspace.',
      status: 'Filed',
    };

    if (isAuthenticated) {
      try {
        const res = await caseService.createCase(casePayload);
        if (res?.data?.case) {
          const created = mapDbCaseToUi(res.data.case);
          setCases([created, ...cases]);
          setSelectedCaseId(created.id);
          setIsLiveDatabase(true);
          setNewCaseModalOpen(false);
          resetCaseForm();
          return;
        }
      } catch (err) {
        console.warn('Backend case creation failed; creating local mock case:', err);
      }
    }

    // Local fallback creation
    const fallbackCase = {
      id: `case_${Date.now()}`,
      refId: casePayload.caseRefNumber,
      title: casePayload.title,
      court: casePayload.court,
      status: 'Active',
      nature: casePayload.caseType,
      client: casePayload.client,
      opposingParty: casePayload.opposingParty,
      nextHearing: 'Listing Pending',
      judge: 'Single Judge Roster',
      description: casePayload.description,
      timeline: [
        {
          date: 'Today',
          title: 'Case Workspace Initialized',
          description: 'Matter folder opened with default evidentiary indexes.',
        },
      ],
      evidence: [
        {
          id: 'ev_new',
          title: 'Power of Attorney / Vakalatnama',
          type: 'Primary',
          status: 'Admissible',
        },
      ],
      precedents: [],
      isLive: false,
    };

    setCases([fallbackCase, ...cases]);
    setSelectedCaseId(fallbackCase.id);
    resetCaseForm();
    setNewCaseModalOpen(false);
  };

  const resetCaseForm = () => {
    setNewCaseTitle('');
    setNewCaseClient('');
    setNewCaseOpposing('');
    setNewCaseDesc('');
  };

  // Handle adding an exhibit
  const handleAddExhibit = async (e) => {
    e.preventDefault();
    if (!exhibitTitle.trim()) return;

    const payload = {
      title: exhibitTitle.trim(),
      category: exhibitCategory,
      exhibitNumber: exhibitNumber.trim() || `EX-${Date.now().toString().slice(-4)}`,
      isBsaCertified,
      admissibilityStatus: 'Pending Review',
    };

    if (selectedCase?._id && selectedCase?.isLive) {
      try {
        const res = await caseService.addEvidenceItem(selectedCase._id, payload);
        if (res?.data?.evidence) {
          const newItem = {
            id: res.data.evidence._id,
            title: `[${res.data.evidence.exhibitNumber}] ${res.data.evidence.title}`,
            type: res.data.evidence.category,
            status: res.data.evidence.admissibilityStatus,
            isBsaCertified: res.data.evidence.isBsaCertified,
          };
          setLiveEvidence((prev) => (prev ? [newItem, ...prev] : [newItem]));
          setEvidenceModalOpen(false);
          setExhibitTitle('');
          setExhibitNumber('');
          return;
        }
      } catch (err) {
        console.warn('Failed to add exhibit to live backend; falling back to local:', err);
      }
    }

    // Local fallback
    const localItem = {
      id: `ev_${Date.now()}`,
      title: `[${payload.exhibitNumber}] ${payload.title}`,
      type: payload.category,
      status: 'Admissible',
      isBsaCertified,
    };
    if (selectedCase) {
      selectedCase.evidence = selectedCase.evidence
        ? [localItem, ...selectedCase.evidence]
        : [localItem];
      setCases([...cases]);
    }
    setEvidenceModalOpen(false);
    setExhibitTitle('');
    setExhibitNumber('');
  };

  const activeTimeline = liveTimeline || selectedCase?.timeline || [];
  const activeEvidence = liveEvidence || selectedCase?.evidence || [];

  const tabs = [
    { id: 'intelligence', label: 'Case Intelligence', icon: Sparkles },
    { id: 'timeline', label: 'Procedural Timeline', icon: Clock, count: activeTimeline.length },
    { id: 'evidence', label: 'Evidence & Exhibits', icon: Scale, count: activeEvidence.length },
    { id: 'analysis', label: 'Merits & Strategy', icon: Gavel },
    { id: 'research', label: 'Precedents', icon: BookOpen, count: selectedCase?.precedents?.length || 0 },
  ];

  return (
    <div className="space-y-6 animate-in fade-in duration-200">
      <PageHeader
        title="Case Workspace & Matter Management"
        subtitle="Collaborative litigation dossier organizing pleadings, evidentiary timelines, and strategy for court appearances."
        breadcrumbs={[{ label: 'Case Workspace' }]}
        badge={
          isLiveDatabase ? (
            <Badge variant="success" size="sm" className="flex items-center gap-1.5">
              <Database className="w-3.5 h-3.5" />
              <span>MongoDB Connected</span>
            </Badge>
          ) : (
            <Badge variant="secondary" size="sm" className="flex items-center gap-1.5">
              <span>Sample Matters</span>
            </Badge>
          )
        }
        actions={
          <div className="flex items-center gap-2">
            {isAuthenticated && (
              <Button
                variant="outline"
                size="sm"
                icon={RefreshCw}
                onClick={loadCases}
                disabled={isLoading}
              >
                Refresh
              </Button>
            )}
            <Button
              variant="primary"
              size="sm"
              icon={Plus}
              onClick={() => setNewCaseModalOpen(true)}
            >
              Create New Case
            </Button>
          </div>
        }
      />

      {/* Case Selector Dropdown / Pills Bar */}
      <div className="p-4 rounded-2xl bg-white border border-slate-200/90 shadow-2xs flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4">
        <div className="flex items-center gap-3 overflow-x-auto w-full sm:w-auto pb-1 sm:pb-0">
          <span className="text-xs font-bold text-slate-400 uppercase tracking-wider shrink-0">
            Active Matter:
          </span>
          {cases.map((c) => (
            <button
              key={c.id}
              type="button"
              onClick={() => setSelectedCaseId(c.id)}
              className={`px-3 py-1.5 rounded-xl text-xs font-semibold whitespace-nowrap transition-all cursor-pointer flex items-center gap-1.5 ${
                c.id === selectedCaseId
                  ? 'bg-[#14243A] text-white shadow-xs'
                  : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
              }`}
            >
              <span>{c.refId}</span>
              {c.isLive && (
                <span className="w-1.5 h-1.5 rounded-full bg-emerald-400" title="Live Database Case" />
              )}
            </button>
          ))}
        </div>

        <div className="flex items-center gap-2 shrink-0">
          <Badge variant="gold" size="sm">
            Status: {selectedCase?.status || 'Active'}
          </Badge>
          <span className="text-xs text-slate-500 font-mono">
            Next Hearing: <strong className="text-slate-800">{selectedCase?.nextHearing || 'Listing Pending'}</strong>
          </span>
        </div>
      </div>

      {/* Case Overview Card */}
      <div className="p-6 rounded-2xl bg-white border border-slate-200/90 shadow-2xs space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-4">
          <div>
            <div className="flex items-center gap-2 mb-1">
              <span className="text-xs font-bold text-[#315E91] font-mono tracking-wide">
                {selectedCase?.refId}
              </span>
              <span>&bull;</span>
              <span className="text-xs font-semibold text-slate-500">{selectedCase?.court}</span>
              <span>&bull;</span>
              <Badge variant="primary" size="sm">
                {selectedCase?.nature || 'Civil'}
              </Badge>
            </div>
            <h2 className="text-xl sm:text-2xl font-black text-[#14243A] tracking-tight">
              {selectedCase?.title}
            </h2>
            <p className="text-xs sm:text-sm text-slate-600 mt-2 leading-relaxed max-w-3xl">
              {selectedCase?.description}
            </p>
          </div>

          <div className="p-4 rounded-xl bg-slate-50 border border-slate-200 text-xs space-y-1.5 shrink-0 min-w-[240px]">
            <div>
              <span className="text-slate-400 font-medium">Roster / Bench:</span>
              <p className="font-semibold text-slate-800">{selectedCase?.judge || 'Single Judge'}</p>
            </div>
            <div>
              <span className="text-slate-400 font-medium">Client:</span>
              <p className="font-semibold text-slate-800">{selectedCase?.client || 'N/A'}</p>
            </div>
            <div>
              <span className="text-slate-400 font-medium">Opposing Party:</span>
              <p className="font-semibold text-slate-800">{selectedCase?.opposingParty || 'N/A'}</p>
            </div>
          </div>
        </div>

        {/* Tabbed Navigation */}
        <div className="pt-2">
          <Tabs tabs={tabs} activeTab={activeTab} onChange={setActiveTab} />
        </div>
      </div>

      {/* Tab Contents */}
      <div>
        {activeTab === 'intelligence' && (
          <CaseIntelligenceTab
            caseId={selectedCase?._id}
            isLive={selectedCase?.isLive}
            onUpdateCase={loadCases}
          />
        )}

        {activeTab === 'timeline' && (
          <div className="space-y-4">
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-bold text-[#14243A]">Procedural Hearing History</h3>
              <span className="text-xs text-slate-400">
                {activeTimeline.length} Chronological Records
              </span>
            </div>

            {activeTimeline.length === 0 ? (
              <div className="p-8 text-center bg-white rounded-2xl border border-slate-200 text-slate-400 text-sm">
                No hearing milestones or court orders recorded for this matter yet.
              </div>
            ) : (
              <div className="relative pl-6 space-y-6 before:absolute before:left-2 before:top-2 before:bottom-2 before:w-0.5 before:bg-slate-200">
                {activeTimeline.map((step, idx) => (
                  <div key={idx} className="relative flex items-start gap-4">
                    <div className="absolute -left-6 top-1 w-4 h-4 rounded-full border-2 border-white bg-[#315E91] ring-4 ring-slate-100 shrink-0" />
                    <div className="p-4 rounded-xl bg-white border border-slate-200/90 shadow-2xs flex-1 space-y-1">
                      <div className="flex items-center justify-between">
                        <h4 className="text-sm font-bold text-[#14243A]">{step.title}</h4>
                        <span className="text-xs font-mono text-slate-400 font-semibold">{step.date}</span>
                      </div>
                      <p className="text-xs text-slate-600 leading-relaxed">{step.description}</p>
                      {step.eventType && (
                        <div className="pt-1">
                          <Badge variant="secondary" size="sm">
                            {step.eventType}
                          </Badge>
                        </div>
                      )}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        )}

        {activeTab === 'evidence' && (
          <div className="space-y-4">
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-bold text-[#14243A]">Exhibits & Evidence Index</h3>
              <Button
                variant="outline"
                size="sm"
                icon={Plus}
                onClick={() => setEvidenceModalOpen(true)}
              >
                Add Exhibit
              </Button>
            </div>

            {activeEvidence.length === 0 ? (
              <div className="p-8 text-center bg-white rounded-2xl border border-slate-200 text-slate-400 text-sm">
                No exhibits cataloged yet for this case. Click "Add Exhibit" to register one under BSA 2023.
              </div>
            ) : (
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                {activeEvidence.map((item) => (
                  <div
                    key={item.id}
                    className="p-4 rounded-xl bg-white border border-slate-200/90 shadow-2xs space-y-2"
                  >
                    <div className="flex items-center justify-between">
                      <Badge variant="primary" size="sm">
                        {item.type}
                      </Badge>
                      <Badge
                        variant={
                          typeof item.status === 'string' &&
                          (item.status.includes('Contested') || item.status.includes('Challenged'))
                            ? 'warning'
                            : 'success'
                        }
                        size="sm"
                      >
                        {item.status}
                      </Badge>
                    </div>
                    <h4 className="text-sm font-bold text-[#14243A]">{item.title}</h4>
                    <div className="pt-2 border-t border-slate-100 flex items-center justify-between text-[11px] text-slate-400">
                      <span>
                        {item.isBsaCertified !== false
                          ? 'Admissibility Verified under BSA 2023'
                          : 'BSA Certificate Pending'}
                      </span>
                      <button className="text-[#315E91] font-semibold hover:underline">
                        View Details
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        )}

        {activeTab === 'analysis' && (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
            <div className="p-5 rounded-2xl bg-white border border-slate-200 shadow-2xs space-y-3">
              <div className="flex items-center gap-2 text-emerald-700 font-bold text-sm">
                <CheckCircle2 className="w-4 h-4" />
                <span>Petitioner Core Strengths</span>
              </div>
              <ul className="space-y-2 text-xs text-slate-700">
                <li className="flex items-start gap-2">
                  <span className="text-emerald-500 font-bold">&bull;</span>
                  <span>Independent Engineer Interim certificates unequivocally certify handover delays of 14 months attributable to NHAI.</span>
                </li>
                <li className="flex items-start gap-2">
                  <span className="text-emerald-500 font-bold">&bull;</span>
                  <span>Arbitral tribunal committed patent illegality by disregarding Clause 12.3 (Suspension due to force majeure).</span>
                </li>
                <li className="flex items-start gap-2">
                  <span className="text-emerald-500 font-bold">&bull;</span>
                  <span>Section 34 limitation compliance verified with zero delay.</span>
                </li>
              </ul>
            </div>

            <div className="p-5 rounded-2xl bg-white border border-slate-200 shadow-2xs space-y-3">
              <div className="flex items-center gap-2 text-amber-700 font-bold text-sm">
                <AlertCircle className="w-4 h-4" />
                <span>Anticipated Opposing Arguments</span>
              </div>
              <ul className="space-y-2 text-xs text-slate-700">
                <li className="flex items-start gap-2">
                  <span className="text-amber-500 font-bold">&bull;</span>
                  <span>NHAI relies on Ssangyong Engineering to argue that court cannot re-evaluate factual evidence under Section 34.</span>
                </li>
                <li className="flex items-start gap-2">
                  <span className="text-amber-500 font-bold">&bull;</span>
                  <span>Preliminary objection on contractor's failure to give contemporaneous delay notices within 28 days under FIDIC terms.</span>
                </li>
              </ul>
            </div>
          </div>
        )}

        {activeTab === 'research' && (
          selectedCase?._id && selectedCase?.isLive ? (
            <CasePrecedentsTab
              caseId={selectedCase._id}
              caseDoc={selectedCase}
              isOwner={true}
              permissions={['view_documents', 'view_research', 'edit_strategy', 'manage_documents']}
              onRefresh={loadCases}
            />
          ) : (
            <div className="space-y-3">
              {(selectedCase?.precedents?.length ? selectedCase.precedents : []).map((p, idx) => (
                <div
                  key={idx}
                  className="p-4 rounded-xl bg-white border border-slate-200/90 shadow-2xs flex items-start justify-between gap-4"
                >
                  <div>
                    <h4 className="text-sm font-bold text-[#14243A]">{p.title}</h4>
                    <p className="text-xs text-slate-600 mt-1 leading-relaxed">
                      <strong className="text-slate-700">Ratio Decidendi:</strong> {p.principle}
                    </p>
                  </div>
                  <Badge variant="secondary" size="sm" className="shrink-0">
                    {p.citation}
                  </Badge>
                </div>
              ))}
              {(!selectedCase?.precedents || selectedCase.precedents.length === 0) && (
                <div className="p-8 text-center bg-white rounded-2xl border border-slate-200 text-slate-400 text-sm">
                  No legal precedents tagged to this case dossier yet.
                </div>
              )}
            </div>
          )
        )}
      </div>

      {/* New Case Creation Modal */}
      <Modal
        isOpen={newCaseModalOpen}
        onClose={() => setNewCaseModalOpen(false)}
        title="Initialize New Case Workspace"
        subtitle="Assign reference numbers and establish court docket management"
      >
        <form onSubmit={handleCreateCase} className="space-y-4">
          <div>
            <label className="block text-xs font-bold uppercase text-slate-700 mb-1">
              Case Caption / Title *
            </label>
            <input
              type="text"
              placeholder="e.g. Verma Builders v. Municipal Corporation of Delhi"
              value={newCaseTitle}
              onChange={(e) => setNewCaseTitle(e.target.value)}
              className="w-full text-sm p-3 rounded-xl border border-slate-300 focus:outline-none focus:border-[#315E91]"
              required
            />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-bold uppercase text-slate-700 mb-1">
                Court of Jurisdiction
              </label>
              <select
                value={newCaseCourt}
                onChange={(e) => setNewCaseCourt(e.target.value)}
                className="w-full text-sm p-3 rounded-xl border border-slate-300 focus:outline-none focus:border-[#315E91]"
              >
                <option value="Supreme Court of India">Supreme Court of India</option>
                <option value="High Court of Delhi">High Court of Delhi</option>
                <option value="High Court of Bombay">High Court of Bombay</option>
                <option value="District Court Saket, New Delhi">District Court Saket, New Delhi</option>
              </select>
            </div>

            <div>
              <label className="block text-xs font-bold uppercase text-slate-700 mb-1">
                Case Category
              </label>
              <select
                value={newCaseType}
                onChange={(e) => setNewCaseType(e.target.value)}
                className="w-full text-sm p-3 rounded-xl border border-slate-300 focus:outline-none focus:border-[#315E91]"
              >
                <option value="Civil">Civil</option>
                <option value="Criminal">Criminal</option>
                <option value="Corporate">Corporate</option>
                <option value="Constitutional">Constitutional</option>
                <option value="Arbitration">Arbitration</option>
                <option value="Family">Family</option>
              </select>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-bold uppercase text-slate-700 mb-1">
                Client Representation
              </label>
              <input
                type="text"
                placeholder="e.g. Acme Realty Ltd."
                value={newCaseClient}
                onChange={(e) => setNewCaseClient(e.target.value)}
                className="w-full text-sm p-3 rounded-xl border border-slate-300 focus:outline-none focus:border-[#315E91]"
              />
            </div>
            <div>
              <label className="block text-xs font-bold uppercase text-slate-700 mb-1">
                Opposing Party
              </label>
              <input
                type="text"
                placeholder="e.g. State of NCT Delhi"
                value={newCaseOpposing}
                onChange={(e) => setNewCaseOpposing(e.target.value)}
                className="w-full text-sm p-3 rounded-xl border border-slate-300 focus:outline-none focus:border-[#315E91]"
              />
            </div>
          </div>

          <div>
            <label className="block text-xs font-bold uppercase text-slate-700 mb-1">
              Case Brief / Description
            </label>
            <textarea
              rows={3}
              placeholder="Brief summary of claims, pleadings, or grounds of appeal..."
              value={newCaseDesc}
              onChange={(e) => setNewCaseDesc(e.target.value)}
              className="w-full text-sm p-3 rounded-xl border border-slate-300 focus:outline-none focus:border-[#315E91]"
            />
          </div>

          <div className="pt-2 flex justify-end gap-2">
            <Button variant="outline" size="sm" onClick={() => setNewCaseModalOpen(false)}>
              Cancel
            </Button>
            <Button variant="primary" size="sm" type="submit">
              Initialize Workspace
            </Button>
          </div>
        </form>
      </Modal>

      {/* Add Exhibit Modal */}
      <Modal
        isOpen={evidenceModalOpen}
        onClose={() => setEvidenceModalOpen(false)}
        title="Register Evidentiary Exhibit"
        subtitle="Catalog evidence under Bharatiya Sakshya Adhiniyam, 2023"
      >
        <form onSubmit={handleAddExhibit} className="space-y-4">
          <div>
            <label className="block text-xs font-bold uppercase text-slate-700 mb-1">
              Exhibit Caption / Title *
            </label>
            <input
              type="text"
              placeholder="e.g. Certified Lease Agreement Deed"
              value={exhibitTitle}
              onChange={(e) => setExhibitTitle(e.target.value)}
              className="w-full text-sm p-3 rounded-xl border border-slate-300 focus:outline-none focus:border-[#315E91]"
              required
            />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-bold uppercase text-slate-700 mb-1">
                Category
              </label>
              <select
                value={exhibitCategory}
                onChange={(e) => setExhibitCategory(e.target.value)}
                className="w-full text-sm p-3 rounded-xl border border-slate-300 focus:outline-none focus:border-[#315E91]"
              >
                <option value="Primary">Primary</option>
                <option value="Secondary">Secondary</option>
                <option value="Electronic">Electronic</option>
                <option value="Testimonial">Testimonial</option>
                <option value="Physical">Physical</option>
              </select>
            </div>
            <div>
              <label className="block text-xs font-bold uppercase text-slate-700 mb-1">
                Exhibit Marker / ID
              </label>
              <input
                type="text"
                placeholder="e.g. EX-P-01"
                value={exhibitNumber}
                onChange={(e) => setExhibitNumber(e.target.value)}
                className="w-full text-sm p-3 rounded-xl border border-slate-300 focus:outline-none focus:border-[#315E91]"
              />
            </div>
          </div>

          <div className="flex items-center gap-2 p-3 bg-slate-50 rounded-xl border border-slate-200">
            <input
              type="checkbox"
              id="bsaCert"
              checked={isBsaCertified}
              onChange={(e) => setIsBsaCertified(e.target.checked)}
              className="w-4 h-4 text-[#315E91] rounded focus:ring-[#315E91]"
            />
            <label htmlFor="bsaCert" className="text-xs text-slate-700 cursor-pointer">
              <strong>BSA Section 63 Certificate</strong> (Applicable for electronic records)
            </label>
          </div>

          <div className="pt-2 flex justify-end gap-2">
            <Button variant="outline" size="sm" onClick={() => setEvidenceModalOpen(false)}>
              Cancel
            </Button>
            <Button variant="primary" size="sm" type="submit">
              Register Exhibit
            </Button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
