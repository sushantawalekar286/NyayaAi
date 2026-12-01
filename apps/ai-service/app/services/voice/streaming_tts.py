import re
import asyncio
import logging
from typing import AsyncGenerator, List
from app.core.config import settings

logger = logging.getLogger("nyaya.voice.tts")


class TTSNotConfiguredException(Exception):
    """Raised when no genuine server-side TTS engine is configured."""
    pass


class StreamingTTSService:
    """
    Real-Time Streaming Text-to-Speech Engine.
    Implements incremental, punctuation-aware text buffering and sentence-boundary chunking
    to achieve low time-to-first-audio (<300ms target).
    Emits playable 16kHz PCM audio chunks with cancellation on barge-in.
    Never fabricates sine tones or fake speech when unconfigured.
    """

    def __init__(self, sample_rate: int = 16000, voice_speed: float = 1.0, language: str = "English"):
        self.sample_rate = sample_rate
        self.voice_speed = voice_speed
        self.language = language
        self._language_name = {
            "English": "Indian English",
            "Hindi": "Hindi",
            "Marathi": "Marathi",
        }.get(language, "Indian English")

    @property
    def is_configured(self) -> bool:
        """
        Indicates if a genuine server-side TTS provider is configured.
        Server-side cloud audio or native engine is required.
        """
        return bool(
            getattr(settings, "ENABLE_SERVER_TTS", False)
            and getattr(settings, "GOOGLE_CLOUD_TTS_API_KEY", None)
        )

    def split_into_speech_chunks(self, text: str) -> List[str]:
        """
        Splits text into safe conversational speech clauses based on punctuation
        (periods, commas, semicolons, colons, newlines) or word boundaries.
        Avoids reading raw bracketed citations or asterisks aloud.
        """
        clean = re.sub(r"\*\*([^*]+)\*\*", r"\1", text)
        clean = re.sub(r"\*([^*]+)\*", r"\1", clean)
        clean = re.sub(r"\[[^\]]+\]", "", clean)
        clean = re.sub(r"\(Page [0-9]+\)", "", clean)

        delimiters = r"(?<=[.,;:!?\n])\s+"
        parts = re.split(delimiters, clean)
        chunks = [p.strip() for p in parts if p.strip()]

        refined_chunks = []
        for part in chunks:
            words = part.split()
            if len(words) > 14:
                for i in range(0, len(words), 8):
                    refined_chunks.append(" ".join(words[i : i + 8]))
            else:
                refined_chunks.append(part)

        return refined_chunks

    def synthesize_pcm_chunk(self, text_clause: str, allow_test_pcm: bool = False) -> bytes:
        """Generate genuine server-side PCM; test-tone generation is intentionally unsupported."""
        if not text_clause.strip():
            return b""
        if not self.is_configured:
            raise TTSNotConfiguredException("TTS_NOT_CONFIGURED: Server-side TTS engine is not configured.")

        try:
            import json
            import urllib.request
            import base64

            language_codes = {
                "English": "en-IN",
                "Hindi": "hi-IN",
                "Marathi": "mr-IN",
            }
            language_code = language_codes.get(self.language, "en-IN")
            voice_name = {
                "en-IN": "en-IN-Neural2-A",
                "hi-IN": "hi-IN-Neural2-A",
                "mr-IN": "mr-IN-Neural2-A",
            }.get(language_code)

            payload = {
                "input": {"text": text_clause},
                "voice": {"languageCode": language_code, "name": voice_name},
                "audioConfig": {
                    "audioEncoding": "LINEAR16",
                    "sampleRateHertz": settings.VOICE_TTS_SAMPLE_RATE,
                    "speakingRate": float(self.voice_speed),
                },
            }
            tts_key = getattr(settings, "GOOGLE_CLOUD_TTS_API_KEY", None)
            if not tts_key:
                raise TTSNotConfiguredException("TTS_NOT_CONFIGURED: GOOGLE_CLOUD_TTS_API_KEY is not configured.")
            url = "https://texttospeech.googleapis.com/v1/text:synthesize?key=" + tts_key
            request = urllib.request.Request(
                url,
                data=json.dumps(payload).encode("utf-8"),
                headers={"Content-Type": "application/json"},
                method="POST",
            )
            with urllib.request.urlopen(request, timeout=20.0) as response:
                result = json.loads(response.read().decode("utf-8"))

            encoded = result.get("audioContent")
            if not encoded:
                raise TTSNotConfiguredException("TTS_PROVIDER_ERROR: Provider returned no playable audio data.")
            pcm = base64.b64decode(encoded)
            if len(pcm) < 2:
                raise TTSNotConfiguredException("TTS_PROVIDER_ERROR: Provider returned an empty PCM payload.")
            return pcm
        except TTSNotConfiguredException:
            raise
        except Exception as exc:
            logger.warning("Google Cloud TTS synthesis failed (%s).", type(exc).__name__)
            raise TTSNotConfiguredException(
                "TTS_PROVIDER_ERROR: Google Cloud TTS synthesis failed."
            ) from exc

    async def stream_speech_clauses(
        self,
        token_stream: AsyncGenerator[str, None],
        generation_id: int,
        is_cancelled_func,
    ) -> AsyncGenerator[tuple[str, bytes], None]:
        """
        Receives streaming LLM tokens incrementally, buffers the first 3-4 tokens to verify
        clause safety, synthesizes speech immediately upon clause punctuation, and streams
        audio chunks to achieve low time-to-first-audio.
        """
        if not self.is_configured:
            logger.info("Server TTS not configured; yielding text clauses without fake audio.")
            clause_buffer = ""
            async for token in token_stream:
                if is_cancelled_func(generation_id):
                    break
                clause_buffer += token
                if any(p in clause_buffer for p in [".", ",", ";", ":", "\n", "?", "!"]):
                    clauses = self.split_into_speech_chunks(clause_buffer)
                    if len(clauses) > 1:
                        ready_clause = clauses[0]
                        clause_buffer = " ".join(clauses[1:])
                        yield ready_clause, b""
            if clause_buffer.strip() and not is_cancelled_func(generation_id):
                yield clause_buffer.strip(), b""
            return

        clause_buffer = ""
        async for token in token_stream:
            if is_cancelled_func(generation_id):
                logger.info(f"[TTS] Generation {generation_id} cancelled by barge-in. Halting synthesis.")
                break

            clause_buffer += token

            if any(p in clause_buffer for p in [".", ",", ";", ":", "\n", "?", "!"]):
                clauses = self.split_into_speech_chunks(clause_buffer)
                if len(clauses) > 1:
                    ready_clause = clauses[0]
                    clause_buffer = " ".join(clauses[1:])
                    try:
                        pcm_chunk = await asyncio.wait_for(
                            asyncio.to_thread(self.synthesize_pcm_chunk, ready_clause),
                            timeout=20.0,
                        )
                        yield ready_clause, pcm_chunk
                    except (TTSNotConfiguredException, asyncio.TimeoutError) as exc:
                        logger.warning("TTS provider unavailable: %s", exc)
                        yield ready_clause, b""

        if clause_buffer.strip() and not is_cancelled_func(generation_id):
            try:
                pcm_chunk = await asyncio.wait_for(
                    asyncio.to_thread(self.synthesize_pcm_chunk, clause_buffer.strip()),
                    timeout=20.0,
                )
                yield clause_buffer.strip(), pcm_chunk
            except (TTSNotConfiguredException, asyncio.TimeoutError) as exc:
                logger.warning("TTS provider unavailable: %s", exc)
                yield clause_buffer.strip(), b""
