# Real-Time Voice AI Sequence Diagram — Full-Duplex PCM WebSocket

This sequence diagram documents the verified end-to-end audio flow across `VoiceAssistantPage.jsx`, Node.js `voice.ws.gateway.js`, MongoDB `voice_sessions`, and FastAPI `/ws/internal/voice/{sessionId}`.

```mermaid
sequenceDiagram
    actor User
    participant Web as React VoiceAssistantPage
    participant NodeREST as Node Express /api/v1/voice
    participant NodeWS as Node WS Gateway
    participant Mongo as MongoDB voice_sessions
    participant FastAPI as FastAPI WS /ws/internal/voice
    participant Engine as local_pcm_rag or gemini_live
    participant Qdrant as Qdrant Academic KB

    User->>Web: Click Start Voice Session
    Web->>NodeREST: POST /api/v1/voice/sessions (JWT Bearer)
    NodeREST->>Mongo: Create VoiceSession (vs_..., status=active)
    NodeREST->>FastAPI: POST /internal/voice/sessions/{id}/token (X-AI-Service-Secret)
    FastAPI-->>NodeREST: Return HMAC-SHA256 sessionToken
    NodeREST-->>Web: Return sessionId + short-lived sessionToken

    Web->>NodeWS: WS Upgrade /api/v1/voice/ws/{sessionId}?sessionToken=...&accessToken=...
    NodeWS->>NodeWS: Verify JWT, Role, VoiceSession Ownership & Secret
    NodeWS->>FastAPI: Upstream WS + X-AI-Service-Secret + X-Legal-Corpus
    FastAPI->>FastAPI: Verify Secret & HMAC sessionToken
    FastAPI-->>NodeWS: Event: connected (engineMode, 16k in / 24k out)
    NodeWS-->>Web: Forward connected event

    loop Full-Duplex Audio Streaming
        Web->>NodeWS: Binary 16 kHz Int16 PCM Mic Frames
        NodeWS->>FastAPI: Forward Binary PCM Frames
        FastAPI->>Engine: VAD Speech Detection + Local Whisper STT
        Engine->>Qdrant: Retrieve Grounded Legal Context
        Engine-->>FastAPI: Synthesize Reply + 24 kHz PCM Audio Chunks
        FastAPI-->>NodeWS: JSON Events: input_transcription, audio_chunk, turn_complete
        NodeWS-->>Web: Forward Audio Chunks to AudioBufferSourceNode
        Web-->>User: Play Streamed Voice Response & Display Citations
        NodeWS->>Mongo: Persist Final User + Assistant Turns & Latency
    end

    opt Barge-In Interruption
        User->>Web: Speaks While AI Speaking / Clicks Interrupt
        Web->>NodeWS: JSON event interrupt
        NodeWS->>FastAPI: Forward interrupt & Cancel TTS Stream
        FastAPI-->>Web: Flush Audio Queue & Reset to listening
    end
```

## Key Implementation Details
- **Browser Secret Isolation**: `AI_SERVICE_SECRET`, `GEMINI_API_KEY`, and `NVIDIA_API_KEY` never leave the server tier; the browser receives only an expiring HMAC `sessionToken`.
- **Single Active Socket Per Session**: `voice.ws.gateway.js` replaces stale client sockets on reconnect and injects prior turn history from MongoDB on `init`.
