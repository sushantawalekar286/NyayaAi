"""
LocalSTTService — faster-whisper based local speech-to-text transcription.

Uses the Whisper tiny model by default for fast CPU inference with minimal RAM.
Accepts WebM/Opus, WAV, MP3, or any ffmpeg-supported format via faster-whisper.
Applies Indian legal term normalization after transcription.

Design rules:
- Never fabricates or invents a transcript.
- Deletes temp files after processing regardless of outcome.
- Does not log audio content or user speech text at INFO level.
- Returns empty string for unintelligible/silent audio.
"""

import io
import os
import re
import logging
import tempfile
import threading
from typing import Optional

# PyAV >= 14 compatibility patch for faster-whisper (faster-whisper passes metadata_errors='ignore')
try:
    import av
    _orig_av_open = av.open

    def _safe_av_open(*args, **kwargs):
        kwargs.pop("metadata_errors", None)
        return _orig_av_open(*args, **kwargs)

    av.open = _safe_av_open
except ImportError:
    pass

logger = logging.getLogger("nyaya.voice.local_stt")

# Indian legal vocabulary normalization (same as StreamingSTTService)
_LEGAL_REPLACEMENTS = [
    (r"\bbnss\b", "BNSS 2023"),
    (r"\bbns\b", "BNS 2023"),
    (r"\bbsa\b", "BSA 2023"),
    (r"\bcrpc\b", "CrPC 1973"),
    (r"\bipc\b", "IPC 1860"),
    (r"\biea\b", "IEA 1872"),
    (r"\b(?:sec\.?|section)\s*([0-9]+[a-z]?)\b", r"Section \1"),
    (r"\b(?:art\.?|article)\s*([0-9]+[a-z]?)\b", r"Article \1"),
    (r"\bputtaswamy\b", "K.S. Puttaswamy"),
    (r"\bdk basu\b", "D.K. Basu"),
    (r"\bartil\b", "Satender Kumar Antil"),
]

# Max audio file size: 25 MB
MAX_AUDIO_BYTES = 25 * 1024 * 1024

# Supported MIME types → extension hints for ffmpeg
_MIME_TO_EXT = {
    "audio/webm": ".webm",
    "audio/webm;codecs=opus": ".webm",
    "audio/ogg": ".ogg",
    "audio/ogg;codecs=opus": ".ogg",
    "audio/wav": ".wav",
    "audio/x-wav": ".wav",
    "audio/mp4": ".mp4",
    "audio/mpeg": ".mp3",
    "audio/mp3": ".mp3",
    "audio/flac": ".flac",
}


def _normalize_legal_terms(text: str) -> str:
    """Standardize Indian legal terminology in a transcript string."""
    if not text:
        return ""
    result = text
    for pattern, repl in _LEGAL_REPLACEMENTS:
        result = re.sub(pattern, repl, result, flags=re.IGNORECASE)
    return result


