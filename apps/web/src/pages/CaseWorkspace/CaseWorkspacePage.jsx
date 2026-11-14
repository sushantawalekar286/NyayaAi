import React, { useState } from 'react';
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
} from 'lucide-react';
import PageHeader from '../../components/common/PageHeader';
import Button from '../../components/common/Button';
import Card, { CardHeader, CardTitle, CardBody, CardFooter } from '../../components/common/Card';
import Badge from '../../components/common/Badge';
import Modal from '../../components/common/Modal';
import Tabs from '../../components/common/Tabs';
import { MOCK_CASES } from '../../data/mockData';

export default function CaseWorkspacePage() {
  const [cases, setCases] = useState(MOCK_CASES);
  const [selectedCaseId, setSelectedCaseId] = useState(MOCK_CASES[0].id);
  const [activeTab, setActiveTab] = useState('timeline');
  const [newCaseModalOpen, setNewCaseModalOpen] = useState(false);
  const [newCaseTitle, setNewCaseTitle] = useState('');
  const [newCaseCourt, setNewCaseCourt] = useState('High Court of Delhi');

  const selectedCase =
    cases.find((c) => c.id === selectedCaseId) || cases[0];

  const handleCreateCase = (e) => {
    e.preventDefault();
    if (!newCaseTitle.trim()) return;

    const newCase = {
      id: `case_${Date.now()}`,
      refId: `NY-2024-HC-${Math.floor(1000 + Math.random() * 9000)}`,
      title: newCaseTitle.trim(),
      court: newCaseCourt,
      status: 'Active',
      nature: 'Original Civil / Commercial Suit',
      client: 'New Client Representation',
      opposingParty: 'Opposite Party',
      nextHearing: 'Listing Pending',
      judge: 'Single Judge Roster',
      description: 'Newly registered litigation matter awaiting document compilation.',
      timeline: [
        { date: 'Today', title: 'Case Workspace Initialized', description: 'Matter folder opened with default evidentiary indexes.' },
      ],
      evidence: [
        { id: 'ev_new', title: 'Power of Attorney / Vakalatnama', type: 'Vakalatnama', status: 'Pending Signature' },
      ],
      precedents: [],
    };

    setCases([newCase, ...cases]);
    setSelectedCaseId(newCase.id);
    setNewCaseTitle('');
    setNewCaseModalOpen(false);
  };

  const tabs = [
    { id: 'timeline', label: 'Procedural Timeline', icon: Clock },
    { id: 'evidence', label: 'Evidence & Exhibits', icon: Scale, count: selectedCase.evidence?.length },
    { id: 'analysis', label: 'Merits & Strategy', icon: Gavel },
    { id: 'research', label: 'Precedents', icon: BookOpen, count: selectedCase.precedents?.length },
  ];

  return (
    <div className="space-y-6 animate-in fade-in duration-200">
      <PageHeader
        title="Case Workspace & Matter Management"
        subtitle="Collaborative litigation dossier organizing pleadings, evidentiary timelines, and strategy for court appearances."
        breadcrumbs={[{ label: 'Case Workspace' }]}
        actions={
          <Button
            variant="primary"
            size="sm"
            icon={Plus}
            onClick={() => setNewCaseModalOpen(true)}
          >
            Create New Case
          </Button>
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
              className={`px-3 py-1.5 rounded-xl text-xs font-semibold whitespace-nowrap transition-all cursor-pointer ${
                c.id === selectedCaseId
                  ? 'bg-[#14243A] text-white shadow-xs'
                  : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
              }`}
            >
              {c.refId}
            </button>
          ))}
        </div>

        <div className="flex items-center gap-2 shrink-0">
          <Badge variant="gold" size="sm">
            Status: {selectedCase.status}
          </Badge>
          <span className="text-xs text-slate-500 font-mono">
            Next Hearing: <strong className="text-slate-800">{selectedCase.nextHearing}</strong>
          </span>
        </div>
      </div>

      {/* Case Overview Card */}
      <div className="p-6 rounded-2xl bg-white border border-slate-200/90 shadow-2xs space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-4">
          <div>
            <div className="flex items-center gap-2 mb-1">
              <span className="text-xs font-bold text-[#315E91] font-mono tracking-wide">
                {selectedCase.refId}
              </span>
              <span>&bull;</span>
              <span className="text-xs font-semibold text-slate-500">{selectedCase.court}</span>
            </div>
            <h2 className="text-xl sm:text-2xl font-black text-[#14243A] tracking-tight">
              {selectedCase.title}
            </h2>
            <p className="text-xs sm:text-sm text-slate-600 mt-2 leading-relaxed max-w-3xl">
              {selectedCase.description}
            </p>
          </div>

          <div className="p-4 rounded-xl bg-slate-50 border border-slate-200 text-xs space-y-1.5 shrink-0 min-w-[240px]">
            <div>
              <span className="text-slate-400 font-medium">Roster / Bench:</span>
              <p className="font-semibold text-slate-800">{selectedCase.judge}</p>
            </div>
            <div>
              <span className="text-slate-400 font-medium">Client:</span>
              <p className="font-semibold text-slate-800">{selectedCase.client}</p>
            </div>
            <div>
              <span className="text-slate-400 font-medium">Opposing Party:</span>
              <p className="font-semibold text-slate-800">{selectedCase.opposingParty}</p>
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
        {activeTab === 'timeline' && (
          <div className="space-y-4">
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-bold text-[#14243A]">Procedural Hearing History</h3>
              <span className="text-xs text-slate-400">Chronological records</span>
            </div>

            <div className="relative pl-6 space-y-6 before:absolute before:left-2 before:top-2 before:bottom-2 before:w-0.5 before:bg-slate-200">
              {selectedCase.timeline?.map((step, idx) => (
                <div key={idx} className="relative flex items-start gap-4">
                  <div className="absolute -left-6 top-1 w-4 h-4 rounded-full border-2 border-white bg-[#315E91] ring-4 ring-slate-100 shrink-0" />
                  <div className="p-4 rounded-xl bg-white border border-slate-200/90 shadow-2xs flex-1 space-y-1">
                    <div className="flex items-center justify-between">
                      <h4 className="text-sm font-bold text-[#14243A]">{step.title}</h4>
                      <span className="text-xs font-mono text-slate-400 font-semibold">{step.date}</span>
                    </div>
                    <p className="text-xs text-slate-600 leading-relaxed">{step.description}</p>
                  </div>
                </div>
              ))}
            </div>
          </div>
        )}

        {activeTab === 'evidence' && (
          <div className="space-y-4">
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-bold text-[#14243A]">Exhibits & Evidence Index</h3>
              <Button variant="outline" size="sm" icon={Plus}>
                Add Exhibit
              </Button>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              {selectedCase.evidence?.map((item) => (
                <div
                  key={item.id}
                  className="p-4 rounded-xl bg-white border border-slate-200/90 shadow-2xs space-y-2"
                >
                  <div className="flex items-center justify-between">
                    <Badge variant="primary" size="sm">
                      {item.type}
                    </Badge>
                    <Badge
                      variant={item.status.includes('Contested') ? 'warning' : 'success'}
                      size="sm"
                    >
                      {item.status}
                    </Badge>
                  </div>
                  <h4 className="text-sm font-bold text-[#14243A]">{item.title}</h4>
                  <div className="pt-2 border-t border-slate-100 flex items-center justify-between text-[11px] text-slate-400">
                    <span>Admissibility Verified under BSA 2023</span>
                    <button className="text-[#315E91] font-semibold hover:underline">
                      View Scan
                    </button>
                  </div>
                </div>
              ))}
            </div>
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
          <div className="space-y-3">
            {selectedCase.precedents?.map((p, idx) => (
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
          </div>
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
              Case Caption / Title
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
    </div>
  );
}
