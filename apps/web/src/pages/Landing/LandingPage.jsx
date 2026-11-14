import React from 'react';
import { Link } from 'react-router-dom';
import {
  Scale,
  ArrowRight,
  ShieldCheck,
  Search,
  BookOpen,
  FileText,
  Gavel,
  Mic,
  FileEdit,
  Sparkles,
  Users,
  GraduationCap,
  Briefcase,
  CheckCircle2,
  Lock,
  ExternalLink,
  ChevronRight,
  AlertCircle,
} from 'lucide-react';
import Button from '../../components/common/Button';
import Card, { CardBody } from '../../components/common/Card';
import Badge from '../../components/common/Badge';

export default function LandingPage() {
  const features = [
    {
      title: 'AI Legal Assistant',
      description: 'Conversational legal query engine trained on Bharatiya Nyaya Sanhita, IPC, CrPC, and Constitution of India.',
      icon: Sparkles,
      color: 'bg-emerald-50 text-emerald-700 border-emerald-200',
      href: '/chat',
    },
    {
      title: 'Case Precedent Research',
      description: 'Search over 2.5 million Supreme Court and High Court judgments with natural language and citation queries.',
      icon: BookOpen,
      color: 'bg-blue-50 text-blue-700 border-blue-200',
      href: '/research',
    },
    {
      title: 'Document Analysis',
      description: 'Upload leases, petitions, and commercial agreements for automated party extraction, limitation checks, and risk detection.',
      icon: FileText,
      color: 'bg-purple-50 text-purple-700 border-purple-200',
      href: '/documents',
    },
    {
      title: 'Legal Section Finder',
      description: 'Instantly map old IPC provisions to new BNS 2023 equivalents with penalty charts and procedural notes.',
      icon: Search,
      color: 'bg-amber-50 text-amber-700 border-amber-200',
      href: '/chat?q=BNS+IPC+Section+Conversion',
    },
    {
      title: 'Prosecution vs Defence',
      description: 'Bifurcate legal strategies, anticipate opposing arguments, and test counter-theories before filing.',
      icon: Scale,
      color: 'bg-indigo-50 text-indigo-700 border-indigo-200',
      href: '/cases',
    },
    {
      title: 'AI Virtual Courtroom',
      description: 'Simulate courtroom proceedings, practice oral arguments before a judicial bench, and receive structured grading.',
      icon: Gavel,
      color: 'bg-rose-50 text-rose-700 border-rose-200',
      href: '/courtroom',
    },
    {
      title: 'Automated Legal Drafting',
      description: 'Generate standardized legal notices, consumer complaints, affidavits, and bail applications in seconds.',
      icon: FileEdit,
      color: 'bg-teal-50 text-teal-700 border-teal-200',
      href: '/drafting',
    },
    {
      title: 'Multilingual Voice AI',
      description: 'Speak legal queries naturally in English, Hindi (हिन्दी), or Marathi (मराठी) with synthesized legal responses.',
      icon: Mic,
      color: 'bg-orange-50 text-orange-700 border-orange-200',
      href: '/voice',
    },
  ];

  const userPersonas = [
    {
      role: 'Citizens & Litigants',
      tagline: 'Demystify your legal rights in plain language',
      icon: Users,
      badge: 'Public Welfare',
      color: 'from-blue-600 to-indigo-700',
      points: [
        'Understand legal notices and FIR processes without expensive jargon.',
        'Immediate guidance for consumer complaints and cyber financial scams.',
        'Identify whether you are eligible for 100% free legal aid via NALSA.',
      ],
      linkText: 'Explore Citizen Rights',
      linkHref: '/citizen-help',
    },
    {
      role: 'Law Students & Scholars',
      tagline: 'Master the BNS transition and sharpen moot skills',
      icon: GraduationCap,
      badge: 'Academic Excellence',
      color: 'from-amber-600 to-amber-800',
      points: [
        'Interactive comparison tables linking IPC 1860 with BNS 2023.',
        'Curated summaries of 500+ landmark constitutional judgments.',
        'Interactive MCQ quizzes and simulated moot court oral arguments.',
      ],
      linkText: 'Enter Student Academy',
      linkHref: '/academy',
    },
    {
      role: 'Enrolled Advocates & Law Firms',
      tagline: 'Accelerate legal research and case preparation by 10x',
      icon: Briefcase,
      badge: 'Professional Tier',
      color: 'from-[#14243A] to-[#315E91]',
      points: [
        'Instant citation cross-referencing with para-level quotes.',
        'Automated drafting of notices, pleadings, and bail petitions.',
        'Case workspace organizing exhibits, evidence checklists, and timeline logs.',
      ],
      linkText: 'Open Advocate Workspace',
      linkHref: '/dashboard',
    },
  ];

  const steps = [
    {
      num: '01',
      title: 'Submit Query or Document',
      description: 'Input any legal issue, statute section, case citation, or upload a contract (PDF/DOCX).',
    },
    {
      num: '02',
      title: 'Cognitive Legal Synthesis',
      description: 'Our engine parses statutory provisions, verifies landmark precedents, and maps procedural rules.',
    },
    {
      num: '03',
      title: 'Structured, Source-Backed Intelligence',
      description: 'Receive verified answers with exact section references, judgment citations, and actionable drafting outlines.',
    },
  ];

  return (
    <div className="bg-[#F7F8FA]">
      {/* Hero Section */}
      <section className="relative overflow-hidden pt-12 pb-20 lg:pt-20 lg:pb-28 border-b border-slate-200/80">
        {/* Subtle Decorative Elements */}
        <div className="absolute top-1/4 left-1/2 -translate-x-1/2 w-[700px] h-[350px] bg-gradient-to-r from-blue-100/50 via-amber-100/30 to-blue-50/50 rounded-full blur-3xl -z-10 pointer-events-none" />

        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 text-center">
          {/* Top Pill Tag */}
          <div className="inline-flex items-center gap-2 px-3.5 py-1.5 rounded-full bg-white border border-slate-200 shadow-2xs text-xs font-semibold text-[#14243A] mb-6 animate-in fade-in slide-in-from-bottom-2">
            <span className="w-2 h-2 rounded-full bg-[#C49A52]" />
            <span>Updated with Bharatiya Nyaya Sanhita (BNS) 2023 Provisions</span>
          </div>

          {/* Main Heading */}
          <h1 className="text-4xl sm:text-6xl lg:text-7xl font-black text-[#14243A] tracking-tight leading-tight sm:leading-tight mb-6 max-w-4xl mx-auto">
            Legal Intelligence, <br className="hidden sm:inline" />
            <span className="text-[#315E91] relative">
              Simplified.
              <span className="absolute bottom-2 left-0 w-full h-2 bg-[#C49A52]/20 -z-1 rounded-sm" />
            </span>
          </h1>

          {/* Description */}
          <p className="text-base sm:text-xl text-slate-600 max-w-2xl mx-auto mb-10 leading-relaxed">
            NyayaAI is an AI-powered Indian Legal Intelligence Platform designed to help citizens understand their statutory rights, law students master precedents, and advocates expedite judgment research.
          </p>

          {/* CTAs */}
          <div className="flex flex-col sm:flex-row items-center justify-center gap-3.5 max-w-md mx-auto mb-16">
            <Link to="/register" className="w-full sm:w-auto">
              <Button variant="primary" size="lg" icon={ArrowRight} iconPosition="right" className="w-full sm:w-auto">
                Get Started Free
              </Button>
            </Link>
            <a href="#features" className="w-full sm:w-auto">
              <Button variant="outline" size="lg" className="w-full sm:w-auto">
                Explore Features
              </Button>
            </a>
          </div>

          {/* Visual Interactive Preview Mock */}
          <div className="max-w-4xl mx-auto bg-white rounded-2xl border border-slate-200 shadow-xl overflow-hidden text-left">
            {/* Window bar */}
            <div className="bg-[#14243A] px-4 py-3 flex items-center justify-between border-b border-[#1E3452]">
              <div className="flex items-center gap-2">
                <span className="w-3 h-3 rounded-full bg-rose-500/80 inline-block" />
                <span className="w-3 h-3 rounded-full bg-amber-500/80 inline-block" />
                <span className="w-3 h-3 rounded-full bg-emerald-500/80 inline-block" />
                <span className="text-xs text-slate-400 font-mono ml-2">NyayaAI &bull; Legal Intelligence Workspace</span>
              </div>
              <span className="text-[11px] text-[#C49A52] font-semibold">Active Session</span>
            </div>

            {/* Mock Chat / Analysis preview */}
            <div className="p-6 sm:p-8 space-y-4 font-sans bg-slate-50/50">
              <div className="flex items-start gap-3">
                <div className="w-8 h-8 rounded-full bg-[#14243A] text-white flex items-center justify-center text-xs font-bold shrink-0">
                  U
                </div>
                <div className="bg-white p-3.5 rounded-2xl border border-slate-200 text-sm text-slate-800 shadow-2xs max-w-xl">
                  What is the difference between Section 103 BNS and Section 302 IPC?
                </div>
              </div>

              <div className="flex items-start gap-3">
                <div className="w-8 h-8 rounded-full bg-[#315E91] text-white flex items-center justify-center text-xs font-bold shrink-0">
                  <Scale className="w-4 h-4 text-[#C49A52]" />
                </div>
                <div className="bg-white p-4 sm:p-5 rounded-2xl border border-slate-200/90 text-sm text-slate-800 shadow-sm space-y-3 max-w-2xl">
                  <p className="font-medium text-[#14243A]">
                    Section 103 of Bharatiya Nyaya Sanhita, 2023 replaces Section 302 of the IPC (1860) with an expanded dual-clause framework:
                  </p>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 text-xs">
                    <div className="p-2.5 rounded-lg bg-slate-50 border border-slate-200">
                      <span className="font-bold text-[#315E91]">Section 103(1) BNS</span>
                      <p className="text-slate-600 mt-0.5">Individual murder: Punishable by death or imprisonment for life, plus fine.</p>
                    </div>
                    <div className="p-2.5 rounded-lg bg-amber-50/60 border border-amber-200">
                      <span className="font-bold text-amber-800">Section 103(2) BNS [New]</span>
                      <p className="text-slate-600 mt-0.5">Mob lynching by 5+ persons on grounds of race, caste, sex, or religion: Punishable by death or life imprisonment.</p>
                    </div>
                  </div>
                  <div className="flex items-center gap-2 pt-2 border-t border-slate-100 text-[11px] text-slate-500">
                    <ShieldCheck className="w-3.5 h-3.5 text-emerald-600 shrink-0" />
                    <span>Cited Supreme Court Precedent: <strong className="text-slate-700">Tehseen S. Poonawalla v. UOI (2018) 9 SCC 501</strong></span>
                  </div>
                </div>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* Features Grid Section */}
      <section id="features" className="py-20 bg-white border-b border-slate-200/80">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
          <div className="text-center max-w-3xl mx-auto mb-16">
            <span className="text-xs uppercase font-bold tracking-widest text-[#C49A52] block mb-2">
              Capabilities
            </span>
            <h2 className="text-3xl sm:text-4xl font-extrabold text-[#14243A] tracking-tight">
              Comprehensive Intelligence for Every Stage of Legal Workflow
            </h2>
            <p className="text-base text-slate-500 mt-3 leading-relaxed">
              Engineered specifically for the nuanced Indian legal structure, combining modern semantic retrieval with authoritative legal commentaries.
            </p>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-6">
            {features.map((feat, index) => (
              <Link
                key={index}
                to={feat.href}
                className="group p-6 rounded-2xl bg-[#F7F8FA] border border-slate-200/80 hover:bg-white hover:border-slate-300 hover:shadow-lg transition-all duration-200 flex flex-col justify-between"
              >
                <div>
                  <div className={`w-12 h-12 rounded-xl flex items-center justify-center border mb-5 ${feat.color}`}>
                    <feat.icon className="w-6 h-6 stroke-[2]" />
                  </div>
                  <h3 className="text-base font-bold text-[#14243A] mb-2 group-hover:text-[#315E91] transition-colors flex items-center justify-between">
                    <span>{feat.title}</span>
                    <ChevronRight className="w-4 h-4 opacity-0 group-hover:opacity-100 transition-opacity text-[#315E91]" />
                  </h3>
                  <p className="text-xs text-slate-600 leading-relaxed mb-4">
                    {feat.description}
                  </p>
                </div>
                <span className="text-xs font-semibold text-[#315E91] group-hover:underline inline-flex items-center gap-1 pt-2 border-t border-slate-200/60">
                  Open Module <ArrowRight className="w-3 h-3" />
                </span>
              </Link>
            ))}
          </div>
        </div>
      </section>

      {/* How It Works Section */}
      <section className="py-20 bg-[#F7F8FA] border-b border-slate-200/80">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
          <div className="text-center max-w-2xl mx-auto mb-16">
            <span className="text-xs uppercase font-bold tracking-widest text-[#C49A52] block mb-2">
              Workflow Engine
            </span>
            <h2 className="text-3xl sm:text-4xl font-extrabold text-[#14243A] tracking-tight">
              How NyayaAI Works
            </h2>
            <p className="text-base text-slate-500 mt-2">
              From natural legal question to verified, citation-backed statutory brief in three steps.
            </p>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-8 relative">
            {steps.map((st, idx) => (
              <div
                key={idx}
                className="p-8 rounded-2xl bg-white border border-slate-200 shadow-2xs relative overflow-hidden"
              >
                <span className="text-5xl font-black text-slate-100 absolute -top-2 right-4 select-none">
                  {st.num}
                </span>
                <div className="w-10 h-10 rounded-xl bg-[#14243A] text-white flex items-center justify-center font-bold text-sm mb-6 shadow-sm">
                  {st.num}
                </div>
                <h3 className="text-lg font-bold text-[#14243A] mb-2">{st.title}</h3>
                <p className="text-sm text-slate-600 leading-relaxed">{st.description}</p>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* User Categories Section */}
      <section className="py-20 bg-white border-b border-slate-200/80">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
          <div className="text-center max-w-3xl mx-auto mb-16">
            <span className="text-xs uppercase font-bold tracking-widest text-[#C49A52] block mb-2">
              Built For The Entire Legal Community
            </span>
            <h2 className="text-3xl sm:text-4xl font-extrabold text-[#14243A] tracking-tight">
              Tailored Portals for Every Stakeholder
            </h2>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-3 gap-8">
            {userPersonas.map((persona, idx) => (
              <div
                key={idx}
                className="rounded-2xl border border-slate-200/90 shadow-sm overflow-hidden flex flex-col justify-between hover:border-slate-300 transition-all bg-white"
              >
                <div>
                  <div className={`p-6 bg-gradient-to-r ${persona.color} text-white`}>
                    <div className="flex items-center justify-between mb-4">
                      <persona.icon className="w-8 h-8" />
                      <span className="text-[11px] font-semibold px-2.5 py-0.5 rounded-full bg-white/20 backdrop-blur-xs">
                        {persona.badge}
                      </span>
                    </div>
                    <h3 className="text-xl font-bold">{persona.role}</h3>
                    <p className="text-xs text-white/80 mt-1">{persona.tagline}</p>
                  </div>

                  <div className="p-6 space-y-3.5">
                    {persona.points.map((pt, pIdx) => (
                      <div key={pIdx} className="flex items-start gap-2.5 text-xs sm:text-sm text-slate-700">
                        <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0 mt-0.5" />
                        <span>{pt}</span>
                      </div>
                    ))}
                  </div>
                </div>

                <div className="p-6 pt-0">
                  <Link to={persona.linkHref}>
                    <Button variant="outline" className="w-full text-xs font-semibold">
                      {persona.linkText} <ArrowRight className="w-3.5 h-3.5 ml-1" />
                    </Button>
                  </Link>
                </div>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* Trust & Responsible AI Section */}
      <section className="py-16 bg-slate-900 text-white">
        <div className="max-w-5xl mx-auto px-4 sm:px-6 lg:px-8">
          <div className="p-8 sm:p-12 rounded-3xl bg-slate-800/80 border border-slate-700/80 shadow-2xl flex flex-col md:flex-row items-center gap-8">
            <div className="w-16 h-16 rounded-2xl bg-gradient-to-br from-[#C49A52] to-amber-700 flex items-center justify-center text-slate-950 shrink-0 shadow-lg">
              <ShieldCheck className="w-9 h-9 stroke-[2]" />
            </div>
            <div className="space-y-3">
              <div className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-[#C49A52]/20 text-[#E0C38C] text-xs font-semibold">
                <Lock className="w-3.5 h-3.5" />
                <span>Source-Backed Legal Synthesis & Ethics</span>
              </div>
              <h3 className="text-2xl font-bold tracking-tight text-white">
                Responsible AI Rooted in Verifiable Indian Precedent
              </h3>
              <p className="text-sm text-slate-300 leading-relaxed">
                NyayaAI strictly grounds answers in authoritative sources: official gazette notifications, the Constitution of India, Supreme Court law reports (SCC, SCR, INSC), and High Court registries. Every statutory conclusion provides the underlying paragraph citation.
              </p>
              <div className="pt-2 flex items-center gap-2 text-xs text-amber-300 font-medium">
                <AlertCircle className="w-4 h-4 shrink-0" />
                <span>Always verify generated research with an enrolled Advocate prior to filing in a court of law.</span>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* Bottom CTA Banner */}
      <section className="py-20 bg-gradient-to-b from-white to-slate-50 text-center">
        <div className="max-w-4xl mx-auto px-4 sm:px-6 lg:px-8">
          <h2 className="text-3xl sm:text-4xl font-extrabold text-[#14243A] tracking-tight mb-4">
            Step Into the Future of Indian Legal Practice
          </h2>
          <p className="text-base text-slate-500 mb-8 max-w-xl mx-auto">
            Experience the three-tier intelligence architecture built for Indian law students, advocates, and citizens.
          </p>
          <div className="flex flex-wrap items-center justify-center gap-3">
            <Link to="/register">
              <Button variant="primary" size="lg" icon={ArrowRight} iconPosition="right">
                Create Free Account
              </Button>
            </Link>
            <Link to="/dashboard">
              <Button variant="outline" size="lg">
                View Interactive Dashboard
              </Button>
            </Link>
          </div>
        </div>
      </section>
    </div>
  );
}
