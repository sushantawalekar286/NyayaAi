import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  Activity,
  AlertTriangle,
  ChevronDown,
  ChevronUp,
  FolderGit2,
  History,
  ShieldAlert,
} from 'lucide-react';
import PageHeader from '../../components/common/PageHeader';
import Button from '../../components/common/Button';
import Badge from '../../components/common/Badge';
import VoiceSessionPanel from './components/VoiceSessionPanel';
import LiveTranscript from './components/LiveTranscript';
import VoiceSettings from './components/VoiceSettings';
import VoiceSessionHistory from './components/VoiceSessionHistory';
import voiceService from '../../services/voice.service';
import caseService from '../../services/case.service';

// BCP-47 language codes for SpeechSynthesis voice selection
const LANGUAGE_CODES = {
  English: 'en-IN',
  Hindi: 'hi-IN',
  Marathi: 'mr-IN',
  Bengali: 'bn-IN',
  Tamil: 'ta-IN',
  Telugu: 'te-IN',
  Gujarati: 'gu-IN',
};

// MediaRecorder preferred MIME type (WebM/Opus = best browser support + small file size)
const PREFERRED_MIME_TYPES = [
  'audio/webm;codecs=opus',
  'audio/webm',
  'audio/ogg;codecs=opus',
  'audio/ogg',
  'audio/mp4',
];

function getSupportedMimeType() {
  for (const mime of PREFERRED_MIME_TYPES) {
    if (MediaRecorder.isTypeSupported(mime)) return mime;
  }
  return '';
}

const errorMessage = (error) => {
  const responseError = error?.response?.data?.error;
  if (typeof responseError === 'string') return responseError;
  return responseError?.message || error?.message || 'Voice assistant request failed.';
};

