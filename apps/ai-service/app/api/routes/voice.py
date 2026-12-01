import json
import logging
import hmac
import hashlib
import time
import asyncio
from typing import Any, Dict, List, Optional
from fastapi import APIRouter, Depends, Header, HTTPException, Query, Request, Response, UploadFile, File, Form, WebSocket, WebSocketDisconnect, status
from fastapi.responses import StreamingResponse
from pydantic import BaseModel, Field
from app.core.config import settings
from app.services.voice.session_manager import default_voice_session_manager
from app.services.voice.local_stt import default_local_stt

logger = logging.getLogger("nyaya.api.voice")
router = APIRouter(tags=["Internal Real-Time Voice Intelligence"])

# Max audio upload: 25 MB
_MAX_AUDIO_BYTES = 25 * 1024 * 1024

# Language code → BCP-47 hint for Whisper
_LANGUAGE_TO_WHISPER = {
    "English": "en",
    "Hindi": "hi",
    "Marathi": "mr",
    "Bengali": "bn",
    "Tamil": "ta",
    "Telugu": "te",
    "Gujarati": "gu",
}


from app.core.internal_auth import verify_internal_secret as _verify_internal_secret


VOICE_LANGUAGES = {"English", "Hindi", "Marathi", "Bengali", "Tamil", "Telugu", "Gujarati"}


class VoiceSessionTokenRequest(BaseModel):
    user_id: str = Field(min_length=1, max_length=128)
    case_id: Optional[str] = Field(default=None, max_length=128)


class VoiceTurnRequest(BaseModel):
    user_id: str = Field(min_length=1, max_length=128)
    case_id: Optional[str] = Field(default=None, max_length=128)
    language: str = Field(default="English", min_length=1, max_length=32)
    transcript: str = Field(min_length=1, max_length=4000)
    history: Optional[List[Dict[str, Any]]] = Field(default=None)


@router.post("/internal/voice/sessions/{session_id}/token")
def issue_voice_session_token(
    session_id: str,
    payload: VoiceSessionTokenRequest,
    _: str = Depends(_verify_internal_secret),
):
    if not session_id.startswith("vs_") or ":" in session_id or ":" in payload.user_id:
        raise HTTPException(status_code=400, detail="Invalid voice session identity.")
    if payload.case_id and ":" in payload.case_id:
        raise HTTPException(status_code=400, detail="Invalid voice case identity.")

    secret = settings.VOICE_SESSION_SECRET or settings.AI_SERVICE_SECRET
    if not secret:
        raise HTTPException(status_code=503, detail="Voice session signing is not configured.")

    expires_at = int(time.time()) + 15 * 60
    token_payload = (
        f"{session_id}:{payload.user_id}:{expires_at}:{payload.case_id or '-'}"
    )
    signature = hmac.new(
        secret.encode("utf-8"),
        token_payload.encode("utf-8"),
        hashlib.sha256,
    ).hexdigest()
    return {
        "success": True,
        "data": {"sessionToken": f"{token_payload}.{signature}"},
    }


@router.post("/internal/voice/sessions/{session_id}/turns")
async def process_voice_turn(
    session_id: str,
    payload: VoiceTurnRequest,
    request: Request,
    _: str = Depends(_verify_internal_secret),
):
    if not session_id.startswith("vs_") or ":" in session_id:
        raise HTTPException(status_code=400, detail="Invalid voice session identity.")
    if payload.language not in VOICE_LANGUAGES:
        raise HTTPException(status_code=400, detail="Unsupported voice language.")
    if not payload.transcript.strip():
        raise HTTPException(status_code=400, detail="Transcript cannot be empty.")

    task = asyncio.create_task(
        default_voice_session_manager.process_text_turn(
            session_id=session_id,
            user_id=payload.user_id,
            case_id=payload.case_id,
            language=payload.language,
            transcript=payload.transcript.strip(),
            history=payload.history,
        )
    )
    try:
        while not task.done():
            await asyncio.wait({task}, timeout=0.25)
            if await request.is_disconnected():
                task.cancel()
                await asyncio.gather(task, return_exceptions=True)
                return Response(status_code=499)
        try:
            result = task.result()
        except PermissionError as exc:
            raise HTTPException(status_code=403, detail=str(exc)) from exc
        except ValueError as exc:
            raise HTTPException(status_code=409, detail=str(exc)) from exc
        except TimeoutError as exc:
            raise HTTPException(status_code=504, detail="Voice response generation timed out.") from exc
        except RuntimeError as exc:
            raise HTTPException(status_code=502, detail=str(exc)) from exc
        return {"success": True, "data": result}
    except asyncio.CancelledError:
        if not task.done():
            task.cancel()
            await asyncio.gather(task, return_exceptions=True)
        raise


