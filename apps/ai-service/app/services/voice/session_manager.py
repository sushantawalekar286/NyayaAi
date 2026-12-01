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
from app.services.rag_service import default_rag_service
from app.core.config import settings

logger = logging.getLogger("nyaya.voice.session")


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
        self.tts = StreamingTTSService(sample_rate=16000, language=language)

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
            del self._sessions[session_id]

    async def handle_client_final_transcript(
        self,
        session_id: str,
        transcript: str,
        websocket_send_func,
    ):
        """
        Processes finalized transcript from client-side Web Speech recognition.
        """
        ctx = self.get_or_create_session(session_id)
        if not transcript or not transcript.strip():
            return

        normalized = ctx.stt._normalize_legal_terms(transcript.strip())
        ctx.client_stt_active = True
        if ctx.last_client_final_text == normalized:
            return None
        ctx.last_client_final_text = normalized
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

        async with ctx.turn_lock:
            events = []

            async def collect_event(event: dict):
                events.append(event)

            task = await self.handle_client_final_transcript(
                session_id=session_id,
                transcript=transcript,
                websocket_send_func=collect_event,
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

        if speech_started:
            logger.info(f"[{session_id}] Human speech confirmed (>=150ms). Checking barge-in.")
            was_interrupted = ctx.interruption_manager.trigger_barge_in(detected_at_timestamp=time.time())
            if was_interrupted:
                await websocket_send_func({
                    "event": "interrupted",
                    "generationId": ctx.interruption_manager.current_generation_id,
                    "message": "AI speech halted due to user barge-in.",
                })

            ctx.stt.reset()
            if pre_roll:
                ctx.stt.feed_audio(pre_roll)

            await websocket_send_func({
                "event": "state_change",
                "state": "user_speaking",
            })

        if ctx.vad.is_speech_active:
            ctx.stt.feed_audio(cleaned_pcm)
            partial = ctx.stt.get_partial_transcript()
            if partial:
                await websocket_send_func({
                    "event": "partial_transcript",
                    "text": partial,
                })

        # Utterance endpoint detection: transition from speech to sustained silence
        elif ctx.interruption_manager.state == "user_speaking" and not ctx.vad.is_speech_active:
            ctx.user_turn_end_time = time.time()
            if ctx.client_stt_active:
                # Browser SpeechRecognition owns finalization; server VAD will not generate a duplicate response.
                ctx.interruption_manager.transition_to("listening")
                await websocket_send_func({"event": "state_change", "state": "listening"})
                return
            try:
                final_text = await asyncio.wait_for(
                    asyncio.to_thread(ctx.stt.finalize_transcript),
                    timeout=30.0,
                )
            except asyncio.TimeoutError:
                await websocket_send_func({
                    "event": "stt_error",
                    "code": "STT_PROVIDER_TIMEOUT",
                    "message": "Server STT timed out.",
                })
                ctx.interruption_manager.transition_to("listening")
                await websocket_send_func({"event": "state_change", "state": "listening"})
                return
            except STTNotConfiguredException as e:
                logger.warning(f"[{session_id}] STT not configured: {e}")
                await websocket_send_func({
                    "event": "stt_error",
                    "code": "STT_NOT_CONFIGURED",
                    "message": "Server-side speech recognition is not configured. Web Speech API client recognition will be used.",
                })
                ctx.interruption_manager.transition_to("listening")
                await websocket_send_func({"event": "state_change", "state": "listening"})
                return

            if not final_text or not final_text.strip():
                ctx.interruption_manager.transition_to("listening")
                await websocket_send_func({"event": "state_change", "state": "listening"})
                return

            logger.info(f"[{session_id}] User utterance finalized: '{final_text}'")
            turn_id = ctx.interruption_manager.start_new_turn()
            gen_id = ctx.interruption_manager.current_generation_id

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

            # Spawn AI response generation task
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
        Asynchronously retrieves verified legal context, synthesizes answer,
        generates speech chunks incrementally, and streams them over the WebSocket.
        """
        ctx.interruption_manager.transition_to("ai_generating")
        await websocket_send_func({
            "event": "state_change",
            "state": "ai_generating",
            "generationId": generation_id,
        })

        is_cancelled = lambda gid: not ctx.interruption_manager.is_chunk_valid(gid)

        try:
            # Report TTS engine status
            await websocket_send_func({
                "event": "tts_status",
                "code": "TTS_CONFIGURED" if ctx.tts.is_configured else "TTS_NOT_CONFIGURED",
                "message": "Server TTS active" if ctx.tts.is_configured else "Server TTS not configured; browser speech synthesis will be used.",
            })

            await websocket_send_func({
                "event": "rag_status",
                "status": "processing",
                "provider": "NVIDIA Nemotron" if getattr(default_rag_service, "is_live_ready", False) else "unavailable",
            })

            rag_result = {}

            # Token generator
            async def token_gen():
                current_event = None
                async for frame in default_rag_service.stream_legal_answer(
                    query=query,
                    user_id=ctx.user_id,
                    case_id=ctx.case_id,
                    history=ctx.history,
                ):
                    if is_cancelled(generation_id):
                        return
                    for line in frame.splitlines():
                        if line.startswith("event: "):
                            current_event = line[7:].strip()
                        elif line.startswith("data: "):
                            payload = json.loads(line[6:])
                            if current_event == "token":
                                token = payload.get("token")
                                if token:
                                    yield token
                            elif current_event == "source":
                                rag_result.update(payload)
                            elif current_event == "message_complete":
                                rag_result.update(payload)
                            elif current_event == "error":
                                raise RuntimeError("NVIDIA Nemotron generation failed.")

            first_audio_sent = False
            full_speech_transcript = []

            # Stream audio chunks via TTS
            async for clause, pcm_chunk in ctx.tts.stream_speech_clauses(
                token_gen(),
                generation_id=generation_id,
                is_cancelled_func=is_cancelled,
            ):
                if is_cancelled(generation_id):
                    break

                now = time.time()
                if pcm_chunk and not first_audio_sent:
                    first_audio_sent = True
                    ctx.first_audio_chunk_time = now
                    if ctx.user_turn_end_time:
                        time_to_first_audio = (now - ctx.user_turn_end_time) * 1000.0
                        ctx.latency_metrics["timeToFirstAudioMs"] = round(time_to_first_audio, 1)

                    ctx.interruption_manager.transition_to("ai_speaking")
                    await websocket_send_func({
                        "event": "state_change",
                        "state": "ai_speaking",
                        "generationId": generation_id,
                        "latencyMs": ctx.latency_metrics.get("timeToFirstAudioMs", 250),
                    })

                full_speech_transcript.append(clause)

                if pcm_chunk:
                    b64_audio = base64.b64encode(pcm_chunk).decode("ascii")
                    await websocket_send_func({
                        "event": "audio_chunk",
                        "generationId": generation_id,
                        "clause": clause,
                        "audio": b64_audio,
                        "sampleRate": settings.VOICE_TTS_SAMPLE_RATE,
                    })

            raw_text = rag_result.get("content", "")
            sources = rag_result.get("sourcesUsed", [])
            await websocket_send_func({
                "event": "visual_sources",
                "generationId": generation_id,
                "sources": sources,
                "relevantSections": rag_result.get("relevantSections", []),
                "citations": rag_result.get("citations", []),
                "disclaimer": rag_result.get("disclaimer"),
            })

            if not is_cancelled(generation_id):
                combined_speech = " ".join(full_speech_transcript) or raw_text
                ctx.turns.append({
                    "turnId": f"turn_{ctx.interruption_manager.current_turn_id}_ai",
                    "role": "assistant",
                    "transcript": combined_speech,
                    "sources": sources,
                    "timestamp": time.time(),
                })
                ctx.history.append({"sender": "user", "content": query})
                ctx.history.append({"sender": "assistant", "content": combined_speech})

                ctx.interruption_manager.transition_to("listening")
                await websocket_send_func({
                    "event": "turn_complete",
                    "generationId": generation_id,
                    "transcript": combined_speech,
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
