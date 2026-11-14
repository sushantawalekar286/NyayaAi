import React, { useState, useEffect } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import {
  Sparkles,
  ArrowRight,
  MessageSquare,
  BookOpen,
  FileText,
  Bookmark,
  Briefcase,
  Search,
  Scale,
  ShieldCheck,
  CheckCircle2,
  Clock,
  Activity,
  Plus,
  ExternalLink,
} from 'lucide-react';
import PageHeader from '../../components/common/PageHeader';
import Button from '../../components/common/Button';
import Card, { CardHeader, CardTitle, CardBody, CardFooter } from '../../components/common/Card';
import Badge from '../../components/common/Badge';
import {
  MOCK_USER,
  MOCK_STATS,
  MOCK_QUICK_ACTIONS,
  MOCK_RECENT_ACTIVITIES,
  MOCK_SAMPLE_PROMPTS,
} from '../../data/mockData';
import { checkServerHealth } from '../../services/api';

export default function DashboardPage() {
  const navigate = useNavigate();
  const [searchQuery, setSearchQuery] = useState('');
  const [activeTab, setActiveTab] = useState('all');
  const [systemOnline, setSystemOnline] = useState(true);

  useEffect(() => {
    // Check Phase 1 live backend health if reachable
    checkServerHealth().then((res) => {
      setSystemOnline(res.connected);
    });
  }, []);

  const handleSearchSubmit = (e) => {
    e.preventDefault();
    if (!searchQuery.trim()) return;
    navigate(`/chat?q=${encodeURIComponent(searchQuery.trim())}`);
  };

  const statCards = [
    {
      title: 'Conversations',
      value: MOCK_STATS.totalConversations,
      change: '+12% this week',
      icon: MessageSquare,
      color: 'text-emerald-600 bg-emerald-50 border-emerald-100',
    },
    {
      title: 'Documents Analyzed',
      value: MOCK_STATS.documentsAnalyzed,
      change: '4 in queue',
      icon: FileText,
      color: 'text-blue-600 bg-blue-50 border-blue-100',
    },
    {
      title: 'Cases Researched',
      value: MOCK_STATS.casesResearched,
      change: 'Supreme & High Courts',
      icon: BookOpen,
      color: 'text-indigo-600 bg-indigo-50 border-indigo-100',
    },
    {
      title: 'Saved References',
      value: MOCK_STATS.savedReferences,
      change: 'BNS & IPC Citations',
      icon: Bookmark,
      color: 'text-amber-600 bg-amber-50 border-amber-100',
    },
  ];

  const filteredActivities =
    activeTab === 'all'
      ? MOCK_RECENT_ACTIVITIES
      : MOCK_RECENT_ACTIVITIES.filter((a) => a.type === activeTab);

  return (
    <div className="space-y-8 animate-in fade-in duration-200">
      {/* Welcome & System Banner */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 pb-2 border-b border-slate-200/80">
        <div>
          <div className="flex items-center gap-2 mb-1">
            <Badge variant="gold" size="sm">
              {MOCK_USER.courtAffiliation}
            </Badge>
            <span className="text-xs text-slate-500 font-mono">
              Enrollment: {MOCK_USER.enrollmentNumber}
            </span>
          </div>
          <h1 className="text-2xl sm:text-3xl font-black text-[#14243A] tracking-tight">
            Welcome to NyayaAI, {MOCK_USER.name}
          </h1>
          <p className="text-xs sm:text-sm text-slate-500 mt-1">
            Your centralized workspace for Indian statutory analysis, case precedent discovery, and drafting.
          </p>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          <Link to="/admin">
            <span className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-semibold bg-white border border-slate-200/90 text-slate-700 shadow-2xs hover:bg-slate-50 transition-colors cursor-pointer">
              <span className={`w-2 h-2 rounded-full ${systemOnline ? 'bg-emerald-500' : 'bg-amber-500'}`} />
              <span>Phase 1 Architecture Status</span>
            </span>
          </Link>
          <Link to="/chat">
            <Button variant="primary" size="sm" icon={Plus}>
              New Query
            </Button>
          </Link>
        </div>
      </div>

      {/* Prominent Legal AI Search Hero */}
      <div className="rounded-2xl bg-gradient-to-br from-[#14243A] via-[#1A2E47] to-[#315E91] p-6 sm:p-8 text-white shadow-xl relative overflow-hidden">
        <div className="relative z-10 max-w-3xl">
          <div className="flex items-center gap-2 text-xs font-semibold text-[#C49A52] uppercase tracking-wider mb-2">
            <Sparkles className="w-4 h-4" />
            <span>Bharatiya Nyaya Sanhita (BNS) & Constitutional Intelligence</span>
          </div>
          <h2 className="text-xl sm:text-2xl font-bold tracking-tight mb-2">
            What legal issue or statute are you researching today?
          </h2>
          <p className="text-xs sm:text-sm text-slate-300 mb-6">
            Type any section, citation (e.g. 2024 INSC 452), factual dispute, or procedural question.
          </p>

          <form onSubmit={handleSearchSubmit} className="relative">
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="e.g. Compare BNS Section 103 with IPC 302, or bail rights under Section 480 BNSS..."
              className="w-full py-3.5 pl-12 pr-28 rounded-xl bg-white text-slate-900 placeholder:text-slate-400 text-sm shadow-lg focus:outline-none focus:ring-2 focus:ring-[#C49A52] transition-all"
            />
            <div className="absolute left-4 top-1/2 -translate-y-1/2 text-slate-400 pointer-events-none">
              <Search className="w-5 h-5 text-[#315E91]" />
            </div>
            <button
              type="submit"
              className="absolute right-2 top-1/2 -translate-y-1/2 px-4 py-2 bg-[#14243A] hover:bg-[#1E3452] text-white text-xs font-semibold rounded-lg shadow-sm transition-colors cursor-pointer"
            >
              Ask AI
            </button>
          </form>

          {/* Quick Prompts Carousel/Pills */}
          <div className="flex items-center gap-2 mt-4 overflow-x-auto text-xs pb-1">
            <span className="text-[11px] text-slate-300 font-medium shrink-0">Try:</span>
            {MOCK_SAMPLE_PROMPTS.map((prompt, idx) => (
              <button
                key={idx}
                type="button"
                onClick={() => navigate(`/chat?q=${encodeURIComponent(prompt.query)}`)}
                className="px-2.5 py-1 rounded-lg bg-white/10 hover:bg-white/20 text-slate-200 border border-white/10 text-[11px] font-medium shrink-0 transition-colors cursor-pointer"
              >
                {prompt.title}
              </button>
            ))}
          </div>
        </div>
      </div>

      {/* Quick Action Cards Grid */}
      <div>
        <div className="flex items-center justify-between mb-4">
          <h3 className="text-base font-bold text-[#14243A]">Quick Legal Actions</h3>
          <span className="text-xs text-slate-500">6 core modules ready</span>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
          {MOCK_QUICK_ACTIONS.map((action) => (
            <Link
              key={action.id}
              to={action.href}
              className="p-5 rounded-xl bg-white border border-slate-200/90 shadow-2xs hover:shadow-md hover:border-slate-300 transition-all group flex flex-col justify-between"
            >
              <div>
                <div className="flex items-center justify-between mb-3">
                  <div className="p-2.5 rounded-lg bg-slate-100 text-[#14243A] group-hover:bg-[#315E91] group-hover:text-white transition-colors">
                    <Scale className="w-5 h-5" />
                  </div>
                  <Badge variant="outline" size="sm">
                    {action.tag}
                  </Badge>
                </div>
                <h4 className="text-sm font-bold text-[#14243A] group-hover:text-[#315E91] transition-colors mb-1">
                  {action.title}
                </h4>
                <p className="text-xs text-slate-500 leading-relaxed">
                  {action.description}
                </p>
              </div>

              <div className="mt-4 pt-3 border-t border-slate-100 flex items-center justify-between text-xs font-semibold text-[#315E91]">
                <span>Launch</span>
                <ArrowRight className="w-3.5 h-3.5 group-hover:translate-x-1 transition-transform" />
              </div>
            </Link>
          ))}
        </div>
      </div>

      {/* Statistics Overview */}
      <div>
        <h3 className="text-base font-bold text-[#14243A] mb-4">Research & Matter Metrics</h3>
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
          {statCards.map((stat, idx) => (
            <div
              key={idx}
              className="p-5 rounded-xl bg-white border border-slate-200/90 shadow-2xs"
            >
              <div className="flex items-center justify-between mb-2">
                <span className="text-xs font-semibold text-slate-500 uppercase tracking-wider">
                  {stat.title}
                </span>
                <div className={`p-2 rounded-lg border ${stat.color}`}>
                  <stat.icon className="w-4 h-4" />
                </div>
              </div>
              <div className="text-2xl font-black text-[#14243A]">{stat.value}</div>
              <p className="text-[11px] text-slate-400 mt-1 font-medium">{stat.change}</p>
            </div>
          ))}
        </div>
      </div>

      {/* Two-Column Section: Recent Activity & Precedent Spotlight */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        {/* Recent Activity List (2 cols on lg) */}
        <div className="lg:col-span-2">
          <Card>
            <CardHeader
              action={
                <div className="flex items-center gap-1 bg-slate-100 p-1 rounded-lg text-xs font-medium">
                  {['all', 'chat', 'research', 'documents'].map((tab) => (
                    <button
                      key={tab}
                      type="button"
                      onClick={() => setActiveTab(tab)}
                      className={`px-2.5 py-1 rounded-md capitalize transition-colors cursor-pointer ${
                        activeTab === tab
                          ? 'bg-white text-[#14243A] shadow-2xs font-semibold'
                          : 'text-slate-600 hover:text-slate-900'
                      }`}
                    >
                      {tab}
                    </button>
                  ))}
                </div>
              }
            >
              <CardTitle subtitle="Recent queries, citations, and analyzed matters">
                Recent Workspace Activity
              </CardTitle>
            </CardHeader>

            <CardBody className="p-0">
              <div className="divide-y divide-slate-100">
                {filteredActivities.map((item) => (
                  <div
                    key={item.id}
                    className="p-4 sm:p-5 flex items-start justify-between gap-4 hover:bg-slate-50/80 transition-colors cursor-pointer"
                    onClick={() => {
                      if (item.type === 'chat') navigate('/chat');
                      else if (item.type === 'research') navigate('/research');
                      else if (item.type === 'documents') navigate('/documents');
                      else navigate('/cases');
                    }}
                  >
                    <div className="flex items-start gap-3.5">
                      <div className="p-2.5 rounded-xl bg-slate-100 text-[#14243A] shrink-0 mt-0.5">
                        <Scale className="w-4 h-4" />
                      </div>
                      <div>
                        <div className="flex items-center gap-2 mb-1">
                          <Badge variant="primary" size="sm">
                            {item.badge}
                          </Badge>
                          <span className="text-[11px] text-slate-400 flex items-center gap-1">
                            <Clock className="w-3 h-3" /> {item.timestamp}
                          </span>
                        </div>
                        <h5 className="text-sm font-bold text-[#14243A] hover:text-[#315E91] transition-colors">
                          {item.title}
                        </h5>
                        <p className="text-xs text-slate-500 mt-0.5 line-clamp-1">
                          {item.subtitle}
                        </p>
                      </div>
                    </div>

                    <ArrowRight className="w-4 h-4 text-slate-300 shrink-0 self-center hover:text-[#315E91]" />
                  </div>
                ))}
              </div>
            </CardBody>

            <CardFooter>
              <span className="text-xs text-slate-500">Showing last 4 matters</span>
              <Link to="/chat" className="text-xs font-semibold text-[#315E91] hover:underline">
                View all conversations &rarr;
              </Link>
            </CardFooter>
          </Card>
        </div>

        {/* Right Card: Landmark Precedent Spotlight */}
        <div>
          <Card className="h-full flex flex-col justify-between">
            <CardHeader>
              <CardTitle subtitle="Daily Landmark Constitutional Reference">
                Precedent Spotlight
              </CardTitle>
            </CardHeader>

            <CardBody className="space-y-4">
              <div className="p-4 rounded-xl bg-slate-50 border border-slate-200 space-y-2">
                <span className="text-[11px] uppercase tracking-wider font-bold text-[#315E91]">
                  Supreme Court of India
                </span>
                <h4 className="text-sm font-bold text-[#14243A] leading-snug">
                  Satender Kumar Antil v. CBI (2022) 10 SCC 51
                </h4>
                <p className="text-xs text-slate-600 leading-relaxed">
                  Established definitive national guidelines on categorizing offenses for bail and curbing unnecessary arrests under Section 41A CrPC.
                </p>
              </div>

              <div className="text-xs space-y-2 text-slate-600">
                <div className="flex items-center justify-between py-1 border-b border-slate-100">
                  <span className="text-slate-500">Bench:</span>
                  <span className="font-medium text-slate-800">S.K. Kaul, M.M. Sundresh, JJ.</span>
                </div>
                <div className="flex items-center justify-between py-1 border-b border-slate-100">
                  <span className="text-slate-500">Date:</span>
                  <span className="font-medium text-slate-800">11 July 2022</span>
                </div>
                <div className="flex items-center justify-between py-1">
                  <span className="text-slate-500">BNSS Equivalent:</span>
                  <span className="font-medium text-[#315E91]">Section 35 & 480 BNSS</span>
                </div>
              </div>
            </CardBody>

            <CardFooter>
              <Link to="/research" className="w-full">
                <Button variant="outline" size="sm" className="w-full">
                  Explore Precedents Library
                </Button>
              </Link>
            </CardFooter>
          </Card>
        </div>
      </div>
    </div>
  );
}
