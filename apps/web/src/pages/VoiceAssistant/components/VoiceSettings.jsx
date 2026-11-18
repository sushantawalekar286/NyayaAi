import React from 'react';
import {
  Globe,
  Sliders,
  ShieldCheck,
  Zap,
  Volume2,
} from 'lucide-react';

const LANGUAGES = [
  { id: 'English', label: 'English (Indian Lexicon)' },
  { id: 'Hindi', label: 'हिन्दी (Hindi)' },
  { id: 'Marathi', label: 'मराठी (Marathi)' },
  { id: 'Bengali', label: 'বাংলা (Bengali)' },
  { id: 'Tamil', label: 'தமிழ் (Tamil)' },
  { id: 'Telugu', label: 'తెలుగు (Telugu)' },
  { id: 'Gujarati', label: 'ગુજરાતી (Gujarati)' },
];

export default function VoiceSettings({
  selectedLanguage = 'English',
  onLanguageChange,
  speechSpeed = '1.0x',
  onSpeedChange,
  noiseSuppression = true,
  onToggleNoiseSuppression,
}) {
  return (
    <div className="p-4 sm:p-5 rounded-2xl bg-white border border-slate-200/90 shadow-2xs space-y-4 text-xs">
      <div className="flex items-center justify-between pb-2 border-b border-slate-100">
        <h4 className="font-bold text-[#14243A] text-xs uppercase tracking-wider flex items-center gap-1.5">
          <Sliders className="w-3.5 h-3.5 text-[#315E91]" />
          <span>Acoustic & Conversational Settings</span>
        </h4>
        <span className="text-[10px] font-mono text-emerald-700 bg-emerald-50 px-2 py-0.5 rounded border border-emerald-200 flex items-center gap-1">
          <Zap className="w-3 h-3 text-emerald-600" />
          <span>Sub-300ms Pipeline</span>
        </span>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
        {/* Language selector */}
        <div>
          <label className="block text-[11px] font-bold uppercase tracking-wider text-slate-500 mb-1 flex items-center gap-1">
            <Globe className="w-3 h-3 text-[#315E91]" />
            <span>Voice Language</span>
          </label>
          <select
            value={selectedLanguage}
            onChange={(e) => onLanguageChange(e.target.value)}
            className="w-full text-xs rounded-lg border border-slate-300 bg-white p-2 text-slate-800 focus:outline-none focus:border-[#315E91]"
          >
            {LANGUAGES.map((lang) => (
              <option key={lang.id} value={lang.id}>
                {lang.label}
              </option>
            ))}
          </select>
        </div>

        {/* Speed selector */}
        <div>
          <label className="block text-[11px] font-bold uppercase tracking-wider text-slate-500 mb-1 flex items-center gap-1">
            <Volume2 className="w-3 h-3 text-[#315E91]" />
            <span>Cadence Speed</span>
          </label>
          <select
            value={speechSpeed}
            onChange={(e) => onSpeedChange(e.target.value)}
            className="w-full text-xs rounded-lg border border-slate-300 bg-white p-2 text-slate-800 focus:outline-none focus:border-[#315E91]"
          >
            <option value="0.85x">0.85x (Deliberate)</option>
            <option value="1.0x">1.0x (Standard)</option>
            <option value="1.15x">1.15x (Brisk)</option>
          </select>
        </div>

        {/* Noise Suppression */}
        <div>
          <label className="block text-[11px] font-bold uppercase tracking-wider text-slate-500 mb-1 flex items-center gap-1">
            <ShieldCheck className="w-3 h-3 text-[#315E91]" />
            <span>Noise Suppression</span>
          </label>
          <button
            type="button"
            onClick={() => onToggleNoiseSuppression(!noiseSuppression)}
            className={`w-full py-2 px-3 rounded-lg border text-xs font-semibold flex items-center justify-between transition-colors cursor-pointer ${
              noiseSuppression
                ? 'bg-emerald-50 border-emerald-300 text-emerald-800'
                : 'bg-slate-100 border-slate-300 text-slate-600'
            }`}
          >
            <span>{noiseSuppression ? 'Active (High-pass + Gate)' : 'Disabled'}</span>
            <span className={`w-2 h-2 rounded-full ${noiseSuppression ? 'bg-emerald-500' : 'bg-slate-400'}`} />
          </button>
        </div>
      </div>
    </div>
  );
}
