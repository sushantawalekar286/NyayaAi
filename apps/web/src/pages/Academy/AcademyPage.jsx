import React, { useState } from 'react';
import {
  GraduationCap,
  BookOpen,
  CheckCircle2,
  Trophy,
  Flame,
  Award,
  HelpCircle,
  ArrowRight,
  BookMarked,
  Check,
  X,
  RotateCcw,
} from 'lucide-react';
import PageHeader from '../../components/common/PageHeader';
import Button from '../../components/common/Button';
import Card, { CardHeader, CardTitle, CardBody, CardFooter } from '../../components/common/Card';
import Badge from '../../components/common/Badge';
import { MOCK_ACADEMY_SUBJECTS, MOCK_ACADEMY_MCQS } from '../../data/mockData';

export default function AcademyPage() {
  const [subjects, setSubjects] = useState(MOCK_ACADEMY_SUBJECTS);
  const [mcqs, setMcqs] = useState(MOCK_ACADEMY_MCQS);
  const [selectedAnswers, setSelectedAnswers] = useState({});
  const [activeTab, setActiveTab] = useState('curriculum'); // 'curriculum' | 'mcq' | 'moot'

  const handleSelectOption = (mcqId, optionIdx) => {
    setSelectedAnswers((prev) => ({ ...prev, [mcqId]: optionIdx }));
  };

  return (
    <div className="space-y-6 animate-in fade-in duration-200">
      <PageHeader
        title="Law Student Academy & Judiciary Prep"
        subtitle="Master the transition to Bharatiya Nyaya Sanhita, review landmark constitutional judgments, and practice mock judiciary examinations."
        breadcrumbs={[{ label: 'Student Academy' }]}
        badge={<Badge variant="gold" size="sm">Academic Learning Suite</Badge>}
      />

      {/* Progress & Metrics Ribbon */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="p-5 rounded-2xl bg-white border border-slate-200/90 shadow-2xs flex items-center gap-4">
          <div className="p-3 rounded-xl bg-blue-50 text-[#315E91]">
            <GraduationCap className="w-6 h-6" />
          </div>
          <div>
            <span className="text-xs text-slate-400 font-semibold uppercase">Overall Completion</span>
            <div className="text-xl font-bold text-[#14243A]">61% Average</div>
            <div className="w-24 h-1.5 bg-slate-100 rounded-full mt-1.5 overflow-hidden">
              <div className="w-3/5 h-full bg-[#315E91] rounded-full" />
            </div>
          </div>
        </div>

        <div className="p-5 rounded-2xl bg-white border border-slate-200/90 shadow-2xs flex items-center gap-4">
          <div className="p-3 rounded-xl bg-amber-50 text-amber-600">
            <Flame className="w-6 h-6" />
          </div>
          <div>
            <span className="text-xs text-slate-400 font-semibold uppercase">Study Streak</span>
            <div className="text-xl font-bold text-[#14243A]">12 Days Active</div>
            <span className="text-[10px] text-emerald-600 font-medium">+2 days vs last week</span>
          </div>
        </div>

        <div className="p-5 rounded-2xl bg-white border border-slate-200/90 shadow-2xs flex items-center gap-4">
          <div className="p-3 rounded-xl bg-purple-50 text-purple-600">
            <Trophy className="w-6 h-6" />
          </div>
          <div>
            <span className="text-xs text-slate-400 font-semibold uppercase">Mock Test Percentile</span>
            <div className="text-xl font-bold text-[#14243A]">94.2% (Tier 1)</div>
            <span className="text-[10px] text-slate-400">All India Mock Rank: #48</span>
          </div>
        </div>

        <div className="p-5 rounded-2xl bg-white border border-slate-200/90 shadow-2xs flex items-center gap-4">
          <div className="p-3 rounded-xl bg-emerald-50 text-emerald-600">
            <BookMarked className="w-6 h-6" />
          </div>
          <div>
            <span className="text-xs text-slate-400 font-semibold uppercase">BNS Mastery</span>
            <div className="text-xl font-bold text-[#14243A]">Level 3 Scholar</div>
            <span className="text-[10px] text-slate-400">358 Sections Mapped</span>
          </div>
        </div>
      </div>

      {/* Tabs navigation */}
      <div className="flex border-b border-slate-200">
        <button
          type="button"
          onClick={() => setActiveTab('curriculum')}
          className={`py-3 px-4 font-semibold text-xs sm:text-sm border-b-2 cursor-pointer transition-colors ${
            activeTab === 'curriculum'
              ? 'border-[#315E91] text-[#315E91]'
              : 'border-transparent text-slate-500 hover:text-slate-800'
          }`}
        >
          Core Legal Subjects ({subjects.length})
        </button>
        <button
          type="button"
          onClick={() => setActiveTab('mcq')}
          className={`py-3 px-4 font-semibold text-xs sm:text-sm border-b-2 cursor-pointer transition-colors ${
            activeTab === 'mcq'
              ? 'border-[#315E91] text-[#315E91]'
              : 'border-transparent text-slate-500 hover:text-slate-800'
          }`}
        >
          Judiciary MCQ Simulator ({mcqs.length})
        </button>
      </div>

      {/* Curriculum View */}
      {activeTab === 'curriculum' && (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
          {subjects.map((sub) => (
            <div
              key={sub.id}
              className="p-6 rounded-2xl bg-white border border-slate-200/90 shadow-2xs space-y-4 hover:shadow-md transition-shadow"
            >
              <div className="flex items-start justify-between">
                <div>
                  <span className="text-xs font-mono font-bold text-[#315E91]">{sub.code}</span>
                  <h3 className="text-base font-bold text-[#14243A] mt-0.5">{sub.name}</h3>
                </div>
                <Badge variant="gold" size="sm">
                  {sub.completionPercentage}% Done
                </Badge>
              </div>

              {/* Progress Bar */}
              <div className="w-full bg-slate-100 h-2 rounded-full overflow-hidden">
                <div
                  className="bg-[#315E91] h-full rounded-full transition-all duration-300"
                  style={{ width: `${sub.completionPercentage}%` }}
                />
              </div>

              {/* Topic Highlights */}
              <div className="space-y-1.5 pt-2">
                <span className="text-xs font-bold text-slate-400 uppercase tracking-wider block">
                  Key Modules:
                </span>
                {sub.topics.map((t, idx) => (
                  <div key={idx} className="flex items-center gap-2 text-xs text-slate-700">
                    <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600 shrink-0" />
                    <span>{t}</span>
                  </div>
                ))}
              </div>

              <div className="pt-3 border-t border-slate-100 flex items-center justify-between text-xs">
                <span className="text-slate-400">{sub.modulesCount} interactive lessons</span>
                <button
                  type="button"
                  className="font-bold text-[#315E91] hover:underline flex items-center gap-1"
                >
                  Continue Subject &rarr;
                </button>
              </div>
            </div>
          ))}
        </div>
      )}

      {/* Judiciary MCQ Practice View */}
      {activeTab === 'mcq' && (
        <div className="space-y-6">
          <div className="p-4 rounded-xl bg-slate-50 border border-slate-200 flex items-center justify-between">
            <span className="text-xs font-semibold text-slate-700">
              Judicial Services Preliminary Mock Questions &bull; Immediate statutory feedback
            </span>
            <Button
              variant="outline"
              size="sm"
              icon={RotateCcw}
              onClick={() => setSelectedAnswers({})}
            >
              Reset Answers
            </Button>
          </div>

          <div className="space-y-6">
            {mcqs.map((q, idx) => {
              const selectedOpt = selectedAnswers[q.id];
              const isAnswered = selectedOpt !== undefined;
              const isCorrect = isAnswered && selectedOpt === q.correctIndex;

              return (
                <div
                  key={q.id}
                  className="p-6 rounded-2xl bg-white border border-slate-200/90 shadow-2xs space-y-4"
                >
                  <div className="flex items-start justify-between gap-4">
                    <h4 className="text-sm sm:text-base font-bold text-[#14243A]">
                      <span className="text-[#315E91] mr-2">Q{idx + 1}.</span>
                      {q.question}
                    </h4>
                    {isAnswered && (
                      <Badge variant={isCorrect ? 'success' : 'danger'} size="sm">
                        {isCorrect ? 'Correct' : 'Incorrect'}
                      </Badge>
                    )}
                  </div>

                  {/* Options */}
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                    {q.options.map((opt, optIdx) => {
                      let btnStyle = 'bg-white border-slate-200 text-slate-700 hover:bg-slate-50';

                      if (isAnswered) {
                        if (optIdx === q.correctIndex) {
                          btnStyle = 'bg-emerald-50 border-emerald-300 text-emerald-900 font-semibold ring-1 ring-emerald-300';
                        } else if (optIdx === selectedOpt) {
                          btnStyle = 'bg-rose-50 border-rose-300 text-rose-900 font-semibold';
                        } else {
                          btnStyle = 'bg-slate-50 border-slate-200 text-slate-400 opacity-60';
                        }
                      }

                      return (
                        <button
                          key={optIdx}
                          type="button"
                          disabled={isAnswered}
                          onClick={() => handleSelectOption(q.id, optIdx)}
                          className={`p-3.5 rounded-xl border text-xs text-left transition-all flex items-center justify-between cursor-pointer ${btnStyle}`}
                        >
                          <span>{opt}</span>
                          {isAnswered && optIdx === q.correctIndex && (
                            <Check className="w-4 h-4 text-emerald-600 shrink-0" />
                          )}
                          {isAnswered && optIdx === selectedOpt && !isCorrect && (
                            <X className="w-4 h-4 text-rose-600 shrink-0" />
                          )}
                        </button>
                      );
                    })}
                  </div>

                  {/* Explanation Accordion if answered */}
                  {isAnswered && (
                    <div className="p-4 rounded-xl bg-slate-50 border border-slate-200 text-xs text-slate-700 space-y-1">
                      <span className="font-bold text-[#14243A] block">Judicial Explanation:</span>
                      <p className="leading-relaxed">{q.explanation}</p>
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        </div>
      )}
    </div>
  );
}
