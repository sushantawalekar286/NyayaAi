import base64
import json
import time
import asyncio
import logging
import numpy as np
from typing import Dict, Any, Optional

from app.services.voice.vad_service import VADService
from app.services.voice.noise_suppression import NoiseSuppressionService
from app.services.voice.interruption_manager import InterruptionManager
from app.services.voice.streaming_stt import StreamingSTTService, STTNotConfiguredException
from app.services.voice.streaming_tts import StreamingTTSService, TTSNotConfiguredException
from app.services.voice.conversation_orchestrator import default_voice_orchestrator
from app.services.voice.local_stt import default_local_stt
from app.services.voice.local_pcm_tts import LocalPCMTTSService
from app.core.config import settings

logger = logging.getLogger("nyaya.voice.session")

_LANGUAGE_TO_WHISPER = {
    "English": "en",
    "Hindi": "hi",
    "Marathi": "mr",
    "Bengali": "bn",
    "Tamil": "ta",
    "Telugu": "te",
    "Gujarati": "gu",
}


class VoiceSessionContext:
    def __init__(self, session_id: str, user_id: str, case_id: Optional[str] = None, language: str = "English"):
        self.session_id = session_id
        self.user_id = user_id
        self.case_id = case_id
        self.language = language

        # Services
        self.vad = VADService(sample_rate=16000, speech_duration_threshold_ms=150)
        self.noise_suppressor = NoiseSuppressionService(sample_rate=16000)
        self.interruption_manager = InterruptionManager(session_id=session_id)
        self.stt = StreamingSTTService(language=language)
        self.tts = StreamingTTSService(sample_rate=24000, language=language)
        self.local_pcm_tts = LocalPCMTTSService(sample_rate=24000)

        # In-memory continuous 16 kHz PCM utterance buffer
        self.pcm_speech_buffer = bytearray()

        # Turns and conversation context
        self.turns = []
        self.history = []
        self.turn_lock = asyncio.Lock()

        # Latency tracking
        self.user_turn_end_time: Optional[float] = None
        self.llm_first_token_time: Optional[float] = None
        self.first_audio_chunk_time: Optional[float] = None
        self.latency_metrics: Dict[str, Any] = {
            "timeToFirstAudioMs": None,
            "llmFirstTokenMs": None,
            "vadLatencyMs": 150.0,
            "interruptionLatencyMs": None,
        }
        self.vad_frame_count = 0
        self.last_rms = 0.0
        self.client_stt_active = False
        self.last_client_final_text = None


