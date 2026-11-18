import json
import logging
from typing import Optional
from fastapi import APIRouter, WebSocket, WebSocketDisconnect, Header, HTTPException, status
from app.core.config import settings
from app.services.voice.session_manager import default_voice_session_manager

logger = logging.getLogger("nyaya.api.voice")
router = APIRouter(tags=["Internal Real-Time Voice Intelligence"])


def _verify_internal_secret(x_ai_service_secret: Optional[str] = Header(None, alias="X-AI-Service-Secret")):
    if settings.AI_SERVICE_SECRET and x_ai_service_secret != settings.AI_SERVICE_SECRET:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Unauthorized: Invalid internal AI service secret",
        )


@router.websocket("/ws/internal/voice/{session_id}")
async def voice_websocket_endpoint(websocket: WebSocket, session_id: str):
    """
    Bidirectional Full-Duplex Audio & Control WebSocket.
    Streams incoming client PCM frames, evaluates real-time VAD & noise suppression,
    detects barge-in interruption, and streams incremental outgoing audio chunks.
    """
    await websocket.accept()
    logger.info(f"Voice WebSocket accepted for session: {session_id}")

    ctx = default_voice_session_manager.get_or_create_session(session_id)

    async def send_event(data: dict):
        try:
            await websocket.send_text(json.dumps(data))
        except Exception as e:
            logger.debug(f"Failed to send event on WebSocket ({session_id}): {e}")

    # Acknowledge connection
    await send_event({
        "event": "connected",
        "sessionId": session_id,
        "state": "listening",
        "targetLatencyMs": 300,
    })

    try:
        while True:
            message = await websocket.receive()

            if "bytes" in message and message["bytes"]:
                raw_pcm = message["bytes"]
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
                        ctx.user_id = payload.get("userId", ctx.user_id)
                        ctx.case_id = payload.get("caseId", ctx.case_id)
                        ctx.language = payload.get("language", ctx.language)
                        await send_event({"event": "ready", "sessionId": session_id})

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
        default_voice_session_manager.remove_session(session_id)


@router.get("/internal/voice/sessions/{session_id}/metrics")
def get_voice_metrics(
    session_id: str,
    x_ai_service_secret: Optional[str] = Header(None, alias="X-AI-Service-Secret"),
):
    """Diagnostic probe for voice session latency metrics and VAD state."""
    _verify_internal_secret(x_ai_service_secret)
    session = default_voice_session_manager._sessions.get(session_id)
    if not session:
        return {"success": False, "error": "Session not active"}

    return {
        "success": True,
        "sessionId": session_id,
        "state": session.interruption_manager.state,
        "currentTurnId": session.interruption_manager.current_turn_id,
        "latencyMetrics": session.latency_metrics,
        "turnsCount": len(session.turns),
    }
