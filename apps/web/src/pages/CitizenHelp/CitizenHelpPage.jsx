import React, { useState } from 'react';
import {
  ShieldAlert,
  Search,
  PhoneCall,
  ArrowRight,
  ShieldCheck,
  HelpCircle,
  AlertCircle,
  FileText,
  ChevronRight,
  ExternalLink,
  Lock,
  HeartHandshake,
} from 'lucide-react';
import PageHeader from '../../components/common/PageHeader';
import SearchBar from '../../components/common/SearchBar';
import Button from '../../components/common/Button';
import Badge from '../../components/common/Badge';
import Modal from '../../components/common/Modal';
import { MOCK_CITIZEN_CATEGORIES } from '../../data/mockData';

export default function CitizenHelpPage() {
  const [categories, setCategories] = useState(MOCK_CITIZEN_CATEGORIES);
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedCategory, setSelectedCategory] = useState(null);
  const [selectedQuestion, setSelectedQuestion] = useState(null);

  const emergencyHelplines = [
    { name: 'National Emergency', number: '112', purpose: 'Immediate Police, Fire & Medical' },
    { name: 'National Cyber Financial Fraud', number: '1930', purpose: 'Golden Hour UPI & Banking Recovery' },
    { name: 'National Legal Aid (NALSA)', number: '15100', purpose: 'Free Advocate Representation' },
    { name: 'Women Helpline (Domestic/Distress)', number: '1091 / 181', purpose: '24/7 Protection & Shelter' },
    { name: 'National Consumer Helpline', number: '1915', purpose: 'Defective Products & Refund Escalation' },
  ];

  const filteredCategories = categories.filter((c) =>
    c.title.toLowerCase().includes(searchQuery.toLowerCase()) ||
    c.description.toLowerCase().includes(searchQuery.toLowerCase()) ||
    c.questions.some((q) => q.toLowerCase().includes(searchQuery.toLowerCase()))
  );

  return (
    <div className="space-y-8 animate-in fade-in duration-200">
      <PageHeader
        title="Citizen Legal Rights & Public Guidance"
        subtitle="Plain-language statutory awareness to help Indian citizens navigate police complaints, consumer disputes, cyber fraud, and free legal aid."
        breadcrumbs={[{ label: 'Citizen Help' }]}
        badge={<Badge variant="gold" size="sm">Public Welfare Portal</Badge>}
      />

      {/* Emergency Helplines Bar */}
      <div className="p-5 rounded-2xl bg-[#14243A] text-white shadow-md space-y-3">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2">
            <PhoneCall className="w-4 h-4 text-[#C49A52]" />
            <h3 className="text-xs font-bold uppercase tracking-wider text-slate-300">
              Government Emergency Legal Helplines (Toll-Free 24x7)
            </h3>
          </div>
          <span className="text-[10px] text-slate-400 font-mono hidden sm:inline">
            Direct Government of India Hotlines
          </span>
        </div>

        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-3">
          {emergencyHelplines.map((item, idx) => (
            <div
              key={idx}
              className="p-3 rounded-xl bg-white/10 border border-white/10 hover:bg-white/15 transition-colors"
            >
              <div className="text-xs font-bold text-white truncate">{item.name}</div>
              <div className="text-lg font-black text-[#C49A52] font-mono mt-0.5">
                {item.number}
              </div>
              <div className="text-[10px] text-slate-400 truncate mt-0.5">{item.purpose}</div>
            </div>
          ))}
        </div>
      </div>

      {/* Citizen Search Bar */}
      <div className="max-w-2xl mx-auto">
        <SearchBar
          value={searchQuery}
          onChange={setSearchQuery}
          onClear={() => setSearchQuery('')}
          placeholder="What issue do you need help with? (e.g. Police refusing FIR, landlord withheld deposit)..."
          size="lg"
        />
      </div>

      {/* 6 Category Cards Grid */}
      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
        {filteredCategories.map((cat) => (
          <div
            key={cat.id}
            className="p-6 rounded-2xl bg-white border border-slate-200/90 shadow-2xs hover:shadow-md hover:border-slate-300 transition-all flex flex-col justify-between"
          >
            <div>
              <div className="flex items-center justify-between mb-4">
                <Badge variant="primary" size="sm">
                  {cat.badge}
                </Badge>
                <span className="text-xs text-slate-400 font-medium">
                  {cat.articlesCount} Guides
                </span>
              </div>

              <h3 className="text-base font-bold text-[#14243A] mb-2">{cat.title}</h3>
              <p className="text-xs text-slate-600 leading-relaxed mb-4">{cat.description}</p>

              {/* Sample Questions preview */}
              <div className="space-y-1.5 mb-6">
                {cat.questions.slice(0, 2).map((q, qIdx) => (
                  <button
                    key={qIdx}
                    type="button"
                    onClick={() => {
                      setSelectedCategory(cat);
                      setSelectedQuestion(q);
                    }}
                    className="w-full text-left p-2 rounded-lg bg-slate-50 hover:bg-slate-100 text-[11px] text-slate-700 font-medium truncate flex items-center justify-between gap-2 transition-colors cursor-pointer"
                  >
                    <span className="truncate">{q}</span>
                    <ChevronRight className="w-3 h-3 text-slate-400 shrink-0" />
                  </button>
                ))}
              </div>
            </div>

            <Button
              variant="outline"
              size="sm"
              className="w-full text-xs font-semibold"
              onClick={() => setSelectedCategory(cat)}
            >
              Explore Category Guides <ArrowRight className="w-3 h-3 ml-1" />
            </Button>
          </div>
        ))}
      </div>

      {/* Statutory Advice Disclaimer */}
      <div className="p-5 rounded-2xl bg-amber-50/70 border border-amber-200 text-xs text-amber-900 flex items-start gap-3">
        <AlertCircle className="w-5 h-5 text-amber-600 shrink-0 mt-0.5" />
        <div className="leading-relaxed">
          <strong className="font-bold">Public Disclaimer:</strong> This portal provides general legal awareness and statutory procedural guidelines under Indian law. It does not constitute formal legal counsel or advocate engagement. If you are facing imminent criminal arrest, eviction, or litigation, reach out to your nearest District Legal Services Authority (DLSA) or an enrolled Advocate.
        </div>
      </div>

      {/* Category Drill-Down Modal */}
      <Modal
        isOpen={Boolean(selectedCategory)}
        onClose={() => {
          setSelectedCategory(null);
          setSelectedQuestion(null);
        }}
        title={selectedCategory?.title}
        subtitle="Public awareness guide on your statutory legal remedies"
        maxWidth="max-w-3xl"
        footer={
          <Button
            variant="primary"
            size="sm"
            onClick={() => {
              setSelectedCategory(null);
              setSelectedQuestion(null);
            }}
          >
            Close Guide
          </Button>
        }
      >
        {selectedCategory && (
          <div className="space-y-6 text-sm">
            <p className="text-xs text-slate-600 leading-relaxed bg-slate-50 p-4 rounded-xl border border-slate-200">
              {selectedCategory.description}
            </p>

            <div>
              <h4 className="text-xs uppercase font-bold text-slate-500 tracking-wider mb-3">
                Key Frequently Asked Questions:
              </h4>
              <div className="space-y-3">
                {selectedCategory.questions.map((q, idx) => (
                  <div
                    key={idx}
                    className="p-4 rounded-xl border border-slate-200 bg-white shadow-2xs space-y-2"
                  >
                    <h5 className="font-bold text-[#14243A] text-xs sm:text-sm">{q}</h5>
                    <p className="text-xs text-slate-600 leading-relaxed">
                      {idx === 0
                        ? 'Under the landmark Supreme Court ruling in Lalita Kumari v. Govt of UP, registration of an FIR is mandatory under Section 173 BNSS (former 154 CrPC) for any cognizable offense. If the local station refuses, you can submit a written complaint directly to the Superintendent of Police (SP) or file a private complaint before the Judicial Magistrate.'
                        : 'You are protected by codified statutory safeguards. Do not sign blank papers. Request written acknowledgment with a formal diary (GD) entry number and date stamp.'}
                    </p>
                  </div>
                ))}
              </div>
            </div>

            <div className="p-4 rounded-xl bg-blue-50 border border-blue-200 text-xs text-blue-900 flex items-center justify-between">
              <span>Need representation but cannot afford private fees?</span>
              <a
                href="https://nalsa.gov.in"
                target="_blank"
                rel="noreferrer"
                className="font-bold text-[#315E91] underline inline-flex items-center gap-1"
              >
                Apply on NALSA Portal <ExternalLink className="w-3.5 h-3.5" />
              </a>
            </div>
          </div>
        )}
      </Modal>
    </div>
  );
}