export default function VoiceAssistantPage() {
  const [sessionActive, setSessionActive] = useState(false);
  const [sessionState, setSessionState] = useState('idle');
  const [selectedLanguage, setSelectedLanguage] = useState('English');
  const [speechSpeed, setSpeechSpeed] = useState('1.0x');
  const [noiseSuppression, setNoiseSuppression] = useState(true);
  const [isMuted, setIsMuted] = useState(false);
  const [userCases, setUserCases] = useState([]);
  const [selectedCaseId, setSelectedCaseId] = useState('');
  const [turns, setTurns] = useState([]);
  const [partialTranscript, setPartialTranscript] = useState('');
  const [visualSources, setVisualSources] = useState(null);
  const [latencyMetrics, setLatencyMetrics] = useState({});
  const [historyOpen, setHistoryOpen] = useState(false);
  const [errorMsg, setErrorMsg] = useState(null);
  const [isSpeaking, setIsSpeaking] = useState(false);
  const [canReplay, setCanReplay] = useState(false);
  const [showDiagnostics, setShowDiagnostics] = useState(false);
  const [diagnostics, setDiagnostics] = useState({
    micPermission: 'unknown',
    audioContextState: 'uninitialized',
    actualSampleRate: 'N/A',
    gatewayStatus: 'disconnected',
    transcriptsSent: 0,
    sttProvider: 'Not started',
    transcriptStatus: 'idle',
    ttsProvider: 'Browser SpeechSynthesis (not started)',
    recordingMimeType: 'N/A',
    lastError: null,
  });

  const audioContextRef = useRef(null);
  const mediaStreamRef = useRef(null);
  const analyserNodeRef = useRef(null);
  const monitorGainRef = useRef(null);
  const mediaRecorderRef = useRef(null);
  const audioChunksRef = useRef([]);
  const currentSessionIdRef = useRef(null);
  const activeTurnAbortRef = useRef(null);
  const sessionActiveRef = useRef(false);
  const recordingPausedRef = useRef(false);
  const turnInFlightRef = useRef(false);
  const isMutedRef = useRef(false);
  const isSpeakingRef = useRef(false);
  const interruptedRef = useRef(false);
  const turnsRef = useRef([]);
  const lastResponseRef = useRef('');
  const speechSpeedRef = useRef(speechSpeed);
  const selectedLanguageRef = useRef(selectedLanguage);
  const sttAbortRef = useRef(null);
  const vadIntervalRef = useRef(null);
  const speechDetectedRef = useRef(false);
  const silenceStartRef = useRef(null);

  const _clearVadInterval = useCallback(() => {
    if (vadIntervalRef.current) {
      clearInterval(vadIntervalRef.current);
      vadIntervalRef.current = null;
    }
  }, []);

  useEffect(() => {
    speechSpeedRef.current = speechSpeed;
  }, [speechSpeed]);

  useEffect(() => {
    selectedLanguageRef.current = selectedLanguage;
  }, [selectedLanguage]);

  useEffect(() => {
    let active = true;
    caseService
      .getCases({ limit: 50 })
      .then((response) => {
        if (active) setUserCases(response?.data?.cases || response?.cases || []);
      })
      .catch(() => {
        if (active) setUserCases([]);
      });

    if (navigator.permissions?.query) {
      navigator.permissions
        .query({ name: 'microphone' })
        .then((permission) => {
          if (!active) return;
          setDiagnostics((previous) => ({ ...previous, micPermission: permission.state }));
          permission.onchange = () => {
            setDiagnostics((previous) => ({
              ...previous,
              micPermission: permission.state,
            }));
          };
        })
        .catch(() => {
          if (active) {
            setDiagnostics((previous) => ({ ...previous, micPermission: 'prompt on start' }));
          }
        });
    }

    return () => {
      active = false;
      sessionActiveRef.current = false;
      activeTurnAbortRef.current?.abort();
      sttAbortRef.current?.abort();
      window.speechSynthesis?.cancel();
      _stopMediaRecorder();
      mediaStreamRef.current?.getTracks().forEach((track) => track.stop());
      if (audioContextRef.current && audioContextRef.current.state !== 'closed') {
        audioContextRef.current.close().catch(() => {});
      }
      if (currentSessionIdRef.current) {
        voiceService
          .endVoiceSession(currentSessionIdRef.current, { turns: turnsRef.current })
          .catch(() => {});
      }
    };
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const _stopMediaRecorder = useCallback(() => {
    _clearVadInterval();
    if (mediaRecorderRef.current && mediaRecorderRef.current.state !== 'inactive') {
      try {
        mediaRecorderRef.current.stop();
      } catch {
        // may already be inactive
      }
    }
  }, [_clearVadInterval]);

  const releaseCapture = useCallback(() => {
    _stopMediaRecorder();
    mediaStreamRef.current?.getTracks().forEach((track) => track.stop());
    mediaStreamRef.current = null;
    analyserNodeRef.current = null;
    monitorGainRef.current?.disconnect();
    monitorGainRef.current = null;
    if (audioContextRef.current && audioContextRef.current.state !== 'closed') {
      audioContextRef.current.close().catch(() => {});
    }
    audioContextRef.current = null;
  }, [_stopMediaRecorder]);

  // ─── Browser TTS (SpeechSynthesis) ───────────────────────────────────────────

  const speakResponse = useCallback((text, language = selectedLanguageRef.current) => {
    if (!text) return;
    if (!('speechSynthesis' in window) || typeof window.SpeechSynthesisUtterance !== 'function') {
      setSessionState('error');
      setErrorMsg('Speech playback is unavailable in this browser. The response remains available as text.');
      setDiagnostics((previous) => ({
        ...previous,
        ttsProvider: 'Unavailable',
        lastError: 'SpeechSynthesis is not supported',
      }));
      return;
    }

    window.speechSynthesis.cancel();
    const utterance = new window.SpeechSynthesisUtterance(text);
    utterance.lang = LANGUAGE_CODES[language] || 'en-IN';
    utterance.rate =
      speechSpeedRef.current === '1.15x'
        ? 1.15
        : speechSpeedRef.current === '0.85x'
          ? 0.85
          : 1;

    // Prefer en-IN or matching language voice; fall back to any English voice
    const voices = window.speechSynthesis.getVoices();
    const targetLang = utterance.lang;
    const selectedVoice =
      voices.find((v) => v.lang === targetLang) ||
      voices.find((v) => v.lang.startsWith(targetLang.slice(0, 2)));
    if (selectedVoice) utterance.voice = selectedVoice;

    utterance.onstart = () => {
      interruptedRef.current = false;
      isSpeakingRef.current = true;
      setIsSpeaking(true);
      setSessionState('speaking');
      setDiagnostics((previous) => ({
        ...previous,
        ttsProvider: 'Browser SpeechSynthesis (speaking)',
      }));
      // Pause recording while AI is speaking
      recordingPausedRef.current = true;
      _stopMediaRecorder();
    };
    utterance.onend = () => {
      isSpeakingRef.current = false;
      setIsSpeaking(false);
      if (interruptedRef.current) return;
      setSessionState('completed');
      setDiagnostics((previous) => ({
        ...previous,
        ttsProvider: 'Browser SpeechSynthesis (ready)',
      }));
      recordingPausedRef.current = false;
      // Automatically re-arm listening for the next user question in the same session
      if (sessionActiveRef.current) {
        window.setTimeout(() => {
          if (!sessionActiveRef.current || isSpeakingRef.current) return;
          setSessionState('listening');
          _startRecording();
        }, 500);
      }
    };
    utterance.onerror = (event) => {
      isSpeakingRef.current = false;
      setIsSpeaking(false);
      if (interruptedRef.current || event.error === 'canceled') return;
      setSessionState('error');
      setErrorMsg(`Speech playback failed (${event.error || 'unknown error'}). Use Play Response to retry.`);
      setDiagnostics((previous) => ({
        ...previous,
        ttsProvider: 'Browser SpeechSynthesis (error)',
        lastError: event.error || 'Speech playback failed',
      }));
      // Resume listening despite TTS error
      if (sessionActiveRef.current) {
        window.setTimeout(() => {
          recordingPausedRef.current = false;
          _startRecording();
        }, 500);
      }
    };

    try {
      window.speechSynthesis.speak(utterance);
    } catch (error) {
      setSessionState('error');
      setErrorMsg(`Speech playback failed: ${error.message}`);
    }
  }, [_stopMediaRecorder]);

  // ─── Transcript submission ────────────────────────────────────────────────────

  const submitTranscript = useCallback(async (transcript, persistedUserTurn) => {
    const sessionId = currentSessionIdRef.current;
    if (!sessionId || turnInFlightRef.current || !transcript.trim()) return;

    turnInFlightRef.current = true;
    recordingPausedRef.current = true;
    _clearVadInterval();
    setPartialTranscript('');
    setSessionState('processing');
    const localTurnId = persistedUserTurn?.turnId || `local-${Date.now()}`;
    const userTurn = persistedUserTurn || {
      turnId: localTurnId,
      role: 'user',
      transcript: transcript.trim(),
      timestamp: new Date(),
    };
    setTurns((previous) => {
      const alreadyHas = previous.some((t) => t.turnId === userTurn.turnId);
      if (alreadyHas) return previous;
      const next = [...previous, userTurn];
      turnsRef.current = next;
      return next;
    });

    const controller = new AbortController();
    activeTurnAbortRef.current = controller;
    setDiagnostics((previous) => ({
      ...previous,
      gatewayStatus: 'sending transcript to Node',
      transcriptStatus: 'final transcript submitted',
      transcriptsSent: previous.transcriptsSent + 1,
      lastError: null,
    }));

    try {
      setSessionState('generating');
      const result = await voiceService.submitVoiceTurn(sessionId, transcript.trim(), {
        signal: controller.signal,
      });
      const assistantTurn = result.assistantTurn;
      if (!assistantTurn?.transcript) {
        throw new Error('Voice AI returned no assistant text.');
      }

      lastResponseRef.current = assistantTurn.transcript;
      setCanReplay(true);
      setVisualSources(
        result.sourcePanel?.sources?.length || result.sourcePanel?.citations?.length
          ? result.sourcePanel
          : null
      );
      setLatencyMetrics(result.latencyMetrics || {});
      setTurns((previous) => {
        const savedUserTurn = result.userTurn || userTurn;
        const filtered = previous.filter((turn) => turn.turnId !== localTurnId && turn.turnId !== savedUserTurn.turnId);
        const next = [
          ...filtered,
          savedUserTurn,
          {
            ...assistantTurn,
            timestamp: new Date(),
          },
        ];
        turnsRef.current = next;
        return next;
      });
      setDiagnostics((previous) => ({
        ...previous,
        gatewayStatus: 'Node → Python response received',
        lastError: null,
      }));
      setSessionState('completed');
      speakResponse(assistantTurn.transcript);
    } catch (error) {
      if (controller.signal.aborted) {
        setSessionState('interrupted');
        setErrorMsg('Voice response was interrupted.');
      } else {
        const message = errorMessage(error);
        setSessionState('error');
        setErrorMsg(message);
        setDiagnostics((previous) => ({
          ...previous,
          gatewayStatus: 'request failed',
          lastError: message,
        }));
      }
    } finally {
      turnInFlightRef.current = false;
      activeTurnAbortRef.current = null;
      if (sessionActiveRef.current && !isSpeakingRef.current) {
        window.setTimeout(() => {
          if (!sessionActiveRef.current || isSpeakingRef.current) return;
          setSessionState((current) => (current === 'error' ? 'listening' : current));
          recordingPausedRef.current = false;
          _startRecording();
        }, 300);
      }
    }
  }, [_clearVadInterval, speakResponse]);

  // Stop recording and trigger transcription
  const stopRecordingAndTranscribe = useCallback(() => {
    _clearVadInterval();
    if (
      mediaRecorderRef.current &&
      mediaRecorderRef.current.state === 'recording'
    ) {
      mediaRecorderRef.current.stop(); // triggers onstop → STT
    }
  }, [_clearVadInterval]);

  // ─── Local Whisper STT via MediaRecorder ──────────────────────────────────────

  const _startRecording = useCallback(() => {
    if (
      !sessionActiveRef.current ||
      recordingPausedRef.current ||
      turnInFlightRef.current ||
      isMutedRef.current ||
      isSpeakingRef.current
    ) {
      return;
    }

    const stream = mediaStreamRef.current;
    if (!stream || !stream.active) return;

    const mimeType = getSupportedMimeType();
    if (!mimeType) {
      setErrorMsg('Your browser does not support audio recording. Try Chrome or Firefox.');
      return;
    }

    audioChunksRef.current = [];
    let recorder;
    try {
      recorder = new MediaRecorder(stream, { mimeType });
    } catch {
      // Fallback: no mimeType
      try {
        recorder = new MediaRecorder(stream);
      } catch (err) {
        setErrorMsg(`Audio recording failed to initialize: ${err.message}`);
        return;
      }
    }

    recorder.ondataavailable = (event) => {
      if (event.data && event.data.size > 0) {
        audioChunksRef.current.push(event.data);
      }
    };

    recorder.onstop = async () => {
      _clearVadInterval();
      if (!sessionActiveRef.current) return;
      const chunks = audioChunksRef.current;
      audioChunksRef.current = [];

      if (!chunks.length || turnInFlightRef.current || recordingPausedRef.current) return;

      const totalSize = chunks.reduce((sum, c) => sum + c.size, 0);
      if (totalSize < 200) {
        setSessionState('listening');
        setDiagnostics((previous) => ({
          ...previous,
          transcriptStatus: 'no audio captured (under 200 bytes)',
        }));
        return;
      }

      const audioBlob = new Blob(chunks, { type: recorder.mimeType || mimeType });
      const sessionId = currentSessionIdRef.current;
      if (!sessionId) return;

      setSessionState('transcribing');
      setDiagnostics((previous) => ({
        ...previous,
        transcriptStatus: 'transcribing via local Whisper',
        sttProvider: 'Local Whisper (tiny, CPU)',
      }));

      const controller = new AbortController();
      sttAbortRef.current = controller;

      try {
        const result = await voiceService.transcribeAudio(sessionId, audioBlob, {
          signal: controller.signal,
        });

        if (controller.signal.aborted) return;

        const transcript = result?.transcript?.trim() || '';
        if (!transcript) {
          setDiagnostics((previous) => ({
            ...previous,
            transcriptStatus: 'empty transcription (silence/noise)',
          }));
          setSessionState('listening');
          setErrorMsg('No speech could be recognized. Please speak clearly and try again.');
          return;
        }

        // If backend returned a persisted user turn, display immediately in transcript panel
        if (result?.userTurn) {
          setTurns((previous) => {
            const alreadyHas = previous.some((t) => t.turnId === result.userTurn.turnId);
            if (alreadyHas) return previous;
            const next = [...previous, result.userTurn];
            turnsRef.current = next;
            return next;
          });
        }

        setPartialTranscript(transcript);
        setSessionState('processing');
        setDiagnostics((previous) => ({
          ...previous,
          transcriptStatus: 'transcript recognized & saved to MongoDB',
          sttProvider: `Local Whisper tiny (${result.provider || 'cpu'})`,
        }));

        await submitTranscript(transcript, result?.userTurn);
      } catch (err) {
        if (controller.signal.aborted || err?.code === 'ERR_CANCELED') return;
        const message = errorMessage(err);
        setSessionState('error');
        setErrorMsg(`Speech recognition failed: ${message}`);
        setDiagnostics((previous) => ({
          ...previous,
          sttProvider: 'Local Whisper (error)',
          lastError: message,
        }));
      } finally {
        sttAbortRef.current = null;
      }
    };

    recorder.onerror = (event) => {
      const message = event.error?.message || 'MediaRecorder error';
      setSessionState('error');
      setErrorMsg(`Microphone recording error: ${message}`);
      setDiagnostics((previous) => ({
        ...previous,
        sttProvider: 'MediaRecorder (error)',
        lastError: message,
      }));
    };

    mediaRecorderRef.current = recorder;
    recorder.start(100);
    setSessionState('recording');
    setErrorMsg(null);

    // Start client-side voice activity & silence detection (VAD) via analyser node
    _clearVadInterval();
    speechDetectedRef.current = false;
    silenceStartRef.current = null;
    const analyser = analyserNodeRef.current;
    if (analyser) {
      const freqBuffer = new Uint8Array(analyser.frequencyBinCount);
      vadIntervalRef.current = setInterval(() => {
        if (
          !sessionActiveRef.current ||
          recordingPausedRef.current ||
          turnInFlightRef.current ||
          isMutedRef.current
        ) {
          return;
        }
        analyser.getByteFrequencyData(freqBuffer);
        let sum = 0;
        for (let i = 0; i < freqBuffer.length; i++) {
          sum += freqBuffer[i];
        }
        const avg = sum / freqBuffer.length;
        if (avg > 12) {
          speechDetectedRef.current = true;
          silenceStartRef.current = null;
        } else if (speechDetectedRef.current) {
          if (!silenceStartRef.current) {
            silenceStartRef.current = Date.now();
          } else if (Date.now() - silenceStartRef.current >= 1400) {
            // 1.4s of silence after speech -> auto-finalize turn
            _clearVadInterval();
            stopRecordingAndTranscribe();
          }
        }
      }, 100);
    }

    setDiagnostics((previous) => ({
      ...previous,
      recordingMimeType: mimeType,
      sttProvider: 'MediaRecorder (recording with auto-VAD)',
      transcriptStatus: 'recording user speech',
    }));
  }, [_clearVadInterval, stopRecordingAndTranscribe, submitTranscript]);

  // ─── Session lifecycle ────────────────────────────────────────────────────────

  const startSession = async () => {
    setErrorMsg(null);
    setSessionState('connecting');
    setDiagnostics((previous) => ({
      ...previous,
      gatewayStatus: 'connecting',
      lastError: null,
    }));

    let sessionCreated = false;
    try {
      if (!navigator.mediaDevices?.getUserMedia) {
        throw new Error('This browser does not support microphone capture.');
      }
      if (!window.MediaRecorder) {
        throw new Error('This browser does not support MediaRecorder. Try Chrome or Firefox.');
      }

      const stream = await navigator.mediaDevices.getUserMedia({
        audio: {
          echoCancellation: true,
          noiseSuppression,
          autoGainControl: true,
          channelCount: 1,
          sampleRate: 16000,
        },
      });
      mediaStreamRef.current = stream;
      setDiagnostics((previous) => ({ ...previous, micPermission: 'granted' }));

      // Audio visualizer context (silent monitor — no audio played back)
      const AudioContextConstructor = window.AudioContext || window.webkitAudioContext;
      if (AudioContextConstructor) {
        const audioContext = new AudioContextConstructor();
        audioContextRef.current = audioContext;
        if (audioContext.state === 'suspended') await audioContext.resume();
        const source = audioContext.createMediaStreamSource(stream);
        const analyser = audioContext.createAnalyser();
        analyser.fftSize = 128;
        const silentMonitor = audioContext.createGain();
        silentMonitor.gain.value = 0;
        source.connect(analyser);
        analyser.connect(silentMonitor);
        silentMonitor.connect(audioContext.destination);
        analyserNodeRef.current = analyser;
        monitorGainRef.current = silentMonitor;
        setDiagnostics((previous) => ({
          ...previous,
          audioContextState: audioContext.state,
          actualSampleRate: `${audioContext.sampleRate} Hz`,
        }));
      }

      const session = await voiceService.createVoiceSession({
        language: selectedLanguage,
        caseId: selectedCaseId || null,
        browserAudioConstraints: {
          noiseSuppression,
          echoCancellation: true,
          autoGainControl: true,
        },
      });
      currentSessionIdRef.current = session.sessionId;
      sessionCreated = true;

      sessionActiveRef.current = true;
      recordingPausedRef.current = false;
      setSessionActive(true);
      setSessionState('listening');

      const supportedMime = getSupportedMimeType();
      setDiagnostics((previous) => ({
        ...previous,
        gatewayStatus: 'Node session created; ready',
        sttProvider: `MediaRecorder → Local Whisper tiny (${supportedMime || 'default'})`,
        ttsProvider: 'Browser SpeechSynthesis (ready)',
        recordingMimeType: supportedMime || 'browser default',
      }));

      // Start recording
      _startRecording();
    } catch (error) {
      sessionActiveRef.current = false;
      setSessionActive(false);
      releaseCapture();
      if (sessionCreated && currentSessionIdRef.current) {
        await voiceService
          .endVoiceSession(currentSessionIdRef.current)
          .catch(() => {});
        currentSessionIdRef.current = null;
      }
      const message =
        error.name === 'NotAllowedError' || error.name === 'PermissionDeniedError'
          ? 'Microphone permission denied. Allow microphone access in your browser and try again.'
          : errorMessage(error);
      setSessionState('error');
      setErrorMsg(message);
      setDiagnostics((previous) => ({
        ...previous,
        micPermission:
          error.name === 'NotAllowedError' || error.name === 'PermissionDeniedError'
            ? 'denied'
            : previous.micPermission,
        gatewayStatus: 'connection failed',
        lastError: message,
      }));
    }
  };

  const stopSession = async () => {
    const sessionId = currentSessionIdRef.current;
    sessionActiveRef.current = false;
    recordingPausedRef.current = true;
    _clearVadInterval();
    activeTurnAbortRef.current?.abort();
    sttAbortRef.current?.abort();
    window.speechSynthesis?.cancel();
    _stopMediaRecorder();
    releaseCapture();
    setIsSpeaking(false);
    isSpeakingRef.current = false;

    if (sessionId) {
      try {
        await voiceService.endVoiceSession(sessionId, {
          turns: turnsRef.current,
          latencyMetrics,
        });
      } catch (error) {
        setErrorMsg(`Voice session could not be saved: ${errorMessage(error)}`);
      }
    }
    currentSessionIdRef.current = null;
    setSessionActive(false);
    setSessionState('idle');
    setPartialTranscript('');
    setDiagnostics((previous) => ({
      ...previous,
      audioContextState: 'closed',
      gatewayStatus: 'disconnected',
    }));
  };

  const handleInterrupt = async () => {
    interruptedRef.current = true;
    activeTurnAbortRef.current?.abort();
    sttAbortRef.current?.abort();
    window.speechSynthesis?.cancel();
    isSpeakingRef.current = false;
    setIsSpeaking(false);
    recordingPausedRef.current = false;
    setSessionState('interrupted');
    setErrorMsg('Voice response interrupted.');

    if (currentSessionIdRef.current) {
      try {
        const result = await voiceService.interruptVoiceSession(currentSessionIdRef.current);
        if (result.aiInterruptForwarded === false) {
          setErrorMsg('Playback stopped, but the AI service did not confirm interruption.');
        }
      } catch (error) {
        setErrorMsg(`Playback stopped; interruption could not be relayed: ${errorMessage(error)}`);
      }
    }

    if (sessionActiveRef.current) {
      window.setTimeout(() => {
        setSessionState('listening');
        _startRecording();
      }, 300);
    }
  };

  const stopSpeaking = () => {
    interruptedRef.current = true;
    window.speechSynthesis?.cancel();
    isSpeakingRef.current = false;
    setIsSpeaking(false);
    recordingPausedRef.current = false;
    if (sessionActiveRef.current) {
      setSessionState('listening');
      _startRecording();
    }
  };

  const toggleMute = () => {
    const nextMuted = !isMutedRef.current;
    isMutedRef.current = nextMuted;
    setIsMuted(nextMuted);
    mediaStreamRef.current?.getAudioTracks().forEach((track) => {
      track.enabled = !nextMuted;
    });
    if (nextMuted) {
      recordingPausedRef.current = true;
      _stopMediaRecorder();
      setSessionState('muted');
    } else {
      recordingPausedRef.current = false;
      setSessionState('listening');
      _startRecording();
    }
  };

  // Manual recording control: tap to start/stop recording
  const handleManualRecord = useCallback(() => {
    if (!sessionActiveRef.current || turnInFlightRef.current || isSpeakingRef.current) return;
    const recorder = mediaRecorderRef.current;
    if (recorder && recorder.state === 'recording') {
      // Stop → triggers transcription
      recorder.stop();
    } else if (!recorder || recorder.state === 'inactive') {
      _startRecording();
    }
  }, [_startRecording]);

  return (
    <div className="space-y-6 max-w-5xl mx-auto animate-in fade-in duration-200">
      <PageHeader
        title="Voice Assistant"
        subtitle="Tap the microphone to record your legal question. Local Whisper transcribes your speech privately and Nemotron generates a spoken response."
        breadcrumbs={[{ label: 'Voice Assistant' }]}
        badge={
          <Badge variant="primary" size="sm">
            Voice
          </Badge>
        }
        actions={
          <div className="flex items-center gap-2">
            <Button
              variant="secondary"
              size="sm"
              onClick={() => setShowDiagnostics((visible) => !visible)}
              className="flex items-center gap-1.5"
            >
              <Activity className="w-3.5 h-3.5 text-[#C49A52]" />
              <span>{showDiagnostics ? 'Hide Diagnostics' : 'Diagnostics'}</span>
              {showDiagnostics ? <ChevronUp className="w-3.5 h-3.5" /> : <ChevronDown className="w-3.5 h-3.5" />}
            </Button>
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

      <div className="p-3.5 rounded-xl bg-amber-50/80 border border-amber-200/90 flex items-start gap-3 text-xs text-amber-950">
        <ShieldAlert className="w-4 h-4 text-[#C49A52] shrink-0 mt-0.5" />
        <p className="leading-relaxed text-amber-900">
          <strong>Notice: </strong>
          NyayaAI provides automated legal information and research assistance. It does not constitute formal legal advice or a substitute for a qualified advocate. Verify all legal authorities and applicable provisions independently.
        </p>
      </div>

      {/* How to use — only shown when session is idle */}
      {!sessionActive && (
        <div className="p-3 rounded-xl bg-sky-50 border border-sky-200 text-xs text-sky-800 flex items-start gap-2">
          <span className="font-semibold shrink-0">How it works:</span>
          <span>
            1. Start a session → 2. Tap the microphone to begin recording → 3. Speak your legal question → 4. Tap the microphone again to stop recording → 5. Whisper transcribes locally → 6. Nemotron answers → 7. Browser speaks the response.
          </span>
        </div>
      )}

      {showDiagnostics && (
        <div className="p-4 rounded-2xl bg-slate-950 text-slate-200 border border-slate-800 shadow-md font-mono text-xs space-y-3">
          <div className="flex items-center justify-between pb-2 border-b border-slate-800">
            <span className="font-semibold text-slate-100 flex items-center gap-2">
              <Activity className="w-4 h-4 text-[#C49A52]" />
              Voice Pipeline Diagnostics
            </span>
            <span className="text-[10px] text-slate-400">Local Whisper STT · Browser SpeechSynthesis TTS</span>
          </div>
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
            <div className="p-2 rounded bg-slate-900 border border-slate-800">
              <div className="text-[10px] text-slate-400">Microphone Permission</div>
              <div className="text-emerald-400 font-semibold">{diagnostics.micPermission}</div>
            </div>
            <div className="p-2 rounded bg-slate-900 border border-slate-800">
              <div className="text-[10px] text-slate-400">Audio Monitor</div>
              <div className="text-sky-400 font-semibold">{diagnostics.audioContextState}</div>
            </div>
            <div className="p-2 rounded bg-slate-900 border border-slate-800">
              <div className="text-[10px] text-slate-400">Sample Rate</div>
              <div className="text-amber-300 font-semibold truncate">{diagnostics.actualSampleRate}</div>
            </div>
            <div className="p-2 rounded bg-slate-900 border border-slate-800">
              <div className="text-[10px] text-slate-400">Gateway</div>
              <div className="text-white font-semibold truncate">{diagnostics.gatewayStatus}</div>
            </div>
            <div className="p-2 rounded bg-slate-900 border border-slate-800">
              <div className="text-[10px] text-slate-400">Recognized Turns</div>
              <div className="text-white font-semibold">{diagnostics.transcriptsSent}</div>
            </div>
            <div className="p-2 rounded bg-slate-900 border border-slate-800">
              <div className="text-[10px] text-slate-400">STT Engine</div>
              <div className="text-emerald-400 font-semibold truncate">{diagnostics.sttProvider}</div>
            </div>
            <div className="p-2 rounded bg-slate-900 border border-slate-800">
              <div className="text-[10px] text-slate-400">TTS Engine</div>
              <div className="text-sky-300 font-semibold truncate">{diagnostics.ttsProvider}</div>
            </div>
            <div className="p-2 rounded bg-slate-900 border border-slate-800">
              <div className="text-[10px] text-slate-400">Last Error</div>
              <div className="text-rose-400 font-semibold truncate" title={diagnostics.lastError || 'None'}>
                {diagnostics.lastError || 'None'}
              </div>
            </div>
          </div>
          <div className="grid grid-cols-2 gap-2.5">
            <div className="p-2 rounded bg-slate-900 border border-slate-800">
              <div className="text-[10px] text-slate-400">Recording Format</div>
              <div className="text-purple-300 font-semibold truncate">{diagnostics.recordingMimeType}</div>
            </div>
            <div className="p-2 rounded bg-slate-900 border border-slate-800">
              <div className="text-[10px] text-slate-400">Transcript Status</div>
              <div className="text-white font-semibold truncate">{diagnostics.transcriptStatus}</div>
            </div>
          </div>
          <p className="text-[11px] text-slate-400">
            Audio is recorded locally by MediaRecorder, transcribed by Whisper tiny (CPU) on the server, and immediately discarded. No raw audio leaves the server.
          </p>
        </div>
      )}

      {errorMsg && (
        <div role="alert" className="p-4 rounded-xl bg-rose-50 border border-rose-200 text-rose-700 text-xs flex items-center gap-2">
          <AlertTriangle className="w-4 h-4 shrink-0 text-rose-600" />
          <span>{errorMsg}</span>
        </div>
      )}

      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
        <div className="p-4 rounded-2xl bg-white border border-slate-200 shadow-2xs space-y-1">
          <label className="block text-[11px] font-bold uppercase tracking-wider text-slate-500 flex items-center gap-1">
            <FolderGit2 className="w-3.5 h-3.5 text-[#315E91]" />
            <span>Case Workspace Context</span>
          </label>
          <select
            value={selectedCaseId}
            onChange={(event) => setSelectedCaseId(event.target.value)}
            disabled={sessionActive}
            className="w-full text-xs rounded-lg border border-slate-300 bg-white p-2 text-slate-800 focus:outline-none focus:border-[#315E91] disabled:bg-slate-100"
          >
            <option value="">General Indian Law (No Case Context)</option>
            {userCases.map((caseItem) => (
              <option key={caseItem._id || caseItem.id} value={caseItem._id || caseItem.id}>
                {caseItem.caseRefNumber ? `[${caseItem.caseRefNumber}] ` : ''}
                {caseItem.title}
              </option>
            ))}
          </select>
        </div>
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

      <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
        <VoiceSessionPanel
          sessionActive={sessionActive}
          state={sessionState}
          latencyMetrics={latencyMetrics}
          analyserNode={analyserNodeRef.current}
          isMuted={isMuted}
          isSpeaking={isSpeaking}
          canReplay={canReplay}
          onToggleSession={sessionActive ? stopSession : startSession}
          onToggleMute={toggleMute}
          onInterrupt={handleInterrupt}
          onReplay={() => speakResponse(lastResponseRef.current)}
          onStopSpeaking={stopSpeaking}
          onManualRecord={handleManualRecord}
          isRecording={
            mediaRecorderRef.current?.state === 'recording'
          }
        />
        <LiveTranscript
          turns={turns}
          partialTranscript={partialTranscript}
          state={sessionState}
          visualSources={visualSources}
        />
      </div>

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
