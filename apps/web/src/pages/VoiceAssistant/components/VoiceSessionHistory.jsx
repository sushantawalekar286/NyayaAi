import React, { useState, useEffect } from 'react';
import {
  Clock,
  MessageSquare,
  FileText,
  Calendar,
  Zap,
  Globe,
  ChevronRight,
} from 'lucide-react';
import Modal from '../../../components/common/Modal';
import Button from '../../../components/common/Button';
import voiceService from '../../../services/voice.service';

export default function VoiceSessionHistory({
  isOpen,
  onClose,
  refreshTrigger = 0,
}) {
  const [sessions, setSessions] = useState([]);
  const [loading, setLoading] = useState(false);
  const [selectedTranscript, setSelectedTranscript] = useState(null);

  useEffect(() => {
    if (isOpen) {
      loadSessions();
    }
  }, [isOpen, refreshTrigger]);

  const loadSessions = async () => {
    setLoading(true);
    try {
      const data = await voiceService.getVoiceSessions({ limit: 20 });
      setSessions(Array.isArray(data) ? data : []);
    } catch (err) {
      console.warn('Failed to load voice sessions:', err);
    } finally {
      setLoading(false);
    }
  };

  const handleOpenTranscript = async (s) => {
    try {
      const res = await voiceService.getVoiceSessionTranscript(s.sessionId);
      setSelectedTranscript(res);
    } catch (err) {
      console.error('Failed to load transcript:', err);
    }
  };

  if (!isOpen) return null;

  return (
    <>
      <Modal
        isOpen={isOpen}
        onClose={onClose}
        title="Voice Session History"
        subtitle="Review verified audio conversation transcripts and latency diagnostic metrics"
      >
        <div className="space-y-4 text-xs">
          {loading ? (
            <div className="p-8 text-center text-slate-400">Loading voice history...</div>
          ) : sessions.length === 0 ? (
            <div className="p-8 text-center text-slate-400">
              No voice conversations recorded yet. Start a session to generate transcripts.
            </div>
          ) : (
            <div className="space-y-2.5 max-h-80 overflow-y-auto">
              {sessions.map((s) => (
                <div
                  key={s._id || s.sessionId}
                  className="p-3.5 rounded-xl border border-slate-200 hover:border-[#315E91] bg-slate-50 transition-all flex items-center justify-between gap-3"
                >
                  <div className="space-y-1">
                    <div className="flex items-center gap-2">
                      <span className="font-bold text-[#14243A]">
                        Session {s.sessionId.slice(-8)}
                      </span>
                      <span className="text-[10px] bg-slate-200 text-slate-700 px-1.5 py-0.5 rounded font-medium">
                        {s.language || 'English'}
                      </span>
                    </div>

                    <div className="flex items-center gap-3 text-[11px] text-slate-500 font-mono">
                      <span>
                        {new Date(s.startedAt).toLocaleDateString([], {
                          month: 'short',
                          day: 'numeric',
                        })}
                      </span>
                      <span>&bull;</span>
                      <span>{s.durationSeconds || 0}s duration</span>
                      <span>&bull;</span>
                      <span>{s.turns?.length || 0} turns</span>
                    </div>
                  </div>

                  <Button
                    variant="ghost"
                    size="xs"
                    onClick={() => handleOpenTranscript(s)}
                    className="flex items-center gap-1 shrink-0"
                  >
                    <span>Transcript</span>
                    <ChevronRight className="w-3.5 h-3.5" />
                  </Button>
                </div>
              ))}
            </div>
          )}

          <div className="pt-2 border-t border-slate-100 flex justify-end">
            <Button variant="ghost" size="sm" onClick={onClose}>
              Close
            </Button>
          </div>
        </div>
      </Modal>

      {/* Transcript Detail Modal */}
      {selectedTranscript && (
        <Modal
          isOpen={Boolean(selectedTranscript)}
          onClose={() => setSelectedTranscript(null)}
          title={`Transcript for Session ${selectedTranscript.sessionId?.slice(-8)}`}
          subtitle={`${selectedTranscript.language} • ${selectedTranscript.durationSeconds}s duration`}
        >
          <div className="space-y-4 text-xs max-h-96 overflow-y-auto">
            {selectedTranscript.turns?.map((t, idx) => (
              <div
                key={idx}
                className={`p-3 rounded-xl border ${
                  t.role === 'user'
                    ? 'bg-blue-50/70 border-blue-200 text-[#14243A]'
                    : 'bg-white border-slate-200 text-slate-800'
                }`}
              >
                <div className="flex items-center justify-between text-[10px] font-bold mb-1">
                  <span className={t.role === 'user' ? 'text-[#315E91]' : 'text-[#C49A52]'}>
                    {t.role === 'user' ? 'Advocate / Citizen' : 'NyayaAI Spoken Response'}
                  </span>
                  {t.timestamp && (
                    <span className="text-slate-400 font-mono">
                      {new Date(
                        typeof t.timestamp === 'number' ? t.timestamp * 1000 : t.timestamp
                      ).toLocaleTimeString()}
                    </span>
                  )}
                </div>
                <p className="whitespace-pre-wrap leading-relaxed">{t.transcript}</p>
              </div>
            ))}
          </div>
        </Modal>
      )}
    </>
  );
}
