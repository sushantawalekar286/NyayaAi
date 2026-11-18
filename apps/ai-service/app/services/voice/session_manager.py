import base64
import time
import asyncio
import logging
from typing import Dict, Any, Optional

from app.services.voice.vad_service import VADService
from app.services.voice.noise_suppression import NoiseSuppressionService
from app.services.voice.interruption_manager import InterruptionManager
from app.services.voice.streaming_stt import StreamingSTTService
from app.services.voice.streaming_tts import StreamingTTSService
from app.services.rag_service import default_rag_service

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
        self.tts = StreamingTTSService(sample_rate=16000)

        # Turns and conversation context
        self.turns = []
        self.history = []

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
        cleaned_pcm = ctx.noise_suppressor.process_pcm(raw_pcm)

        is_speech, speech_started, pre_roll = ctx.vad.process_frame(cleaned_pcm)

        if speech_started:
            logger.info(f"[{session_id}] Human speech confirmed (>=150ms). Checking barge-in.")
            # Trigger interruption if AI is speaking or generating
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
            # User finished speaking
            ctx.user_turn_end_time = time.time()
            final_text = ctx.stt.finalize_transcript()

            if not final_text.strip():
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

            # Record turn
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
            # Query legal RAG engine
            rag_result = default_rag_service.generate_legal_answer(
                query=query,
                user_id=ctx.user_id,
                case_id=ctx.case_id,
                history=ctx.history,
            )

            if is_cancelled(generation_id):
                logger.info(f"[{ctx.session_id}] Generation {generation_id} cancelled during RAG.")
                return

            raw_text = rag_result.get("content", "")
            sources = rag_result.get("sourcesUsed", [])

            # Send visual sources to client
            await websocket_send_func({
                "event": "visual_sources",
                "generationId": generation_id,
                "sources": sources,
                "relevantSections": rag_result.get("relevantSections", []),
                "citations": rag_result.get("citations", []),
                "disclaimer": rag_result.get("disclaimer"),
            })

            # Token generator
            async def token_gen():
                words = raw_text.split()
                for i, w in enumerate(words):
                    if is_cancelled(generation_id):
                        break
                    yield w if i == 0 else " " + w
                    await asyncio.sleep(0.01)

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
                if not first_audio_sent:
                    first_audio_sent = True
                    ctx.first_audio_chunk_time = now
                    if ctx.user_turn_end_time:
                        time_to_first_audio = (now - ctx.user_turn_end_time) * 1000.0
                        ctx.latency_metrics["timeToFirstAudioMs"] = round(time_to_first_audio, 1)
                        logger.info(f"[{ctx.session_id}] Time-to-first-audio: {time_to_first_audio:.1f}ms")

                    ctx.interruption_manager.transition_to("ai_speaking")
                    await websocket_send_func({
                        "event": "state_change",
                        "state": "ai_speaking",
                        "generationId": generation_id,
                        "latencyMs": ctx.latency_metrics["timeToFirstAudioMs"],
                    })

                full_speech_transcript.append(clause)
                b64_audio = base64.b64encode(pcm_chunk).decode("ascii")

                await websocket_send_func({
                    "event": "audio_chunk",
                    "generationId": generation_id,
                    "clause": clause,
                    "audio": b64_audio,
                })

            if not is_cancelled(generation_id):
                combined_speech = " ".join(full_speech_transcript)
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
            logger.error(f"[{ctx.session_id}] Generation failed: {e}")
            await websocket_send_func({
                "event": "error",
                "generationId": generation_id,
                "message": str(e),
            })
            ctx.interruption_manager.transition_to("listening")


default_voice_session_manager = VoiceSessionManager()