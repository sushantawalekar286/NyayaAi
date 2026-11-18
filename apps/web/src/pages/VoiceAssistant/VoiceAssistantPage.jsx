import React, { useState, useEffect, useRef, useCallback } from 'react';
import {
  Radio,
  History,
  Sliders,
  ShieldAlert,
  Sparkles,
  Scale,
  AlertTriangle,
  FolderGit2,
} from 'lucide-react';
import PageHeader from '../../components/common/PageHeader';
import Button from '../../components/common/Button';
import Badge from '../../components/common/Badge';

// Modular Voice Components
import VoiceSessionPanel from './components/VoiceSessionPanel';
import LiveTranscript from './components/LiveTranscript';
import VoiceSettings from './components/VoiceSettings';
import VoiceSessionHistory from './components/VoiceSessionHistory';
import voiceService from '../../services/voice.service';
import caseService from '../../services/case.service';

export default function VoiceAssistantPage() {
  const [sessionActive, setSessionActive] = useState(false);
  const [sessionState, setSessionState] = useState('idle'); // 'idle', 'connecting', 'listening', 'user_speaking', 'processing', 'ai_generating', 'ai_speaking', 'interrupted'
  const [selectedLanguage, setSelectedLanguage] = useState('English');
  const [speechSpeed, setSpeechSpeed] = useState('1.0x');
  const [noiseSuppression, setNoiseSuppression] = useState(true);
  const [isMuted, setIsMuted] = useState(false);

  // Case Context
  const [userCases, setUserCases] = useState([]);
  const [selectedCaseId, setSelectedCaseId] = useState('');

  // Transcripts & Visual Sources
  const [turns, setTurns] = useState([]);
  const [partialTranscript, setPartialTranscript] = useState('');
  const [visualSources, setVisualSources] = useState(null);
  const [latencyMetrics, setLatencyMetrics] = useState({});
  const [historyOpen, setHistoryOpen] = useState(false);
  const [errorMsg, setErrorMsg] = useState(null);

  // Audio & WebSocket refs
  const audioContextRef = useRef(null);
  const mediaStreamRef = useRef(null);
  const analyserNodeRef = useRef(null);
  const scriptProcessorRef = useRef(null);
  const socketRef = useRef(null);
  const currentSessionIdRef = useRef(null);
  const activeAudioSourcesRef = useRef([]);
  const nextPlayTimeRef = useRef(0);

  // Load cases on mount
  useEffect(() => {
    loadUserCases();
  }, []);

  const loadUserCases = async () => {
    try {
      const res = await caseService.getCases({ limit: 50 });
      setUserCases(res?.data?.cases || res?.cases || []);
    } catch {
      // Ignore if unauthenticated
    }
  };

  // Helper to stop all playing audio immediately on barge-in
  const flushAudioBuffers = useCallback(() => {
    activeAudioSourcesRef.current.forEach((src) => {
      try {
        src.stop();
        src.disconnect();
      } catch {
        // Source might already have finished
      }
    });
    activeAudioSourcesRef.current = [];
    nextPlayTimeRef.current = 0;
  }, []);

  // Play incoming PCM chunk incrementally
  const playPcmChunk = useCallback((base64Pcm) => {
    if (!audioContextRef.current) return;
    const ctx = audioContextRef.current;
    if (ctx.state === 'suspended') {
      ctx.resume();
    }

    try {
      const binaryString = atob(base64Pcm);
      const len = binaryString.length;
      const bytes = new Uint8Array(len);
      for (let i = 0; i < len; i++) {
        bytes[i] = binaryString.charCodeAt(i);
      }

      const int16Array = new Int16Array(bytes.buffer);
      const float32Array = new Float32Array(int16Array.length);
      for (let i = 0; i < int16Array.length; i++) {
        float32Array[i] = int16Array[i] / 32768.0;
      }

      const audioBuffer = ctx.createBuffer(1, float32Array.length, 16000);
      audioBuffer.getChannelData(0).set(float32Array);

      const source = ctx.createBufferSource();
      source.buffer = audioBuffer;
      source.connect(analyserNodeRef.current || ctx.destination);
      if (analyserNodeRef.current) {
        analyserNodeRef.current.connect(ctx.destination);
      }

      const now = ctx.currentTime;
      const startTime = Math.max(now, nextPlayTimeRef.current);
      source.start(startTime);
      nextPlayTimeRef.current = startTime + audioBuffer.duration;

      activeAudioSourcesRef.current.push(source);
      source.onended = () => {
        activeAudioSourcesRef.current = activeAudioSourcesRef.current.filter((s) => s !== source);
      };
    } catch (e) {
      console.warn('Error playing PCM audio chunk:', e);
    }
  }, []);

  // Start real-time voice session
  const startSession = async () => {
    setErrorMsg(null);
    setSessionState('connecting');

    try {
      // 1. Initialize AudioContext and Microphone
      const AudioCtx = window.AudioContext || window.webkitAudioContext;
      const audioCtx = new AudioCtx({ sampleRate: 16000 });
      audioContextRef.current = audioCtx;

      const stream = await navigator.mediaDevices.getUserMedia({
        audio: {
          echoCancellation: true,
          noiseSuppression: noiseSuppression,
          autoGainControl: true,
          sampleRate: 16000,
        },
      });
      mediaStreamRef.current = stream;

      const analyser = audioCtx.createAnalyser();
      analyser.fftSize = 128;
      analyserNodeRef.current = analyser;

      const sourceNode = audioCtx.createMediaStreamSource(stream);
      sourceNode.connect(analyser);

      // ScriptProcessor for PCM extraction
      const processor = audioCtx.createScriptProcessor(2048, 1, 1);
      scriptProcessorRef.current = processor;
      sourceNode.connect(processor);
      processor.connect(audioCtx.destination);

      // 2. Create server voice session
      const sessionDoc = await voiceService.createVoiceSession({
        language: selectedLanguage,
        caseId: selectedCaseId || null,
        browserAudioConstraints: {
          noiseSuppression,
          echoCancellation: true,
        },
      });

      const sId = sessionDoc.sessionId;
      currentSessionIdRef.current = sId;

      // 3. Connect real-time WebSocket
      const ws = voiceService.createWebSocketConnection(sId);
      socketRef.current = ws;

      ws.onopen = () => {
        setSessionActive(true);
        setSessionState('listening');
        ws.send(
          JSON.stringify({
            event: 'init',
            language: selectedLanguage,
            caseId: selectedCaseId || null,
          })
        );
      };

      ws.onmessage = (event) => {
        try {
          const data = JSON.parse(event.data);
          const type = data.event;

          if (type === 'state_change') {
            setSessionState(data.state);
            if (data.state === 'user_speaking') {
              flushAudioBuffers();
            }
          } else if (type === 'partial_transcript') {
            setPartialTranscript(data.text);
          } else if (type === 'final_transcript') {
            setPartialTranscript('');
            setTurns((prev) => [
              ...prev,
              {
                turnId: data.turnId || `turn_${Date.now()}`,
                role: 'user',
                transcript: data.text,
                timestamp: Date.now() / 1000,
              },
            ]);
          } else if (type === 'visual_sources') {
            setVisualSources(data);
          } else if (type === 'audio_chunk') {
            if (data.audio) {
              playPcmChunk(data.audio);
            }
          } else if (type === 'turn_complete') {
            setTurns((prev) => [
              ...prev,
              {
                turnId: `turn_${Date.now()}_ai`,
                role: 'assistant',
                transcript: data.transcript,
                timestamp: Date.now() / 1000,
                sources: visualSources?.sources,
              },
            ]);
            if (data.latencyMetrics) {
              setLatencyMetrics(data.latencyMetrics);
            }
          } else if (type === 'interrupted') {
            flushAudioBuffers();
            setSessionState('interrupted');
            setTimeout(() => setSessionState('listening'), 300);
          }
        } catch {
          // Non-JSON message
        }
      };

      ws.onerror = (err) => {
        console.error('Voice WebSocket error:', err);
        setErrorMsg('Voice assistant WebSocket error. Check network connection.');
      };

      ws.onclose = () => {
        setSessionActive(false);
        setSessionState('idle');
      };

      // 4. Stream microphone PCM frames over WebSocket
      processor.onaudioprocess = (e) => {
        if (isMuted || ws.readyState !== WebSocket.OPEN) return;

        const inputData = e.inputBuffer.getChannelData(0);
        // Convert Float32 to 16-bit PCM
        const pcm16 = new Int16Array(inputData.length);
        for (let i = 0; i < inputData.length; i++) {
          const s = Math.max(-1, Math.min(1, inputData[i]));
          pcm16[i] = s < 0 ? s * 0x8000 : s * 0x7fff;
        }

        ws.send(pcm16.buffer);
      };
    } catch (err) {
      console.error('Failed to start voice session:', err);
      setSessionState('idle');
      setSessionActive(false);
      setErrorMsg(
        err.name === 'NotAllowedError'
          ? 'Microphone permission denied. Please allow microphone access in your browser.'
          : `Failed to initialize voice session: ${err.message}`
      );
    }
  };

  // End real-time voice session
  const stopSession = async () => {
    flushAudioBuffers();

    if (scriptProcessorRef.current) {
      scriptProcessorRef.current.disconnect();
      scriptProcessorRef.current = null;
    }
    if (mediaStreamRef.current) {
      mediaStreamRef.current.getTracks().forEach((track) => track.stop());
      mediaStreamRef.current = null;
    }
    if (audioContextRef.current) {
      audioContextRef.current.close().catch(() => {});
      audioContextRef.current = null;
    }

    if (socketRef.current && socketRef.current.readyState === WebSocket.OPEN) {
      socketRef.current.send(JSON.stringify({ event: 'end' }));
      socketRef.current.close();
      socketRef.current = null;
    }

    if (currentSessionIdRef.current) {
      try {
        await voiceService.endVoiceSession(currentSessionIdRef.current, {
          turns,
          latencyMetrics,
        });
      } catch (err) {
        console.warn('Failed to conclude session on server:', err);
      }
      currentSessionIdRef.current = null;
    }

    setSessionActive(false);
    setSessionState('idle');
  };

  // Explicit Barge-in Interruption
  const handleInterrupt = () => {
    flushAudioBuffers();
    setSessionState('interrupted');

    if (socketRef.current && socketRef.current.readyState === WebSocket.OPEN) {
      socketRef.current.send(
        JSON.stringify({
          event: 'interrupt',
          timestamp: Date.now(),
        })
      );
    }

    if (currentSessionIdRef.current) {
      voiceService.interruptVoiceSession(currentSessionIdRef.current).catch(() => {});
    }

    setTimeout(() => {
      setSessionState('listening');
    }, 250);
  };

  return (
    <div className="space-y-6 max-w-5xl mx-auto animate-in fade-in duration-200">
      <PageHeader
        title="Real-Time Full-Duplex Voice Assistant"
        subtitle="Low-latency voice-to-voice legal consultation with neural noise suppression and natural conversational barge-in."
        breadcrumbs={[{ label: 'Voice Assistant' }]}
        badge={
          <Badge variant="primary" size="sm">
            Phase 11 Full-Duplex Voice
          </Badge>
        }
        actions={
          <div className="flex items-center gap-2">
            <Button
              variant="secondary"
              size="sm"
              onClick={() => setHistoryOpen(true)}
              className="flex items-center gap-1.5"
            >
              <History className="w-3.5 h-3.5" />
              <span>Session History</span>
            </Button>
          </div>
        }
      />

      {/* Mandatory Bar Council Legal Disclaimer Banner */}
      <div className="p-3.5 rounded-xl bg-amber-50/80 border border-amber-200/90 flex items-start gap-3 text-xs text-amber-950">
        <ShieldAlert className="w-4 h-4 text-[#C49A52] shrink-0 mt-0.5" />
        <p className="leading-relaxed text-amber-900">
          <strong>Notice: </strong>
          NyayaAI provides automated legal information and research assistance. It does not constitute formal legal advice or a substitute for a qualified advocate. Verify all legal authorities and applicable provisions independently.
        </p>
      </div>

      {errorMsg && (
        <div className="p-4 rounded-xl bg-rose-50 border border-rose-200 text-rose-700 text-xs flex items-center gap-2">
          <AlertTriangle className="w-4 h-4 shrink-0 text-rose-600" />
          <span>{errorMsg}</span>
        </div>
      )}

      {/* Case Context Picker & Settings Grid */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
        {/* Case Linker */}
        <div className="p-4 rounded-2xl bg-white border border-slate-200 shadow-2xs space-y-1">
          <label className="block text-[11px] font-bold uppercase tracking-wider text-slate-500 flex items-center gap-1">
            <FolderGit2 className="w-3.5 h-3.5 text-[#315E91]" />
            <span>Case Workspace Context</span>
          </label>
          <select
            value={selectedCaseId}
            onChange={(e) => setSelectedCaseId(e.target.value)}
            disabled={sessionActive}
            className="w-full text-xs rounded-lg border border-slate-300 bg-white p-2 text-slate-800 focus:outline-none focus:border-[#315E91] disabled:bg-slate-100"
          >
            <option value="">General Indian Law (No Case Context)</option>
            {userCases.map((c) => (
              <option key={c._id || c.id} value={c._id || c.id}>
                {c.caseRefNumber ? `[${c.caseRefNumber}] ` : ''}
                {c.title}
              </option>
            ))}
          </select>
        </div>

        {/* Acoustic Settings in Span 2 */}
        <div className="sm:col-span-2">
          <VoiceSettings
            selectedLanguage={selectedLanguage}
            onLanguageChange={setSelectedLanguage}
            speechSpeed={speechSpeed}
            onSpeedChange={setSpeechSpeed}
            noiseSuppression={noiseSuppression}
            onToggleNoiseSuppression={setNoiseSuppression}
          />
        </div>
      </div>

      {/* Main Voice Session Panel and Live Transcript Grid */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
        {/* Voice Session Panel with Central Mic */}
        <VoiceSessionPanel
          sessionActive={sessionActive}
          state={sessionState}
          latencyMetrics={latencyMetrics}
          analyserNode={analyserNodeRef.current}
          isMuted={isMuted}
          onToggleSession={sessionActive ? stopSession : startSession}
          onToggleMute={() => setIsMuted(!isMuted)}
          onInterrupt={handleInterrupt}
        />

        {/* Real-Time Live Transcript */}
        <LiveTranscript
          turns={turns}
          partialTranscript={partialTranscript}
          state={sessionState}
          visualSources={visualSources}
        />
      </div>

      {/* Session History Modal */}
      {historyOpen && (
        <VoiceSessionHistory
          isOpen={historyOpen}
          onClose={() => setHistoryOpen(false)}
          refreshTrigger={turns.length}
        />
      )}
    </div>
  );
}