class LocalSTTService:
    """
    Local Whisper-based speech-to-text using faster-whisper.

    Model loading is lazy and thread-safe. The model is loaded once on the
    first transcription request and reused across all subsequent calls.

    Thread safety: model loading uses a threading.Lock so concurrent first
    requests will not load the model twice.
    """

    # Class-level shared model and lock
    _model = None
    _model_lock = threading.Lock()
    _model_name: str = "tiny"
    _load_attempted: bool = False
    _load_error: Optional[str] = None

    def __init__(self, model_name: str = "tiny"):
        # Allow override but default to tiny for fast CPU inference
        LocalSTTService._model_name = model_name

    @classmethod
    def _ensure_model(cls) -> bool:
        """
        Load the Whisper model once. Returns True if model is ready.
        Thread-safe via class-level lock.
        """
        if cls._model is not None:
            return True
        with cls._model_lock:
            if cls._model is not None:
                return True
            if cls._load_attempted and cls._load_error:
                return False
            cls._load_attempted = True
            try:
                from faster_whisper import WhisperModel
                logger.info("Loading faster-whisper model '%s' on CPU (int8)...", cls._model_name)
                cls._model = WhisperModel(cls._model_name, device="cpu", compute_type="int8")
                logger.info("faster-whisper model '%s' loaded successfully.", cls._model_name)
                return True
            except Exception as exc:
                cls._load_error = str(exc)
                logger.error("Failed to load faster-whisper model: %s", exc)
                return False

    @property
    def is_available(self) -> bool:
        """True if faster-whisper is installed (model may not yet be loaded)."""
        try:
            import faster_whisper  # noqa: F401
            return True
        except ImportError:
            return False

    def transcribe(
        self,
        audio_bytes: bytes,
        mime_type: str = "audio/webm",
        language: str = "en",
        max_seconds: float = 120.0,
    ) -> str:
        """
        Transcribe audio bytes to text.

        Args:
            audio_bytes: Raw audio data (WebM/Opus, WAV, OGG, MP4, MP3, FLAC).
            mime_type: MIME type hint for the audio format.
            language: BCP-47 language code hint (e.g. "en", "hi"). None = auto-detect.
            max_seconds: Max allowed audio duration in seconds.

        Returns:
            Normalized transcript string, or "" for silent/unintelligible audio.

        Raises:
            ValueError: If audio is too large, duration exceeded, or empty.
            RuntimeError: If the model could not be loaded or transcription failed.
        """
        if not audio_bytes:
            return ""

        if len(audio_bytes) > MAX_AUDIO_BYTES:
            raise ValueError(
                f"Audio file too large: {len(audio_bytes) // (1024*1024)} MB > 25 MB limit."
            )

        if not self._ensure_model():
            raise RuntimeError(
                f"Local STT model unavailable: {self._load_error or 'model could not be loaded'}"
            )

        # Map MIME to file extension for temp file
        mime_clean = mime_type.split(";")[0].strip().lower()
        ext = _MIME_TO_EXT.get(mime_clean, ".webm")

        tmp_path = None
        try:
            with tempfile.NamedTemporaryFile(suffix=ext, delete=False) as tmp:
                tmp.write(audio_bytes)
                tmp_path = tmp.name

            # Transcribe with faster-whisper
            # beam_size=1 for fast CPU inference
            lang_hint = language[:2] if language and len(language) >= 2 else None
            if lang_hint == "en":
                lang_hint = "en"
            elif not lang_hint:
                lang_hint = None

            # Primary pass: with VAD filter to suppress background noise
            segments, info = self._model.transcribe(
                tmp_path,
                beam_size=1,
                language=lang_hint,
                vad_filter=True,
                vad_parameters={"min_silence_duration_ms": 300},
                condition_on_previous_text=False,
            )

            full_text = " ".join(seg.text.strip() for seg in segments if seg.text.strip())

            # Fallback pass: if VAD filtered out quiet/conversational speech, retry without VAD
            if not full_text:
                logger.debug("Primary VAD pass yielded empty transcript; attempting fallback with vad_filter=False...")
                try:
                    segments_raw, _ = self._model.transcribe(
                        tmp_path,
                        beam_size=1,
                        language=lang_hint,
                        vad_filter=False,
                        condition_on_previous_text=False,
                    )
                    full_text = " ".join(seg.text.strip() for seg in segments_raw if seg.text.strip())
                except Exception as fb_err:
                    logger.warning("Fallback transcription failed: %s", fb_err)

            # Check duration
            if info.duration > max_seconds:
                raise ValueError(
                    f"Audio duration {info.duration:.1f}s exceeds {max_seconds}s limit."
                )

            if not full_text:
                logger.debug("Transcription returned empty text (silent or unintelligible audio).")
                return ""

            normalized = _normalize_legal_terms(full_text)
            logger.info("Transcription complete (%.1fs audio, %d chars).", info.duration, len(normalized))
            return normalized

        except (ValueError, RuntimeError):
            raise
        except Exception as exc:
            logger.error("Transcription failed: %s", type(exc).__name__)
            raise RuntimeError(f"Transcription failed: {exc}") from exc
        finally:
            if tmp_path and os.path.exists(tmp_path):
                try:
                    os.unlink(tmp_path)
                except OSError:
                    pass

    def transcribe_pcm16(
        self,
        pcm_bytes: bytes,
        sample_rate: int = 16000,
        language: str = "en",
        max_seconds: float = 120.0,
    ) -> str:
        """
        Transcribe raw 16-bit signed mono PCM bytes directly in memory
        (used by the real-time WebSocket PCM pipeline without MediaRecorder uploads).
        """
        if not pcm_bytes or len(pcm_bytes) < 3200:
            return ""
        import wave

        buf = io.BytesIO()
        with wave.open(buf, "wb") as wf:
            wf.setnchannels(1)
            wf.setsampwidth(2)
            wf.setframerate(sample_rate)
            wf.writeframes(pcm_bytes)
        return self.transcribe(
            buf.getvalue(),
            mime_type="audio/wav",
            language=language,
            max_seconds=max_seconds,
        )


# Module-level singleton
default_local_stt = LocalSTTService(model_name="tiny")
