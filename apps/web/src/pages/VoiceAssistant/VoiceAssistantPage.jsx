import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  AlertCircle,
  History,
  Scale,
} from 'lucide-react';
import MicrophoneControl from './components/MicrophoneControl';
import LiveTranscript from './components/LiveTranscript';
import VoiceSessionHistory from './components/VoiceSessionHistory';
import voiceService from '../../services/voice.service';
import {
  base64ToUint8Array,
  computeFloat32Rms,
  createPcmWorkletUrl,
  decodeAudioData,
  float32ToInt16,
  resampleFloat32,
} from './audioUtils';

const SUPPORTED_LANGUAGES = [
  'English',
  'Hindi',
  'Marathi',
  'Bengali',
  'Tamil',
  'Telugu',
  'Gujarati',
];

const errorMessage = (error) => {
  const responseError = error?.response?.data?.error;
  if (typeof responseError === 'string') return responseError;
  return responseError?.message || error?.message || 'Unable to connect to Nyaya AI.';
};

export default function VoiceAssistantPage() {
  const [sessionActive, setSessionActive] = useState(false);
  const [sessionState, setSessionState] = useState('idle');
  const [selectedLanguage, setSelectedLanguage] = useState('English');
  const [isMuted, setIsMuted] = useState(false);
  const [turns, setTurns] = useState([]);
  const [partialTranscript, setPartialTranscript] = useState('');
  const [historyOpen, setHistoryOpen] = useState(false);
  const [errorMsg, setErrorMsg] = useState(null);
  const [isSpeaking, setIsSpeaking] = useState(false);

  // Persistent Web Audio Capture & Direct PCM Playback Refs (Campus Media pattern)
  const inputAudioContextRef = useRef(null);
  const outputAudioContextRef = useRef(null);
  const inputSourceRef = useRef(null);
  const workletNodeRef = useRef(null);
  const processorRef = useRef(null);
  const silentGainRef = useRef(null);
  const workletUrlRef = useRef(null);
  const mediaStreamRef = useRef(null);

  const sourceNodesRef = useRef(new Set());
  const nextStartTimeRef = useRef(0);

  // Persistent WebSocket & Session Lifecycle Refs
  const wsRef = useRef(null);
  const currentSessionIdRef = useRef(null);
  const sessionTokenRef = useRef(null);
  const sessionActiveRef = useRef(false);
  const isMutedRef = useRef(false);
  const isSpeakingRef = useRef(false);
  const turnsRef = useRef([]);
  const reconnectAttemptsRef = useRef(0);
  const latencyMetricsRef = useRef({});
  const streamingAiTurnIdRef = useRef(null);
  const currentUserTurnIdRef = useRef(null);
  const pendingSourcesRef = useRef([]);

  const stopAudioPlayback = useCallback(() => {
    sourceNodesRef.current.forEach((node) => {
      try {
        node.stop();
      } catch {
        // node may already have finished
      }
    });
    sourceNodesRef.current.clear();
    nextStartTimeRef.current = 0;
    isSpeakingRef.current = false;
    setIsSpeaking(false);
  }, []);

  const cleanupAudioAndSocket = useCallback(async ({ sendEndSignal = true } = {}) => {
    sessionActiveRef.current = false;

    const ws = wsRef.current;
    wsRef.current = null;
    if (ws) {
      try {
        if (sendEndSignal && ws.readyState === WebSocket.OPEN) {
          ws.send(JSON.stringify({ event: 'end' }));
        }
        ws.close(1000, 'Session ended');
      } catch {
        // ignore close error
      }
    }

    stopAudioPlayback();

    if (mediaStreamRef.current) {
      try {
        mediaStreamRef.current.getTracks().forEach((track) => track.stop());
      } catch {
        // ignore
      }
      mediaStreamRef.current = null;
    }

    if (inputSourceRef.current) {
      try { inputSourceRef.current.disconnect(); } catch {}
      inputSourceRef.current = null;
    }
    if (workletNodeRef.current) {
      try { workletNodeRef.current.disconnect(); } catch {}
      workletNodeRef.current = null;
    }
    if (processorRef.current) {
      try { processorRef.current.disconnect(); } catch {}
      processorRef.current = null;
    }
    if (silentGainRef.current) {
      try { silentGainRef.current.disconnect(); } catch {}
      silentGainRef.current = null;
    }
    if (workletUrlRef.current) {
      URL.revokeObjectURL(workletUrlRef.current);
      workletUrlRef.current = null;
    }

    const closeCtx = async (ref) => {
      if (ref.current) {
        const ctx = ref.current;
        ref.current = null;
        try {
          if (ctx.state !== 'closed') {
            await ctx.close();
          }
        } catch {
          // ignore
        }
      }
    };

    await Promise.all([
      closeCtx(inputAudioContextRef),
      closeCtx(outputAudioContextRef),
    ]);
  }, [stopAudioPlayback]);

  useEffect(() => {
    return () => {
      cleanupAudioAndSocket({ sendEndSignal: true });
      if (currentSessionIdRef.current) {
        voiceService
          .endVoiceSession(currentSessionIdRef.current, { turns: turnsRef.current })
          .catch(() => {});
      }
    };
  }, [cleanupAudioAndSocket]);

  const playPcmChunk = useCallback(async (base64Audio, sampleRate = 24000) => {
    if (!sessionActiveRef.current) return;
    const outCtx = outputAudioContextRef.current;
    if (!outCtx || outCtx.state === 'closed') return;
    if (outCtx.state === 'suspended') {
      await outCtx.resume().catch(() => {});
    }

    try {
      const audioBytes = base64ToUint8Array(base64Audio);
      const audioBuffer = await decodeAudioData(audioBytes, outCtx, sampleRate || 24000, 1);

      if (!sessionActiveRef.current || !outputAudioContextRef.current) return;

      const source = outCtx.createBufferSource();
      source.buffer = audioBuffer;
      source.connect(outCtx.destination);

      const currentTime = outCtx.currentTime;
      const startTime = Math.max(currentTime, nextStartTimeRef.current);
      source.start(startTime);
      nextStartTimeRef.current = startTime + audioBuffer.duration;

      isSpeakingRef.current = true;
      setIsSpeaking(true);
      setSessionState('speaking');

      sourceNodesRef.current.add(source);
      source.onended = () => {
        sourceNodesRef.current.delete(source);
        if (sourceNodesRef.current.size === 0) {
          isSpeakingRef.current = false;
          setIsSpeaking(false);
          if (sessionActiveRef.current && !isMutedRef.current) {
            setSessionState((curr) => (curr === 'speaking' ? 'listening' : curr));
          }
        }
      };
    } catch (err) {
      console.error('PCM decoding/playback error:', err);
    }
  }, []);

  const connectWebSocket = useCallback((sessionId, sessionToken) => {
    return new Promise((resolve, reject) => {
      const wsUrl = voiceService.getVoiceWebSocketUrl(sessionId, sessionToken);
      const ws = new WebSocket(wsUrl);
      ws.binaryType = 'arraybuffer';
      wsRef.current = ws;

      let settled = false;

      ws.onopen = () => {
        reconnectAttemptsRef.current = 0;
        if (!settled) {
          settled = true;
          resolve(ws);
        }
      };

      ws.onmessage = async (event) => {
        if (!sessionActiveRef.current) return;
        if (typeof event.data !== 'string') return;

        let msg;
        try {
          msg = JSON.parse(event.data);
        } catch {
          return;
        }

        switch (msg.event) {
          case 'connected':
          case 'ready':
            setErrorMsg(null);
            if (!isSpeakingRef.current) {
              setSessionState('listening');
            }
            break;

          case 'state_change':
            if (msg.state === 'user_speaking') {
              setSessionState('recording');
            } else if (msg.state === 'processing') {
              setSessionState('processing');
            } else if (msg.state === 'ai_generating') {
              setSessionState('generating');
            } else if (msg.state === 'ai_speaking') {
              setSessionState('speaking');
            } else if (msg.state === 'listening' && !isSpeakingRef.current) {
              setSessionState('listening');
            }
            break;

          case 'input_transcription':
          case 'final_transcript': {
            const text = (msg.text || '').trim();
            if (!text) break;
            if (msg.isFinal || msg.event === 'final_transcript') {
              setPartialTranscript('');
              const turnId = currentUserTurnIdRef.current || `user-${Date.now()}`;
              currentUserTurnIdRef.current = null;
              setTurns((prev) => {
                const last = prev[prev.length - 1];
                if (last && last.role === 'user' && last.transcript === text) {
                  return prev;
                }
                const next = [
                  ...prev,
                  {
                    turnId,
                    role: 'user',
                    transcript: text,
                    timestamp: new Date(),
                  },
                ];
                turnsRef.current = next;
                return next;
              });
            } else {
              setPartialTranscript(text);
            }
            break;
          }

          case 'output_transcription': {
            const text = (msg.text || '').trim();
            if (!text) break;
            const aiId = streamingAiTurnIdRef.current || `ai-${Date.now()}`;
            streamingAiTurnIdRef.current = aiId;
            setTurns((prev) => {
              const idx = prev.findIndex((t) => t.turnId === aiId);
              const draft = {
                turnId: aiId,
                role: 'assistant',
                transcript: text,
                sources: pendingSourcesRef.current,
                timestamp: new Date(),
              };
              const next = idx >= 0 ? prev.map((t, i) => (i === idx ? draft : t)) : [...prev, draft];
              turnsRef.current = next;
              return next;
            });
            break;
          }

          case 'audio_chunk':
            if (msg.audio) {
              await playPcmChunk(msg.audio, msg.sampleRate || 24000);
            }
            break;

          case 'visual_sources': {
            const sources = Array.isArray(msg.sources) ? msg.sources : [];
            pendingSourcesRef.current = sources;
            if (streamingAiTurnIdRef.current) {
              const aiId = streamingAiTurnIdRef.current;
              setTurns((prev) => {
                const next = prev.map((t) => (t.turnId === aiId ? { ...t, sources } : t));
                turnsRef.current = next;
                return next;
              });
            }
            break;
          }

          case 'interrupted':
            stopAudioPlayback();
            streamingAiTurnIdRef.current = null;
            pendingSourcesRef.current = [];
            setSessionState('interrupted');
            break;

          case 'turn_complete': {
            if (msg.latencyMetrics) {
              latencyMetricsRef.current = msg.latencyMetrics;
            }
            const userText = (msg.userTranscript || '').trim();
            const aiText = (msg.transcript || '').trim();
            const sources = Array.isArray(msg.sources) ? msg.sources : pendingSourcesRef.current;
            const aiId = streamingAiTurnIdRef.current || `ai-${Date.now()}`;
            streamingAiTurnIdRef.current = null;
            pendingSourcesRef.current = [];

            setTurns((prev) => {
              let next = [...prev];
              if (userText) {
                const hasUser = next.some((t) => t.role === 'user' && t.transcript === userText);
                if (!hasUser) {
                  next.push({
                    turnId: `user-${Date.now()}`,
                    role: 'user',
                    transcript: userText,
                    timestamp: new Date(),
                  });
                }
              }
              if (aiText) {
                const idx = next.findIndex((t) => t.turnId === aiId);
                const finalTurn = {
                  turnId: aiId,
                  role: 'assistant',
                  transcript: aiText,
                  sources,
                  timestamp: new Date(),
                };
                next = idx >= 0 ? next.map((t, i) => (i === idx ? finalTurn : t)) : [...next, finalTurn];
              }
              turnsRef.current = next;
              return next;
            });

            if (sourceNodesRef.current.size === 0 && sessionActiveRef.current && !isMutedRef.current) {
              setSessionState('listening');
            }
            break;
          }

          case 'stt_error':
            setPartialTranscript('');
            if (!isSpeakingRef.current) {
              setSessionState('listening');
            }
            break;

          case 'error':
            setErrorMsg(msg.message || 'Voice AI encountered an error.');
            setSessionState('error');
            break;

          default:
            break;
        }
      };

      ws.onerror = () => {
        if (!settled) {
          settled = true;
          reject(new Error('Could not establish real-time voice WebSocket connection.'));
        }
      };

      ws.onclose = () => {
        if (!settled) {
          settled = true;
          reject(new Error('Voice WebSocket closed before handshake completed.'));
          return;
        }
        if (sessionActiveRef.current && wsRef.current === ws) {
          if (reconnectAttemptsRef.current < 1 && currentSessionIdRef.current && sessionTokenRef.current) {
            reconnectAttemptsRef.current += 1;
            setSessionState('connecting');
            window.setTimeout(() => {
              if (!sessionActiveRef.current) return;
              connectWebSocket(currentSessionIdRef.current, sessionTokenRef.current).catch(() => {
                setErrorMsg('Voice connection interrupted. Please restart the session.');
                setSessionState('error');
              });
            }, 800);
          } else {
            setErrorMsg('Real-time voice connection closed.');
            setSessionState('error');
          }
        }
      };
    });
  }, [playPcmChunk, stopAudioPlayback]);

  // ─── Session Lifecycle (Campus Media Persistent Capture Pattern) ───────────────

  const startSession = async () => {
    setErrorMsg(null);
    setSessionState('processing');
    await cleanupAudioAndSocket({ sendEndSignal: false });

    let sessionCreated = false;
    try {
      if (!navigator.mediaDevices?.getUserMedia) {
        throw new Error('Your browser does not support microphone capture.');
      }

      const stream = await navigator.mediaDevices.getUserMedia({
        audio: {
          echoCancellation: true,
          noiseSuppression: true,
          autoGainControl: true,
          channelCount: 1,
        },
      });
      mediaStreamRef.current = stream;

      const AudioContextConstructor = window.AudioContext || window.webkitAudioContext;
      if (!AudioContextConstructor) {
        throw new Error('Web Audio API is not supported in this browser.');
      }

      // 1. Input AudioContext (requests 16 kHz; resamples cleanly if hardware differs)
      let inCtx;
      try {
        inCtx = new AudioContextConstructor({ sampleRate: 16000 });
      } catch {
        inCtx = new AudioContextConstructor();
      }
      inputAudioContextRef.current = inCtx;
      if (inCtx.state === 'suspended') await inCtx.resume();

      // 2. Output AudioContext at 24 kHz for Campus Media–style direct PCM playback
      let outCtx;
      try {
        outCtx = new AudioContextConstructor({ sampleRate: 24000 });
      } catch {
        outCtx = new AudioContextConstructor();
      }
      outputAudioContextRef.current = outCtx;
      if (outCtx.state === 'suspended') await outCtx.resume();

      // 3. Authenticate & create Voice Session via Node.js Gateway
      const session = await voiceService.createVoiceSession({
        language: selectedLanguage,
        browserAudioConstraints: {
          noiseSuppression: true,
          echoCancellation: true,
          autoGainControl: true,
        },
      });
      currentSessionIdRef.current = session.sessionId;
      sessionTokenRef.current = session.sessionToken;
      sessionCreated = true;

      sessionActiveRef.current = true;
      isMutedRef.current = false;
      setIsMuted(false);
      setSessionActive(true);
      setSessionState('listening');

      // 4. Establish full-duplex WebSocket through Node.js Gateway
      await connectWebSocket(session.sessionId, session.sessionToken);

      // 5. Wire continuous PCM capture pipeline (AudioWorklet primary, ScriptProcessor fallback)
      const source = inCtx.createMediaStreamSource(stream);
      inputSourceRef.current = source;

      const silentGain = inCtx.createGain();
      silentGain.gain.value = 0;
      silentGainRef.current = silentGain;

      const handleRawFloatFrame = (float32Samples) => {
        if (!sessionActiveRef.current || isMutedRef.current) return;
        const ws = wsRef.current;
        if (!ws || ws.readyState !== WebSocket.OPEN) return;

        // Resample genuinely if browser AudioContext sampleRate != 16000 Hz
        const resampled = resampleFloat32(float32Samples, inCtx.sampleRate, 16000);
        const rms = computeFloat32Rms(resampled);
        if (rms > 0.025 && !isSpeakingRef.current) {
          setSessionState((curr) => (curr === 'listening' ? 'recording' : curr));
        }

        const pcm16 = float32ToInt16(resampled);
        try {
          ws.send(pcm16.buffer);
        } catch {
          // ignore transient send error if socket closing
        }
      };

      let workletAttached = false;
      if (inCtx.audioWorklet && typeof AudioWorkletNode === 'function') {
        try {
          const workletUrl = createPcmWorkletUrl();
          workletUrlRef.current = workletUrl;
          await inCtx.audioWorklet.addModule(workletUrl);
          const workletNode = new AudioWorkletNode(inCtx, 'nyaya-pcm-capture');
          workletNode.port.onmessage = (e) => {
            if (e.data) handleRawFloatFrame(e.data);
          };
          source.connect(workletNode);
          workletNode.connect(silentGain);
          silentGain.connect(inCtx.destination);
          workletNodeRef.current = workletNode;
          workletAttached = true;
        } catch (workletErr) {
          console.debug('AudioWorklet unavailable, falling back to ScriptProcessor:', workletErr);
        }
      }

      if (!workletAttached) {
        const processor = inCtx.createScriptProcessor(4096, 1, 1);
        processor.onaudioprocess = (e) => {
          handleRawFloatFrame(e.inputBuffer.getChannelData(0));
        };
        source.connect(processor);
        processor.connect(silentGain);
        silentGain.connect(inCtx.destination);
        processorRef.current = processor;
      }
    } catch (error) {
      await cleanupAudioAndSocket({ sendEndSignal: false });
      setSessionActive(false);
      if (sessionCreated && currentSessionIdRef.current) {
        await voiceService.endVoiceSession(currentSessionIdRef.current).catch(() => {});
        currentSessionIdRef.current = null;
      }
      const message =
        error.name === 'NotAllowedError' || error.name === 'PermissionDeniedError'
          ? 'Microphone permission was denied. Allow microphone access in your browser and tap again.'
          : errorMessage(error);
      setSessionState('error');
      setErrorMsg(message);
    }
  };

  const stopSession = async () => {
    const sessionId = currentSessionIdRef.current;
    await cleanupAudioAndSocket({ sendEndSignal: true });

    if (sessionId) {
      try {
        await voiceService.endVoiceSession(sessionId, {
          turns: turnsRef.current,
          latencyMetrics: latencyMetricsRef.current,
        });
      } catch {
        setErrorMsg('Could not save the conversation history.');
      }
    }
    currentSessionIdRef.current = null;
    sessionTokenRef.current = null;
    setSessionActive(false);
    setIsMuted(false);
    isMutedRef.current = false;
    setSessionState('idle');
    setPartialTranscript('');
  };

  const handleInterrupt = useCallback(() => {
    stopAudioPlayback();
    streamingAiTurnIdRef.current = null;
    pendingSourcesRef.current = [];
    setSessionState('interrupted');
    setErrorMsg(null);

    const ws = wsRef.current;
    if (ws && ws.readyState === WebSocket.OPEN) {
      try {
        ws.send(JSON.stringify({ event: 'interrupt', timestamp: Date.now() }));
      } catch {
        // ignore
      }
    }
    if (sessionActiveRef.current && !isMutedRef.current) {
      window.setTimeout(() => {
        if (sessionActiveRef.current && !isMutedRef.current && !isSpeakingRef.current) {
          setSessionState((curr) => (curr === 'interrupted' ? 'listening' : curr));
        }
      }, 250);
    }
  }, [stopAudioPlayback]);

  const toggleMute = () => {
    const nextMuted = !isMutedRef.current;
    isMutedRef.current = nextMuted;
    setIsMuted(nextMuted);
    mediaStreamRef.current?.getAudioTracks().forEach((track) => {
      track.enabled = !nextMuted;
    });
    setSessionState(nextMuted ? 'muted' : 'listening');
  };

  return (
    <div className="max-w-3xl mx-auto flex flex-col h-[calc(100vh-8.5rem)] min-h-[520px] bg-white rounded-3xl border border-slate-200/80 shadow-xs overflow-hidden">
      {/* Minimal Header */}
      <header className="px-5 sm:px-7 py-4 border-b border-slate-100 flex items-center justify-between gap-3 shrink-0">
        <div className="flex items-center gap-3 min-w-0">
          <div className="w-10 h-10 rounded-xl bg-[#14243A] text-white flex items-center justify-center shrink-0">
            <Scale className="w-5 h-5 text-[#C49A52]" />
          </div>
          <div className="min-w-0">
            <h1 className="text-base sm:text-lg font-bold text-[#14243A] truncate">
              Talk to Nyaya AI
            </h1>
            <p className="text-xs text-slate-500 truncate">
              Your AI legal assistant is ready to listen.
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          <select
            aria-label="Conversation language"
            value={selectedLanguage}
            onChange={(e) => setSelectedLanguage(e.target.value)}
            disabled={sessionActive}
            className="text-xs rounded-full border border-slate-200 bg-slate-50 px-3 py-1.5 text-slate-700 focus:outline-none focus:border-[#315E91] disabled:opacity-60"
          >
            {SUPPORTED_LANGUAGES.map((lang) => (
              <option key={lang} value={lang}>
                {lang}
              </option>
            ))}
          </select>

          <button
            type="button"
            onClick={() => setHistoryOpen(true)}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full border border-slate-200 bg-white hover:bg-slate-50 text-xs font-medium text-slate-700 transition-colors cursor-pointer"
          >
            <History className="w-3.5 h-3.5 text-slate-500" />
            <span className="hidden sm:inline">History</span>
          </button>
        </div>
      </header>

      {/* Simple Error Notice when present */}
      {errorMsg && (
        <div
          role="alert"
          className="mx-5 mt-4 px-4 py-2.5 rounded-xl bg-rose-50 border border-rose-200 text-rose-700 text-xs flex items-center gap-2"
        >
          <AlertCircle className="w-4 h-4 shrink-0 text-rose-500" />
          <span>{errorMsg}</span>
        </div>
      )}

      {/* Center Conversation Area */}
      <LiveTranscript
        turns={turns}
        partialTranscript={partialTranscript}
        state={sessionState}
        sessionActive={sessionActive}
      />

      {/* Bottom Microphone Dock */}
      <footer className="px-5 py-5 border-t border-slate-100 bg-slate-50/50 shrink-0">
        <MicrophoneControl
          isSessionActive={sessionActive}
          isMuted={isMuted}
          isSpeaking={isSpeaking}
          state={sessionState}
          errorMsg={errorMsg}
          onToggleSession={sessionActive ? stopSession : startSession}
          onToggleMute={toggleMute}
          onInterrupt={handleInterrupt}
        />
      </footer>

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