@router.post("/internal/voice/sessions/{session_id}/turns/stream")
async def stream_voice_turn(
    session_id: str,
    payload: VoiceTurnRequest,
    request: Request,
    _: str = Depends(_verify_internal_secret),
):
    """Stream spoken clauses, visual sources, and completion events as SSE."""
    if not session_id.startswith("vs_") or ":" in session_id:
        raise HTTPException(status_code=400, detail="Invalid voice session identity.")
    if payload.language not in VOICE_LANGUAGES:
        raise HTTPException(status_code=400, detail="Unsupported voice language.")
    if not payload.transcript.strip():
        raise HTTPException(status_code=400, detail="Transcript cannot be empty.")

    async def sse_generator():
        try:
            async for evt in default_voice_session_manager.stream_text_turn_events(
                session_id=session_id,
                user_id=payload.user_id,
                case_id=payload.case_id,
                language=payload.language,
                transcript=payload.transcript.strip(),
                history=payload.history,
                is_disconnected_func=request.is_disconnected,
            ):
                event_name = evt.get("event", "message")
                yield f"event: {event_name}\ndata: {json.dumps(evt)}\n\n"
        except PermissionError as exc:
            yield f"event: error\ndata: {json.dumps({'code': 'FORBIDDEN', 'message': str(exc)})}\n\n"
        except ValueError as exc:
            yield f"event: error\ndata: {json.dumps({'code': 'CONFLICT', 'message': str(exc)})}\n\n"
        except Exception:
            yield f"event: error\ndata: {json.dumps({'code': 'VOICE_STREAM_FAILED', 'message': 'Voice streaming failed.'})}\n\n"

    return StreamingResponse(
        sse_generator(),
        media_type="text/event-stream",
        headers={
            "Cache-Control": "no-cache",
            "Connection": "keep-alive",
            "X-Accel-Buffering": "no",
        },
    )


@router.post("/internal/voice/sessions/{session_id}/interrupt")
def interrupt_voice_generation(
    session_id: str,
    _: str = Depends(_verify_internal_secret),
):
    interrupted = default_voice_session_manager.interrupt_session(session_id)
    return {"success": True, "data": {"interrupted": interrupted}}


@router.post("/internal/voice/sessions/{session_id}/end")
def end_internal_voice_session(
    session_id: str,
    _: str = Depends(_verify_internal_secret),
):
    default_voice_session_manager.remove_session(session_id)
    return {"success": True, "data": {"sessionId": session_id, "status": "ended"}}