class VoiceSessionManager:
    """
    Real-Time AI Voice Session Manager.
    Coordinates bidirectional full-duplex audio transport, VAD speech boundaries,
    noise filtering, low-latency streaming TTS, and source-grounded Indian legal RAG.
    """

    def __init__(self):
        self._sessions: Dict[str, VoiceSessionContext] = {}

    def get_or_create_session(
        self,
        session_id: str,
        user_id: str = "anonymous",
        case_id: Optional[str] = None,
        language: str = "English",
    ) -> VoiceSessionContext:
        if session_id not in self._sessions:
            self._sessions[session_id] = VoiceSessionContext(
                session_id=session_id,
                user_id=user_id,
                case_id=case_id,
                language=language,
            )
        return self._sessions[session_id]

    def remove_session(self, session_id: str):
        if session_id in self._sessions:
            ctx = self._sessions[session_id]
            ctx.interruption_manager.trigger_barge_in()
            ctx.local_pcm_tts.close()
            del self._sessions[session_id]

    async def handle_client_final_transcript(
        self,
        session_id: str,
        transcript: str,
        websocket_send_func,
        external_history: Optional[list] = None,
    ):
        """
        Processes finalized transcript from client/local speech recognition.
        """
        ctx = self.get_or_create_session(session_id)
        if not transcript or not transcript.strip():
            return None

        normalized = ctx.stt._normalize_legal_terms(transcript.strip())
        ctx.client_stt_active = True
        if ctx.last_client_final_text == normalized:
            return None
        ctx.last_client_final_text = normalized

        if external_history is not None:
            ctx.history = default_voice_orchestrator.hydrate_history(ctx.history, external_history)

        logger.info("[%s] Client speech transcript received", session_id)
        ctx.user_turn_end_time = time.time()
        turn_id = ctx.interruption_manager.start_new_turn()
        gen_id = ctx.interruption_manager.current_generation_id

        await websocket_send_func({
            "event": "final_transcript",
            "turnId": turn_id,
            "text": normalized,
        })

        ctx.turns.append({
            "turnId": f"turn_{turn_id}",
            "role": "user",
            "transcript": normalized,
            "timestamp": time.time(),
        })

        task = asyncio.create_task(
            self._generate_and_stream_response(ctx, normalized, gen_id, websocket_send_func)
        )
        ctx.interruption_manager.register_task(task)
        return task

    async def process_text_turn(
        self,
        session_id: str,
        user_id: str,
        case_id: Optional[str],
        language: str,
        transcript: str,
        history: Optional[list] = None,
    ) -> Dict[str, Any]:
        existing = self._sessions.get(session_id)
        if existing and (
            existing.user_id != user_id or existing.case_id != case_id
        ):
            raise PermissionError("Voice session identity does not match the authorized session.")

        ctx = self.get_or_create_session(
            session_id=session_id,
            user_id=user_id,
            case_id=case_id,
            language=language,
        )
        ctx.language = language

        async with ctx.turn_lock:
            events = []

            async def collect_event(event: dict):
                events.append(event)

            task = await self.handle_client_final_transcript(
                session_id=session_id,
                transcript=transcript,
                websocket_send_func=collect_event,
                external_history=history,
            )
            if task is None:
                raise ValueError("Voice transcript is empty or was already processed.")

            try:
                done, _ = await asyncio.wait({task}, timeout=150.0)
                if not done:
                    task.cancel()
                    await asyncio.gather(task, return_exceptions=True)
                    raise TimeoutError("Voice response generation timed out.")
            except asyncio.CancelledError:
                if not task.done():
                    task.cancel()
                    await asyncio.gather(task, return_exceptions=True)
                raise

            completion = next(
                (event for event in reversed(events) if event.get("event") == "turn_complete"),
                None,
            )
            if completion is None:
                failure = next((event for event in events if event.get("event") == "error"), None)
                raise RuntimeError(
                    failure.get("message", "Voice response generation failed.")
                    if failure
                    else "Voice response generation did not complete."
                )

            source_panel = next(
                (event for event in events if event.get("event") == "visual_sources"),
                {},
            )
            return {
                "transcript": transcript.strip(),
                "response": completion.get("transcript", ""),
                "sources": source_panel.get("sources", []),
                "sourcePanel": {
                    "sources": source_panel.get("sources", []),
                    "relevantSections": source_panel.get("relevantSections", []),
                    "citations": source_panel.get("citations", []),
                    "disclaimer": source_panel.get("disclaimer"),
                },
                "events": events,
                "latencyMetrics": completion.get("latencyMetrics", {}),
            }

    async def stream_text_turn_events(
        self,
        session_id: str,
        user_id: str,
        case_id: Optional[str],
        language: str,
        transcript: str,
        history: Optional[list] = None,
        is_disconnected_func=None,
    ):
        """
        Async generator yielding SSE-ready event dicts in real time as clauses
        are produced by VoiceConversationOrchestrator.
        """
        existing = self._sessions.get(session_id)
        if existing and (
            existing.user_id != user_id or existing.case_id != case_id
        ):
            raise PermissionError("Voice session identity does not match the authorized session.")

        ctx = self.get_or_create_session(
            session_id=session_id,
            user_id=user_id,
            case_id=case_id,
            language=language,
        )
        ctx.language = language

        async with ctx.turn_lock:
            queue: asyncio.Queue = asyncio.Queue()

            async def enqueue_event(event: dict):
                await queue.put(event)

            task = await self.handle_client_final_transcript(
                session_id=session_id,
                transcript=transcript,
                websocket_send_func=enqueue_event,
                external_history=history,
            )
            if task is None:
                raise ValueError("Voice transcript is empty or was already processed.")

            async def watch_and_finish():
                try:
                    await asyncio.wait_for(task, timeout=150.0)
                except asyncio.TimeoutError:
                    task.cancel()
                    await asyncio.gather(task, return_exceptions=True)
                    await queue.put({
                        "event": "error",
                        "code": "VOICE_TIMEOUT",
                        "message": "Voice response generation timed out.",
                    })
                except asyncio.CancelledError:
                    if not task.done():
                        task.cancel()
                        await asyncio.gather(task, return_exceptions=True)
                finally:
                    await queue.put(None)

            watcher = asyncio.create_task(watch_and_finish())
            try:
                while True:
                    if is_disconnected_func and await is_disconnected_func():
                        ctx.interruption_manager.trigger_barge_in(detected_at_timestamp=time.time())
                        task.cancel()
                        break
                    try:
                        item = await asyncio.wait_for(queue.get(), timeout=0.25)
                    except asyncio.TimeoutError:
                        continue
                    if item is None:
                        break
                    yield item
            finally:
                if not watcher.done():
                    watcher.cancel()
                    await asyncio.gather(watcher, return_exceptions=True)

    def interrupt_session(self, session_id: str) -> bool:
        ctx = self._sessions.get(session_id)
        return ctx.interruption_manager.trigger_barge_in() if ctx else False

    async def handle_incoming_audio_frame(
        self,
        session_id: str,
        raw_pcm: bytes,
        websocket_send_func,
    ):
        """
        Processes a single incoming audio frame from browser mic:
        1. Cleans noise via NoiseSuppressionService.
        2. Evaluates speech activity via VADService.
        3. Detects speech start -> executes barge-in if AI was speaking.
        4. Detects speech end -> triggers RAG synthesis and streaming audio output.
        """
        ctx = self.get_or_create_session(session_id)
        ctx.vad_frame_count += 1
        samples = np.frombuffer(raw_pcm, dtype=np.int16).astype(np.float32)
        if len(samples) > 0:
            ctx.last_rms = float(np.sqrt(np.mean((samples / 32768.0) ** 2)))
        if ctx.vad_frame_count % 25 == 0:
            await websocket_send_func({
                "event": "vad_metrics",
                "frameCount": ctx.vad_frame_count,
                "rms": round(ctx.last_rms, 5),
                "noiseFloor": round(ctx.vad.noise_floor, 5),
                "vadActive": ctx.vad.is_speech_active,
            })

        cleaned_pcm = ctx.noise_suppressor.process_pcm(raw_pcm)

        is_speech, speech_started, pre_roll = ctx.vad.process_frame(cleaned_pcm)

        # Require slightly stronger speech energy to interrupt active AI audio playback (reduces speaker echo false triggers)
        if speech_started and ctx.interruption_manager.state == "ai_speaking":
            barge_in_floor = max(0.045, ctx.vad.noise_floor * 3.5)
            if ctx.last_rms < barge_in_floor:
                ctx.vad.reset()
                speech_started = False

        if speech_started:
            logger.info(f"[{session_id}] Human speech confirmed (>=150ms). Checking barge-in.")
            was_interrupted = ctx.interruption_manager.trigger_barge_in(detected_at_timestamp=time.time())
            if was_interrupted:
                await websocket_send_func({
                    "event": "interrupted",
                    "generationId": ctx.interruption_manager.current_generation_id,
                    "message": "AI speech halted due to user barge-in.",
                })

            ctx.pcm_speech_buffer.clear()
            if pre_roll:
                ctx.pcm_speech_buffer.extend(pre_roll)

            ctx.interruption_manager.transition_to("user_speaking")
            await websocket_send_func({
                "event": "state_change",
                "state": "user_speaking",
            })

        if ctx.vad.is_speech_active:
            # Cap in-memory utterance buffer at 60 seconds (16 kHz * 2 bytes * 60s)
            if len(ctx.pcm_speech_buffer) < 16000 * 2 * 60:
                ctx.pcm_speech_buffer.extend(cleaned_pcm)
            if len(ctx.pcm_speech_buffer) >= 16000 * 2 * 0.4 and ctx.vad_frame_count % 15 == 0:
                await websocket_send_func({
                    "event": "input_transcription",
                    "text": "Listening...",
                    "isFinal": False,
                })

        # Utterance endpoint detection: transition from speech to sustained silence
        elif ctx.interruption_manager.state == "user_speaking" and not ctx.vad.is_speech_active:
            ctx.user_turn_end_time = time.time()
            pcm_payload = bytes(ctx.pcm_speech_buffer)
            ctx.pcm_speech_buffer.clear()

            if ctx.client_stt_active:
                ctx.interruption_manager.transition_to("listening")
                await websocket_send_func({"event": "state_change", "state": "listening"})
                return

            if len(pcm_payload) < 12800:  # < 0.4s audio: ignore transient noise
                ctx.interruption_manager.transition_to("listening")
                await websocket_send_func({"event": "state_change", "state": "listening"})
                return

            await websocket_send_func({"event": "state_change", "state": "processing"})
            whisper_lang = _LANGUAGE_TO_WHISPER.get(ctx.language, "en")

            try:
                final_text = await asyncio.wait_for(
                    asyncio.to_thread(
                        default_local_stt.transcribe_pcm16,
                        pcm_payload,
                        16000,
                        whisper_lang,
                    ),
                    timeout=30.0,
                )
            except asyncio.TimeoutError:
                await websocket_send_func({
                    "event": "stt_error",
                    "code": "STT_PROVIDER_TIMEOUT",
                    "message": "Speech recognition timed out.",
                })
                ctx.interruption_manager.transition_to("listening")
                await websocket_send_func({"event": "state_change", "state": "listening"})
                return
            except Exception as exc:
                logger.warning("[%s] In-memory PCM transcription failed: %s", session_id, exc)
                await websocket_send_func({
                    "event": "stt_error",
                    "code": "STT_FAILED",
                    "message": "Could not understand audio. Please try speaking again.",
                })
                ctx.interruption_manager.transition_to("listening")
                await websocket_send_func({"event": "state_change", "state": "listening"})
                return

            if not final_text or not final_text.strip():
                ctx.interruption_manager.transition_to("listening")
                await websocket_send_func({"event": "state_change", "state": "listening"})
                return

            logger.info("[%s] User utterance finalized (%d chars).", session_id, len(final_text))
            turn_id = ctx.interruption_manager.start_new_turn()
            gen_id = ctx.interruption_manager.current_generation_id

            await websocket_send_func({
                "event": "input_transcription",
                "turnId": turn_id,
                "text": final_text,
                "isFinal": True,
            })
            await websocket_send_func({
                "event": "final_transcript",
                "turnId": turn_id,
                "text": final_text,
            })

            ctx.turns.append({
                "turnId": f"turn_{turn_id}",
                "role": "user",
                "transcript": final_text,
                "timestamp": time.time(),
            })

            task = asyncio.create_task(
                self._generate_and_stream_response(ctx, final_text, gen_id, websocket_send_func)
            )
            ctx.interruption_manager.register_task(task)

    async def _generate_and_stream_response(
        self,
        ctx: VoiceSessionContext,
        query: str,
        generation_id: int,
        websocket_send_func,
    ):
        """
        Asynchronously retrieves verified legal context, synthesizes conversational
        spoken dialogue via VoiceConversationOrchestrator, and streams clauses
        and optional server TTS chunks immediately.
        """
        ctx.interruption_manager.transition_to("ai_generating")
        await websocket_send_func({
            "event": "state_change",
            "state": "ai_generating",
            "generationId": generation_id,
        })

        is_cancelled = lambda gid=generation_id: not ctx.interruption_manager.is_chunk_valid(gid)

        try:
            await websocket_send_func({
                "event": "tts_status",
                "code": "TTS_CONFIGURED" if ctx.tts.is_configured else "TTS_NOT_CONFIGURED",
                "message": "Server TTS active" if ctx.tts.is_configured else "Browser streaming SpeechSynthesis active.",
            })

            await websocket_send_func({
                "event": "rag_status",
                "status": "processing",
                "provider": "NVIDIA Nemotron" if default_voice_orchestrator.is_live_ready else "unavailable",
            })

            first_clause_sent = False
            full_speech_transcript = []
            rag_result: Dict[str, Any] = {}

            async for evt in default_voice_orchestrator.stream_conversational_turn(
                query=query,
                user_id=ctx.user_id,
                case_id=ctx.case_id,
                language=ctx.language,
                history=ctx.history,
                is_cancelled_func=is_cancelled,
            ):
                if is_cancelled():
                    break

                evt_type = evt.get("type")
                if evt_type == "first_token":
                    now = time.time()
                    ctx.llm_first_token_time = now
                    if ctx.user_turn_end_time:
                        ctx.latency_metrics["llmFirstTokenMs"] = round((now - ctx.user_turn_end_time) * 1000.0, 1)
                elif evt_type == "status":
                    await websocket_send_func({
                        "event": "rag_status",
                        "status": evt.get("status", "processing"),
                        "provider": "NVIDIA Nemotron",
                    })
                elif evt_type == "clause":
                    clause_text = evt.get("text", "")
                    if not clause_text:
                        continue
                    now = time.time()
                    if not first_clause_sent:
                        first_clause_sent = True
                        ctx.first_audio_chunk_time = now
                        if ctx.user_turn_end_time:
                            ctx.latency_metrics["timeToFirstAudioMs"] = round(
                                (now - ctx.user_turn_end_time) * 1000.0, 1
                            )
                        ctx.interruption_manager.transition_to("ai_speaking")
                        await websocket_send_func({
                            "event": "state_change",
                            "state": "ai_speaking",
                            "generationId": generation_id,
                            "latencyMs": ctx.latency_metrics.get("timeToFirstAudioMs"),
                        })

                    full_speech_transcript.append(clause_text)
                    accumulated_text = " ".join(full_speech_transcript)
                    await websocket_send_func({
                        "event": "clause",
                        "generationId": generation_id,
                        "index": evt.get("index", len(full_speech_transcript) - 1),
                        "text": clause_text,
                        "rawText": evt.get("rawText", clause_text),
                    })
                    await websocket_send_func({
                        "event": "output_transcription",
                        "generationId": generation_id,
                        "text": accumulated_text,
                        "delta": clause_text,
                    })

                    pcm_audio = b""
                    pcm_sample_rate = settings.VOICE_TTS_SAMPLE_RATE
                    if ctx.tts.is_configured:
                        try:
                            pcm_audio = await asyncio.wait_for(
                                asyncio.to_thread(ctx.tts.synthesize_pcm_chunk, clause_text),
                                timeout=20.0,
                            )
                        except Exception as tts_exc:
                            logger.warning("Server cloud TTS skipped: %s", tts_exc)
                    elif ctx.local_pcm_tts.is_available:
                        try:
                            pcm_audio = await asyncio.wait_for(
                                asyncio.to_thread(ctx.local_pcm_tts.synthesize_pcm24k, clause_text),
                                timeout=20.0,
                            )
                            pcm_sample_rate = 24000
                        except Exception as local_tts_exc:
                            logger.warning("Local PCM TTS synthesis skipped: %s", local_tts_exc)

                    if pcm_audio and not is_cancelled():
                        # Emit in ~200ms chunks (9600 bytes at 24kHz 16-bit mono) for responsive interruption
                        chunk_stride = 9600
                        for offset in range(0, len(pcm_audio), chunk_stride):
                            if is_cancelled():
                                break
                            slice_bytes = pcm_audio[offset : offset + chunk_stride]
                            b64_audio = base64.b64encode(slice_bytes).decode("ascii")
                            await websocket_send_func({
                                "event": "audio_chunk",
                                "generationId": generation_id,
                                "clause": clause_text,
                                "audio": b64_audio,
                                "sampleRate": pcm_sample_rate,
                            })
                elif evt_type == "visual_sources":
                    rag_result = evt
                    await websocket_send_func({
                        "event": "visual_sources",
                        "generationId": generation_id,
                        "sources": evt.get("sources", []),
                        "relevantSections": evt.get("relevantSections", []),
                        "citations": evt.get("citations", []),
                        "disclaimer": evt.get("disclaimer"),
                    })
                elif evt_type == "error":
                    await websocket_send_func({
                        "event": "error",
                        "generationId": generation_id,
                        "code": evt.get("code", "VOICE_GENERATION_FAILED"),
                        "message": evt.get("message", "Voice response generation failed."),
                    })
                    ctx.interruption_manager.transition_to("listening")
                    await websocket_send_func({"event": "state_change", "state": "listening"})
                    return
                elif evt_type == "complete":
                    if not full_speech_transcript and evt.get("transcript"):
                        full_speech_transcript.append(evt["transcript"])

            if not is_cancelled() and full_speech_transcript:
                combined_speech = " ".join(full_speech_transcript).strip()
                sources = rag_result.get("sources", [])
                ctx.turns.append({
                    "turnId": f"turn_{ctx.interruption_manager.current_turn_id}_ai",
                    "role": "assistant",
                    "transcript": combined_speech,
                    "sources": sources,
                    "timestamp": time.time(),
                })
                ctx.history.append({"sender": "user", "content": query})
                ctx.history.append({"sender": "assistant", "content": combined_speech})
                ctx.history = ctx.history[-12:]

                ctx.interruption_manager.transition_to("listening")
                await websocket_send_func({
                    "event": "turn_complete",
                    "generationId": generation_id,
                    "userTranscript": query,
                    "transcript": combined_speech,
                    "sources": sources,
                    "latencyMetrics": ctx.latency_metrics,
                })
                await websocket_send_func({"event": "state_change", "state": "listening"})

        except asyncio.CancelledError:
            logger.info(f"[{ctx.session_id}] Response generation task was cancelled.")
        except Exception as e:
            logger.error(
                "[%s] Voice response generation failed (%s).",
                ctx.session_id,
                type(e).__name__,
            )
            await websocket_send_func({
                "event": "error",
                "generationId": generation_id,
                "code": "VOICE_GENERATION_FAILED",
                "message": "Voice response generation failed. Please try again.",
            })
            ctx.interruption_manager.transition_to("listening")
            await websocket_send_func({"event": "state_change", "state": "listening"})
        finally:
            ctx.last_client_final_text = None


default_voice_session_manager = VoiceSessionManager()
