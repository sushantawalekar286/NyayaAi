"""
GeminiLiveBridge — Real-Time Native Audio Engine Bridge for NyayaAI.

Mirrors Campus Media's Gemini Live bidirectional PCM streaming strictly on the
server side inside Python FastAPI (never exposing GEMINI_API_KEY to browsers),
while grounding legal knowledge via tool-calling into NyayaAI's Qdrant RAG +
NVIDIA Nemotron orchestrator + CitationVerifier.
"""

import asyncio
import base64
import logging
import time
from typing import Any, Awaitable, Callable, Dict, List, Optional

from google import genai
from google.genai import types

from app.core.config import settings
from app.services.voice.conversation_orchestrator import default_voice_orchestrator

logger = logging.getLogger("nyaya.voice.gemini_live")

_TOOL_NAME = "consult_nyaya_legal_intelligence"


def _build_live_system_instruction(language: str = "English") -> str:
    lang_line = (
        f"Respond naturally in {language}, keeping Indian statutory names clear."
        if language and language != "English"
        else "Respond in natural, clear Indian English."
    )
    return (
        "You are Nyaya AI, a calm, empathetic real-time Indian legal voice assistant.\n"
        f"{lang_line}\n"
        "RULES:\n"
        "1. Keep conversational replies brief and natural (2 to 4 spoken sentences unless asked for detail).\n"
        "2. For ANY question about Indian law, legal rights, statutes, sections, cases, contracts, bail, FIR, or legal remedies, "
        f"you MUST call the tool `{_TOOL_NAME}` before answering and base your legal explanation strictly on the tool's grounded result.\n"
        "3. Never invent section numbers, case citations, penalties, or legal rules on your own.\n"
        "4. Remember facts shared earlier in the conversation; ask one helpful clarifying question when key facts are missing.\n"
        "5. Do not read markdown symbols, brackets, or internal metadata aloud."
    )