@router.post("/internal/voice/transcribe")
async def transcribe_audio(
    audio: UploadFile = File(..., description="Audio recording (WebM/Opus, WAV, OGG, MP4, MP3)"),
    language: str = Form(default="English", description="Session language (English, Hindi, etc.)"),
    _: str = Depends(_verify_internal_secret),
):
    """
    Local Whisper-based speech-to-text transcription endpoint.
    Accepts a multipart audio file and returns the recognized transcript.
    Audio is processed in memory using faster-whisper (tiny model, CPU int8).
    Temp files are deleted immediately after transcription.
    Raw audio is never logged or persisted.
    """
    if not default_local_stt.is_available:
        raise HTTPException(
            status_code=503,
            detail="Local STT engine is not installed. Run: pip install faster-whisper",
        )

    # Validate content type
    mime_type = audio.content_type or "audio/webm"
    supported_mimes = {
        "audio/webm", "audio/webm;codecs=opus", "audio/ogg", "audio/ogg;codecs=opus",
        "audio/wav", "audio/x-wav", "audio/mp4", "audio/mpeg", "audio/mp3", "audio/flac",
    }
    # Accept any audio/* prefix; reject non-audio
    if not mime_type.startswith("audio/"):
        raise HTTPException(
            status_code=415,
            detail=f"Unsupported audio format: {mime_type}. Use WebM, WAV, OGG, MP4, or MP3.",
        )

    # Read audio bytes with size limit
    try:
        audio_bytes = await audio.read(_MAX_AUDIO_BYTES + 1)
    except Exception as exc:
        raise HTTPException(status_code=400, detail=f"Failed to read audio data: {exc}")

    if len(audio_bytes) > _MAX_AUDIO_BYTES:
        raise HTTPException(
            status_code=413,
            detail=f"Audio file too large ({len(audio_bytes) // (1024*1024)} MB). Maximum is 25 MB.",
        )

    if len(audio_bytes) < 100:
        return {"success": True, "data": {"transcript": "", "language": language, "empty": True}}

    # Map session language to Whisper BCP-47 hint
    whisper_lang = _LANGUAGE_TO_WHISPER.get(language, "en")

    try:
        transcript = await asyncio.wait_for(
            asyncio.to_thread(
                default_local_stt.transcribe,
                audio_bytes,
                mime_type,
                whisper_lang,
            ),
            timeout=60.0,
        )
    except asyncio.TimeoutError:
        raise HTTPException(status_code=504, detail="STT transcription timed out after 60 seconds.")
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc))
    except RuntimeError as exc:
        raise HTTPException(status_code=503, detail=str(exc))

    return {
        "success": True,
        "data": {
            "transcript": transcript,
            "language": language,
            "empty": not bool(transcript.strip()),
        },
    }


def _verify_voice_session_token(
    session_id: str,
    user_id: Optional[str],
    token: Optional[str],
) -> Optional[Dict[str, Optional[str]]]:
    if not token or not user_id:
        return None

    try:
        payload, signature = token.rsplit('.', 1)
        token_session_id, token_user_id, expires_text, token_case_id = payload.rsplit(':', 3)
        if token_session_id != session_id or token_user_id != user_id:
            return None
        expires_at = int(expires_text)
        if expires_at < int(time.time()):
            return None

        voice_secret = settings.VOICE_SESSION_SECRET or settings.AI_SERVICE_SECRET
        secret = voice_secret.encode('utf-8')
        expected = hmac.new(secret, payload.encode('utf-8'), hashlib.sha256).hexdigest()
        if not hmac.compare_digest(signature, expected):
            return None
        return {
            "user_id": token_user_id,
            "case_id": None if token_case_id == "-" else token_case_id,
        }
    except (TypeError, ValueError):
        return None


