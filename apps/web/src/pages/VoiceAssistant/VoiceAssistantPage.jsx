import React, { useState } from 'react';
import {
  Mic,
  MicOff,
  Volume2,
  VolumeX,
  Play,
  Pause,
  RotateCcw,
  Globe,
  Sparkles,
  Scale,
  ShieldCheck,
  Radio,
} from 'lucide-react';
import PageHeader from '../../components/common/PageHeader';
import Button from '../../components/common/Button';
import Badge from '../../components/common/Badge';

export default function VoiceAssistantPage() {
  const [selectedLanguage, setSelectedLanguage] = useState('English');
  const [isRecording, setIsRecording] = useState(false);
  const [isPlayingAudio, setIsPlayingAudio] = useState(false);
  const [audioSpeed, setAudioSpeed] = useState('1.0x');
  const [transcription, setTranscription] = useState(
    'What are the mandatory procedures police must follow while arresting a woman under Bharatiya Nagarik Suraksha Sanhita?'
  );
  const [aiResponse, setAiResponse] = useState({
    title: 'Arrest of Women: Statutory Safeguards under Section 35 & 43 BNSS 2023',
    text: 'Under Section 43 of the BNSS, 2023 (formerly Section 46 CrPC), the arrest of a woman must strictly be made by a female police officer. No woman shall be arrested after sunset and before sunrise, except in extraordinary circumstances with prior written permission of the Judicial Magistrate First Class.',
    hindi: 'भारतीय नागरिक सुरक्षा संहिता (BNSS) की धारा 43 के अनुसार, किसी भी महिला की गिरफ्तारी केवल महिला पुलिस अधिकारी द्वारा ही की जा सकती है। असाधारण परिस्थितियों को छोड़कर सूर्यास्त के बाद और सूर्योदय से पहले किसी भी महिला को गिरफ्तार नहीं किया जा सकता।',
  });

  const languages = [
    { id: 'English', label: 'English', desc: 'Standard Legal English' },
    { id: 'Hindi', label: 'हिन्दी (Hindi)', desc: 'देवनागरी विधिक शब्दावली' },
    { id: 'Marathi', label: 'मराठी (Marathi)', desc: 'विधी व न्याय संज्ञान' },
  ];

  const toggleRecording = () => {
    if (!isRecording) {
      setIsRecording(true);
      setTranscription('Listening to your spoken legal inquiry...');
      setTimeout(() => {
        setIsRecording(false);
        if (selectedLanguage === 'Hindi') {
          setTranscription('क्या पुलिस किसी को बिना वारंट गिरफ्तार कर सकती है?');
        } else if (selectedLanguage === 'Marathi') {
          setTranscription('भाडेकरूचे कायदेशीर हक्क काय आहेत?');
        } else {
          setTranscription('Can police seize my smartphone without a magistrate search warrant under the new criminal laws?');
        }
      }, 2500);
    } else {
      setIsRecording(false);
    }
  };

  const togglePlayback = () => {
    setIsPlayingAudio(!isPlayingAudio);
  };

  return (
    <div className="space-y-6 max-w-4xl mx-auto animate-in fade-in duration-200">
      <PageHeader
        title="Multilingual Legal Voice AI"
        subtitle="Voice-first accessibility designed for Indian citizens, litigants, and vernacular language practitioners."
        breadcrumbs={[{ label: 'Voice Assistant' }]}
        badge={<Badge variant="gold" size="sm">Prototype Demonstration</Badge>}
      />

      {/* Language Selector Tabs */}
      <div className="p-4 rounded-2xl bg-white border border-slate-200 shadow-2xs flex flex-col sm:flex-row items-center justify-between gap-4">
        <div className="flex items-center gap-2">
          <Globe className="w-5 h-5 text-[#315E91]" />
          <div>
            <span className="text-xs font-bold text-[#14243A] block">Acoustic Legal Language:</span>
            <span className="text-[11px] text-slate-500">Select preferred communication medium</span>
          </div>
        </div>

        <div className="flex items-center gap-2">
          {languages.map((lang) => (
            <button
              key={lang.id}
              type="button"
              onClick={() => setSelectedLanguage(lang.id)}
              className={`px-3.5 py-1.5 rounded-xl text-xs font-semibold transition-all cursor-pointer ${
                selectedLanguage === lang.id
                  ? 'bg-[#14243A] text-white shadow-xs'
                  : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
              }`}
            >
              {lang.label}
            </button>
          ))}
        </div>
      </div>

      {/* Microphone Interaction Canvas */}
      <div className="p-10 rounded-3xl bg-gradient-to-b from-white to-slate-50 border border-slate-200 shadow-xl text-center space-y-6">
        {/* Status Indicator */}
        <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-slate-100 text-xs font-medium text-slate-600">
          <Radio className={`w-3.5 h-3.5 ${isRecording ? 'text-rose-500 animate-pulse' : 'text-slate-400'}`} />
          <span>{isRecording ? 'Listening & Acoustic Processing...' : 'Microphone Ready'}</span>
        </div>

        {/* Big Mic Button with Pulsing Wave */}
        <div className="relative flex items-center justify-center my-6">
          {isRecording && (
            <div className="absolute w-36 h-36 rounded-full bg-rose-500/20 animate-ping pointer-events-none" />
          )}

          <button
            type="button"
            onClick={toggleRecording}
            className={`relative z-10 w-28 h-28 rounded-full flex flex-col items-center justify-center text-white shadow-2xl transition-all duration-300 transform active:scale-95 cursor-pointer ${
              isRecording
                ? 'bg-rose-600 hover:bg-rose-700 ring-8 ring-rose-200'
                : 'bg-[#14243A] hover:bg-[#1E3452] ring-8 ring-slate-100'
            }`}
          >
            {isRecording ? <MicOff className="w-10 h-10" /> : <Mic className="w-10 h-10 text-[#C49A52]" />}
            <span className="text-[10px] font-bold uppercase tracking-wider mt-1">
              {isRecording ? 'Tap to Stop' : 'Tap to Speak'}
            </span>
          </button>
        </div>

        <p className="text-xs text-slate-500 max-w-sm mx-auto">
          Speak clearly into your microphone in {selectedLanguage}. Real-time noise cancellation and legal acoustic synthesis active.
        </p>

        {/* Simulated Waveform Visualizer */}
        <div className="flex items-center justify-center gap-1.5 h-10 max-w-xs mx-auto">
          {[40, 80, 20, 95, 60, 30, 85, 45, 70, 25, 90, 50].map((h, i) => (
            <div
              key={i}
              className={`w-1.5 rounded-full transition-all duration-150 ${
                isRecording || isPlayingAudio
                  ? 'bg-[#315E91] animate-pulse'
                  : 'bg-slate-200'
              }`}
              style={{ height: isRecording || isPlayingAudio ? `${h}%` : '20%' }}
            />
          ))}
        </div>
      </div>

      {/* Transcription Preview Box */}
      <div className="p-5 rounded-2xl bg-white border border-slate-200 shadow-2xs space-y-2">
        <div className="flex items-center justify-between text-xs text-slate-500 font-bold uppercase tracking-wider">
          <span>Live Speech-to-Text Transcription:</span>
          <span className="text-[#315E91] font-mono">Audio Confidence: 99.2%</span>
        </div>
        <p className="text-sm font-medium text-[#14243A] bg-slate-50 p-4 rounded-xl border border-slate-200/80 leading-relaxed font-sans">
          "{transcription}"
        </p>
      </div>

      {/* AI Voice Output & Synthesized Response */}
      <div className="p-6 rounded-2xl bg-white border border-slate-200 shadow-sm space-y-4">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2">
            <div className="p-1.5 rounded-lg bg-emerald-50 text-emerald-700">
              <Scale className="w-4 h-4" />
            </div>
            <h3 className="text-sm font-bold text-[#14243A]">
              {selectedLanguage === 'Hindi'
                ? 'विधिक समाधान (हिंदी प्रतिलेखन)'
                : aiResponse.title}
            </h3>
          </div>

          {/* Audio Player Controls */}
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={togglePlayback}
              className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#315E91] text-white text-xs font-semibold hover:bg-[#284D77] transition-colors cursor-pointer"
            >
              {isPlayingAudio ? <Pause className="w-3.5 h-3.5" /> : <Play className="w-3.5 h-3.5" />}
              <span>{isPlayingAudio ? 'Pause Voice' : 'Listen Output'}</span>
            </button>

            <button
              type="button"
              onClick={() => {
                setAudioSpeed(audioSpeed === '1.0x' ? '1.25x' : audioSpeed === '1.25x' ? '1.5x' : '1.0x');
              }}
              className="px-2 py-1 rounded-lg border border-slate-200 text-xs font-mono font-semibold text-slate-700 hover:bg-slate-50"
              title="Change speech playback speed"
            >
              {audioSpeed}
            </button>
          </div>
        </div>

        <p className="text-xs sm:text-sm text-slate-700 leading-relaxed bg-slate-50/70 p-4 rounded-xl border border-slate-200">
          {selectedLanguage === 'Hindi' ? aiResponse.hindi : aiResponse.text}
        </p>

        <div className="flex items-center gap-2 text-[11px] text-slate-400">
          <ShieldCheck className="w-3.5 h-3.5 text-emerald-600 shrink-0" />
          <span>Statutory source: Bharatiya Nagarik Suraksha Sanhita (BNSS 2023) Section 43 & Section 35</span>
        </div>
      </div>
    </div>
  );
}