class GeminiLiveBridge:
    """Bridges an active FastAPI voice WebSocket session to Google Gemini Live API."""

    def __init__(
        self,
        session_id: str,
        user_id: str,
        case_id: Optional[str],
        language: str,
        history: List[Dict[str, str]],
        send_event: Callable[[Dict[str, Any]], Awaitable[None]],
    ):
        self.session_id = session_id
        self.user_id = user_id
        self.case_id = case_id
        self.language = language
        self.history = list(history)
        self.send_event = send_event

        self._audio_in_queue: asyncio.Queue[Optional[bytes]] = asyncio.Queue(maxsize=256)
        self._stop_event = asyncio.Event()
        self._runner_task: Optional[asyncio.Task] = None
        self._current_user_text: List[str] = []
        self._current_ai_text: List[str] = []
        self._latest_sources: List[Dict[str, Any]] = []
        self._is_ai_speaking: bool = False

    @classmethod
    def is_configured(cls) -> bool:
        key = getattr(settings, "GEMINI_API_KEY", None)
        return bool(key and isinstance(key, str) and key.strip() and not key.startswith("your-"))

    async def start(self):
        if self._runner_task is None:
            self._runner_task = asyncio.create_task(self._run_session())

    async def send_pcm16(self, pcm_bytes: bytes):
        if self._stop_event.is_set() or not pcm_bytes:
            return
        if self._audio_in_queue.full():
            try:
                self._audio_in_queue.get_nowait()
            except asyncio.QueueEmpty:
                pass
        await self._audio_in_queue.put(pcm_bytes)

    async def send_text(self, text: str):
        # Optional client text injection if ever needed
        if self._stop_event.is_set() or not text.strip():
            return
        await self._audio_in_queue.put(text.strip().encode("utf-8"))

    async def close(self):
        self._stop_event.set()
        try:
            self._audio_in_queue.put_nowait(None)
        except asyncio.QueueFull:
            pass
        if self._runner_task and not self._runner_task.done():
            self._runner_task.cancel()
            await asyncio.gather(self._runner_task, return_exceptions=True)

    async def _run_session(self):
        client = genai.Client(
            api_key=settings.GEMINI_API_KEY,
            http_options=types.HttpOptions(api_version="v1beta"),
        )
        tool = types.Tool(
            function_declarations=[
                types.FunctionDeclaration(
                    name=_TOOL_NAME,
                    description=(
                        "Retrieve grounded Indian statutory provisions, Supreme Court judgments, "
                        "and Nemotron-verified legal analysis for a user's spoken legal query."
                    ),
                    parameters={
                        "type": "object",
                        "properties": {
                            "query": {
                                "type": "string",
                                "description": "The user's legal question or follow-up details.",
                            }
                        },
                        "required": ["query"],
                    },
                )
            ]
        )
        config = types.LiveConnectConfig(
            response_modalities=["AUDIO"],
            speech_config=types.SpeechConfig(
                voice_config=types.VoiceConfig(
                    prebuilt_voice_config=types.PrebuiltVoiceConfig(
                        voice_name=settings.GEMINI_LIVE_VOICE or "Kore"
                    )
                )
            ),
            system_instruction=_build_live_system_instruction(self.language),
            input_audio_transcription=types.AudioTranscriptionConfig(),
            output_audio_transcription=types.AudioTranscriptionConfig(),
            tools=[tool],
        )

        try:
            async with client.aio.live.connect(
                model=settings.GEMINI_LIVE_MODEL,
                config=config,
            ) as live_session:
                await self.send_event({
                    "event": "connected",
                    "sessionId": self.session_id,
                    "engineMode": "gemini_live",
                    "inputSampleRate": 16000,
                    "outputSampleRate": 24000,
                    "state": "listening",
                })

                sender = asyncio.create_task(self._pump_upstream(live_session))
                receiver = asyncio.create_task(self._pump_downstream(live_session))
                done, pending = await asyncio.wait(
                    {sender, receiver},
                    return_when=asyncio.FIRST_COMPLETED,
                )
                for task in pending:
                    task.cancel()
                    await asyncio.gather(task, return_exceptions=True)
                for task in done:
                    exc = task.exception()
                    if exc and not isinstance(exc, asyncio.CancelledError):
                        raise exc
        except asyncio.CancelledError:
            logger.info("Gemini Live session cancelled (%s).", self.session_id)
        except Exception as exc:
            logger.exception(
                "Gemini Live session error (%s) [%s]: %s",
                self.session_id,
                type(exc).__name__,
                exc,
            )
            await self.send_event({
                "event": "error",
                "code": "GEMINI_LIVE_ERROR",
                "message": "Real-time voice AI connection failed.",
            })

    async def _pump_upstream(self, live_session):
        while not self._stop_event.is_set():
            chunk = await self._audio_in_queue.get()
            if chunk is None:
                break
            await live_session.send_realtime_input(
                media=types.Blob(data=chunk, mime_type="audio/pcm;rate=16000")
            )

    async def _pump_downstream(self, live_session):
        while not self._stop_event.is_set():
            received_any = False
            async for message in live_session.receive():
                received_any = True
                if self._stop_event.is_set():
                    break

                # 1. Grounded legal tool calls -> Nemotron + Qdrant RAG
                if message.tool_call and getattr(message.tool_call, "function_calls", None):
                    responses = []
                    for fc in message.tool_call.function_calls:
                        args = getattr(fc, "args", {}) or {}
                        query_arg = str(args.get("query") or "").strip()
                        await self.send_event({"event": "state_change", "state": "ai_generating"})
                        legal_res = await default_voice_orchestrator.consult_for_live_voice(
                            query=query_arg,
                            user_id=self.user_id,
                            case_id=self.case_id,
                            history=self.history,
                            language=self.language,
                        )
                        self._latest_sources = legal_res.get("sources", [])
                        await self.send_event({
                            "event": "visual_sources",
                            "sources": self._latest_sources,
                            "relevantSections": legal_res.get("relevantSections", []),
                            "citations": legal_res.get("citations", []),
                            "disclaimer": legal_res.get("disclaimer"),
                        })
                        responses.append(
                            types.FunctionResponse(
                                id=getattr(fc, "id", None),
                                name=getattr(fc, "name", _TOOL_NAME),
                                response={
                                    "groundedLegalGuidance": legal_res.get("answer", ""),
                                    "verifiedSections": legal_res.get("relevantSections", []),
                                },
                            )
                        )
                    if responses:
                        await live_session.send_tool_response(function_responses=responses)

                sc = message.server_content
                if not sc:
                    continue

                # 2. Live input speech transcription
                if sc.input_transcription and sc.input_transcription.text:
                    text = sc.input_transcription.text
                    self._current_user_text.append(text)
                    await self.send_event({
                        "event": "input_transcription",
                        "text": "".join(self._current_user_text).strip(),
                        "delta": text,
                        "isFinal": False,
                    })

                # 3. Live output speech transcription
                if sc.output_transcription and sc.output_transcription.text:
                    text = sc.output_transcription.text
                    self._current_ai_text.append(text)
                    await self.send_event({
                        "event": "output_transcription",
                        "text": "".join(self._current_ai_text).strip(),
                        "delta": text,
                    })

                # 4. Native 24 kHz PCM audio chunks
                if sc.model_turn and getattr(sc.model_turn, "parts", None):
                    for part in sc.model_turn.parts:
                        inline = getattr(part, "inline_data", None)
                        if inline and getattr(inline, "data", None):
                            raw_bytes = (
                                inline.data
                                if isinstance(inline.data, (bytes, bytearray))
                                else base64.b64decode(inline.data)
                            )
                            if raw_bytes:
                                b64 = base64.b64encode(raw_bytes).decode("ascii")
                                if not self._is_ai_speaking:
                                    self._is_ai_speaking = True
                                    await self.send_event({"event": "state_change", "state": "ai_speaking"})
                                await self.send_event({
                                    "event": "audio_chunk",
                                    "audio": b64,
                                    "sampleRate": 24000,
                                })

                # 5. Native barge-in interruption
                if sc.interrupted:
                    self._is_ai_speaking = False
                    self._current_ai_text.clear()
                    await self.send_event({
                        "event": "interrupted",
                        "message": "AI speech interrupted by user.",
                    })
                    await self.send_event({"event": "state_change", "state": "user_speaking"})

                # 6. Turn complete -> finalize transcripts for MongoDB persistence
                if sc.turn_complete:
                    self._is_ai_speaking = False
                    user_text = "".join(self._current_user_text).strip()
                    ai_text = "".join(self._current_ai_text).strip()
                    self._current_user_text.clear()
                    self._current_ai_text.clear()

                    if user_text:
                        self.history.append({"sender": "user", "content": user_text})
                    if ai_text:
                        self.history.append({"sender": "assistant", "content": ai_text})
                    self.history = self.history[-12:]

                    await self.send_event({
                        "event": "turn_complete",
                        "userTranscript": user_text,
                        "transcript": ai_text,
                        "sources": self._latest_sources,
                        "timestamp": time.time(),
                    })
                    self._latest_sources = []
                    await self.send_event({"event": "state_change", "state": "listening"})

            if not received_any:
                break
