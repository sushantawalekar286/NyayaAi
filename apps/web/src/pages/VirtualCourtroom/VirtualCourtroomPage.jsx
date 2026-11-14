import React, { useState } from 'react';
import {
  Gavel,
  Scale,
  Send,
  Clock,
  Sparkles,
  Award,
  AlertCircle,
  FileText,
  RotateCcw,
  CheckCircle2,
  Users,
} from 'lucide-react';
import PageHeader from '../../components/common/PageHeader';
import Button from '../../components/common/Button';
import Badge from '../../components/common/Badge';
import Card, { CardHeader, CardTitle, CardBody, CardFooter } from '../../components/common/Card';

export default function VirtualCourtroomPage() {
  const [sessionScenario, setSessionScenario] = useState('bail_hearing');
  const [userRole, setUserRole] = useState('defence'); // 'defence' | 'prosecution'
  const [argumentInput, setArgumentInput] = useState('');
  const [transcript, setTranscript] = useState([
    {
      speaker: 'Presiding Judge',
      role: 'bench',
      text: 'Court is now in session. Case No. BA/1042/2024. Application for regular bail under Section 480 BNSS. Learned counsel for the applicant, please address the court on the nature of the recovery and why custody is no longer required.',
      timestamp: '11:00 AM',
    },
    {
      speaker: 'Prosecution Counsel (APP)',
      role: 'prosecution',
      text: 'May it please Your Honour. The applicant is the prime conspirator in an organized fraudulent investment syndicate involving over ₹2.4 Crores. Forensic accounting reveals multiple forged account statements. Release on bail at this initial juncture will lead to tampering of digital evidence.',
      timestamp: '11:02 AM',
    },
  ]);
  const [feedbackReport, setFeedbackReport] = useState({
    score: '84/100 (Merit Grade A)',
    strengths: [
      'Accurate reference to Section 35(3) BNSS notice requirement.',
      'Appropriate reliance on the Satender Kumar Antil (2022) ruling.',
      'Maintained respectful court demeanor ("May it please Your Honour").',
    ],
    improvements: [
      'Address the prosecution’s specific allegation regarding digital forensics.',
      'Clarify willingness of applicant to deposit passport and provide local solvent sureties.',
    ],
  });

  const handleArgumentSubmit = (e) => {
    e.preventDefault();
    if (!argumentInput.trim()) return;

    const newArg = {
      speaker: userRole === 'defence' ? 'Defence Counsel (You)' : 'Prosecution Counsel (You)',
      role: userRole,
      text: argumentInput.trim(),
      timestamp: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
    };

    setTranscript((prev) => [...prev, newArg]);
    setArgumentInput('');

    // Simulate judicial feedback response
    setTimeout(() => {
      const judgeResponse = {
        speaker: 'Presiding Judge',
        role: 'bench',
        text: 'Counsel, the court has noted your argument on non-custodial investigation under the Arnesh Kumar doctrine. However, what conditions are you proposing to ensure the applicant does not influence key prosecution witnesses?',
        timestamp: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
      };
      setTranscript((prev) => [...prev, judgeResponse]);
    }, 1000);
  };

  return (
    <div className="space-y-6 animate-in fade-in duration-200">
      <PageHeader
        title="AI Virtual Courtroom"
        subtitle="Simulated oral argument arena for moot court preparation, bail hearings, and judicial interrogation practice."
        breadcrumbs={[{ label: 'Virtual Courtroom' }]}
        badge={
          <Badge variant="gold" size="sm">
            Educational Simulation Arena
          </Badge>
        }
      />

      {/* Warning Notice Banner */}
      <div className="p-3.5 rounded-xl bg-amber-50 border border-amber-200 text-xs text-amber-900 flex items-center gap-2">
        <AlertCircle className="w-4 h-4 text-amber-600 shrink-0" />
        <span>
          <strong>Educational Practice Tool:</strong> Simulated judicial bench responses are generated for trial advocacy training and pedagogical moot preparation only.
        </span>
      </div>

      {/* Bench & Counsel Status Bar */}
      <div className="p-4 rounded-2xl bg-white border border-slate-200/90 shadow-2xs flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4">
        <div className="flex items-center gap-3">
          <div className="p-2.5 rounded-xl bg-[#14243A] text-white">
            <Gavel className="w-5 h-5 text-[#C49A52]" />
          </div>
          <div>
            <div className="flex items-center gap-2">
              <span className="text-xs font-bold text-[#14243A]">Roster: Court No. 3</span>
              <Badge variant="primary" size="sm">
                Case No: BA/1042/2024
              </Badge>
            </div>
            <p className="text-xs text-slate-500 mt-0.5">
              Matter: Bail Application under Section 480 BNSS 2023 &bull; Single Judge Roster
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2">
          <span className="text-xs font-semibold text-slate-500">Your Counsel Role:</span>
          <div className="flex rounded-lg bg-slate-100 p-1 text-xs font-medium">
            <button
              type="button"
              onClick={() => setUserRole('defence')}
              className={`px-3 py-1 rounded-md transition-colors cursor-pointer ${
                userRole === 'defence' ? 'bg-white text-[#14243A] font-bold shadow-2xs' : 'text-slate-600'
              }`}
            >
              Defence Counsel
            </button>
            <button
              type="button"
              onClick={() => setUserRole('prosecution')}
              className={`px-3 py-1 rounded-md transition-colors cursor-pointer ${
                userRole === 'prosecution' ? 'bg-white text-[#14243A] font-bold shadow-2xs' : 'text-slate-600'
              }`}
            >
              Prosecution (APP)
            </button>
          </div>
        </div>
      </div>

      {/* Courtroom Arena Layout: Left Transcript & Right Performance Analytics */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        {/* Left: Proceedings Transcript & Oral Argument Input */}
        <div className="lg:col-span-2 space-y-4">
          <div className="rounded-2xl bg-white border border-slate-200/90 shadow-sm flex flex-col h-[520px]">
            {/* Transcript Header */}
            <div className="px-5 py-3 border-b border-slate-100 flex items-center justify-between bg-slate-50/50">
              <span className="text-xs font-bold text-slate-700 uppercase tracking-wider">
                Verbatim Hearing Transcript
              </span>
              <span className="text-xs font-mono text-slate-400">Hearing Timer: 08m 42s</span>
            </div>

            {/* Scrollable Dialogue */}
            <div className="flex-1 overflow-y-auto p-5 space-y-4 bg-slate-50/30">
              {transcript.map((msg, idx) => {
                const isBench = msg.role === 'bench';
                const isProsecution = msg.role === 'prosecution';
                return (
                  <div
                    key={idx}
                    className={`p-4 rounded-xl border text-xs sm:text-sm space-y-1.5 ${
                      isBench
                        ? 'bg-amber-50/60 border-amber-200 text-slate-900'
                        : isProsecution
                        ? 'bg-rose-50/50 border-rose-200 text-slate-900'
                        : 'bg-blue-50/50 border-blue-200 text-slate-900'
                    }`}
                  >
                    <div className="flex items-center justify-between">
                      <span className="font-bold text-xs uppercase tracking-wide flex items-center gap-1.5">
                        {isBench ? (
                          <Gavel className="w-3.5 h-3.5 text-amber-700" />
                        ) : (
                          <Scale className="w-3.5 h-3.5 text-[#315E91]" />
                        )}
                        <span className={isBench ? 'text-amber-900' : 'text-[#14243A]'}>
                          {msg.speaker}
                        </span>
                      </span>
                      <span className="text-[10px] text-slate-400 font-mono">{msg.timestamp}</span>
                    </div>
                    <p className="text-xs text-slate-700 leading-relaxed font-sans">{msg.text}</p>
                  </div>
                );
              })}
            </div>

            {/* Counsel Argument Input Form */}
            <div className="p-4 border-t border-slate-200 bg-white">
              <form onSubmit={handleArgumentSubmit} className="flex gap-2">
                <input
                  type="text"
                  value={argumentInput}
                  onChange={(e) => setArgumentInput(e.target.value)}
                  placeholder="Draft your oral submission (e.g. May it please Your Honour, under Section 480 BNSS, bail is the rule...)"
                  className="flex-1 px-4 py-2.5 rounded-xl border border-slate-300 text-xs text-slate-900 placeholder:text-slate-400 focus:outline-none focus:border-[#315E91]"
                />
                <Button type="submit" variant="primary" size="sm" icon={Send}>
                  Submit Argument
                </Button>
              </form>
            </div>
          </div>
        </div>

        {/* Right: Real-time Advocate Performance Feedback */}
        <div className="space-y-4">
          <Card>
            <CardHeader>
              <div className="flex items-center gap-2">
                <Award className="w-5 h-5 text-[#C49A52]" />
                <CardTitle subtitle="Simulated Moot Performance Score">
                  Advocacy Assessment
                </CardTitle>
              </div>
            </CardHeader>

            <CardBody className="space-y-4">
              <div className="p-4 rounded-xl bg-slate-50 border border-slate-200 text-center">
                <span className="text-xs uppercase font-bold text-slate-500 tracking-wider">
                  Composite Advocacy Score
                </span>
                <div className="text-2xl font-black text-[#14243A] mt-1">
                  {feedbackReport.score}
                </div>
              </div>

              <div>
                <h4 className="text-xs font-bold uppercase tracking-wider text-emerald-800 mb-2 flex items-center gap-1.5">
                  <CheckCircle2 className="w-4 h-4 text-emerald-600" />
                  <span>Observed Strengths:</span>
                </h4>
                <ul className="space-y-1.5 text-xs text-slate-600">
                  {feedbackReport.strengths.map((str, idx) => (
                    <li key={idx} className="flex items-start gap-2">
                      <span className="text-emerald-500 font-bold">&bull;</span>
                      <span>{str}</span>
                    </li>
                  ))}
                </ul>
              </div>

              <div className="pt-2 border-t border-slate-100">
                <h4 className="text-xs font-bold uppercase tracking-wider text-amber-800 mb-2 flex items-center gap-1.5">
                  <AlertCircle className="w-4 h-4 text-amber-600" />
                  <span>Advocacy Improvements:</span>
                </h4>
                <ul className="space-y-1.5 text-xs text-slate-600">
                  {feedbackReport.improvements.map((imp, idx) => (
                    <li key={idx} className="flex items-start gap-2">
                      <span className="text-amber-500 font-bold">&bull;</span>
                      <span>{imp}</span>
                    </li>
                  ))}
                </ul>
              </div>
            </CardBody>

            <CardFooter>
              <Button
                variant="outline"
                size="sm"
                className="w-full text-xs"
                onClick={() =>
                  setTranscript([
                    {
                      speaker: 'Presiding Judge',
                      role: 'bench',
                      text: 'New session initiated. Counsel, state your preliminary prayer.',
                      timestamp: 'Just now',
                    },
                  ])
                }
              >
                Reset Courtroom Simulation
              </Button>
            </CardFooter>
          </Card>
        </div>
      </div>
    </div>
  );
}