@router.websocket("/ws/internal/voice/{session_id}")
async def voice_websocket_endpoint(
    websocket: WebSocket,
    session_id: str,
    token: Optional[str] = Query(None),
    userId: Optional[str] = Query(None),
    language: Optional[str] = Query("English"),
    x_ai_service_secret: Optional[str] = Header(None, alias="X-AI-Service-Secret"),
):
    """
    Bidirectional Full-Duplex Audio & Control WebSocket.
    Streams incoming client PCM frames, evaluates real-time VAD & noise suppression,
    detects barge-in interruption, and streams incremental outgoing audio chunks.
    Secured by short-lived session token (no internal secret exposed to client).
    """
    # Validate session format and narrowly scoped short-lived session token
    if not session_id or not session_id.startswith("vs_"):
        await websocket.close(code=status.WS_1008_POLICY_VIOLATION, reason="Invalid session format")
        return
    try:
        _verify_internal_secret(x_ai_service_secret)
    except HTTPException:
        await websocket.close(
            code=status.WS_1008_POLICY_VIOLATION,
            reason="Internal voice transport is restricted to the Node service",
        )
        return
    session_claims = _verify_voice_session_token(session_id, userId, token)
    if session_claims is None:
        await websocket.close(code=status.WS_1008_POLICY_VIOLATION, reason="Invalid or expired voice session token")
        return

    await websocket.accept()
    logger.info("Voice WebSocket accepted for session: %s", session_id)

    ctx = default_voice_session_manager.get_or_create_session(
        session_id=session_id,
        user_id=session_claims["user_id"],
        case_id=session_claims["case_id"],
        language=language if language in VOICE_LANGUAGES else "English",
    )
    if language in VOICE_LANGUAGES:
        ctx.language = language

    async def send_event(data: dict):
        try:
            ev_name = data.get("event", "unknown")
            if ev_name not in ("audio_chunk", "vad_metrics"):
                logger.info("[%s] FastAPI->WS sending event=%s", session_id, ev_name)
            await websocket.send_text(json.dumps(data))
        except Exception as e:
            logger.warning("[%s] Failed to send event on WebSocket: %s", session_id, e)

    from app.services.voice.gemini_live_bridge import GeminiLiveBridge

    engine_pref = (settings.VOICE_ENGINE_MODE or "auto").lower().strip()
    use_gemini_live = (engine_pref != "local_pcm") and GeminiLiveBridge.is_configured()
    gemini_bridge: Optional[GeminiLiveBridge] = None
    logger.info("[%s] WS engine selected: %s (pref=%s)", session_id, "gemini_live" if use_gemini_live else "local_pcm_rag", engine_pref)

    if use_gemini_live:
        gemini_bridge = GeminiLiveBridge(
            session_id=session_id,
            user_id=session_claims["user_id"],
            case_id=session_claims["case_id"],
            language=ctx.language,
            history=ctx.history,
            send_event=send_event,
        )
        await gemini_bridge.start()
    else:
        await send_event({
            "event": "connected",
            "sessionId": session_id,
            "engineMode": "local_pcm_rag",
            "inputSampleRate": 16000,
            "outputSampleRate": 24000,
            "state": "listening",
            "targetLatencyMs": 300,
            "sttConfigured": default_local_stt.is_available,
            "ttsConfigured": ctx.tts.is_configured or ctx.local_pcm_tts.is_available,
        })

    try:
        while True:
            message = await websocket.receive()

            if "bytes" in message and message["bytes"]:
                raw_pcm = message["bytes"]
                if gemini_bridge is not None:
                    await gemini_bridge.send_pcm16(raw_pcm)
                else:
                    await default_voice_session_manager.handle_incoming_audio_frame(
                        session_id=session_id,
                        raw_pcm=raw_pcm,
                        websocket_send_func=send_event,
                    )

            elif "text" in message and message["text"]:
                try:
                    payload = json.loads(message["text"])
                    event_type = payload.get("event")

                    if event_type == "init":
                        ctx.language = payload.get("language", ctx.language)
                        if isinstance(payload.get("history"), list):
                            from app.services.voice.conversation_orchestrator import default_voice_orchestrator
                            ctx.history = default_voice_orchestrator.hydrate_history(
                                ctx.history, payload["history"]
                            )
                        if gemini_bridge is not None:
                            gemini_bridge.language = ctx.language
                            if ctx.history:
                                gemini_bridge.history = list(ctx.history)
                        await send_event({"event": "ready", "sessionId": session_id})

                    elif event_type == "client_transcript":
                        text = payload.get("text", "")
                        is_final = payload.get("isFinal", False)
                        if is_final and text:
                            await default_voice_session_manager.handle_client_final_transcript(
                                session_id=session_id,
                                transcript=text,
                                websocket_send_func=send_event,
                            )
                        elif text:
                            ctx.client_stt_active = True
                            ctx.stt.set_interim_text(text)
                            await send_event({
                                "event": "partial_transcript",
                                "text": text,
                            })

                    elif event_type == "interrupt":
                        logger.info(f"[{session_id}] Client initiated explicit barge-in interrupt.")
                        was_interrupted = ctx.interruption_manager.trigger_barge_in(
                            detected_at_timestamp=payload.get("timestamp")
                        )
                        await send_event({
                            "event": "interrupted",
                            "generationId": ctx.interruption_manager.current_generation_id,
                            "wasInterrupted": was_interrupted,
                        })

                    elif event_type == "end":
                        logger.info(f"[{session_id}] Voice session ended by client.")
                        await send_event({
                            "event": "session_ended",
                            "sessionId": session_id,
                            "latencyMetrics": ctx.latency_metrics,
                            "turns": ctx.turns,
                        })
                        break

                except json.JSONDecodeError:
                    pass

    except WebSocketDisconnect:
        logger.info(f"Voice WebSocket disconnected for session: {session_id}")
    except Exception as e:
        logger.error(f"Voice WebSocket error for session {session_id}: {e}")
    finally:
        if gemini_bridge is not None:
            await gemini_bridge.close()
        default_voice_session_manager.remove_session(session_id)
