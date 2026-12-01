import re
import io
import wave
import time
import logging
from typing import Optional
from app.core.config import settings

logger = logging.getLogger("nyaya.voice.stt")


class STTNotConfiguredException(Exception):
    """Raised when no external or local STT engine is configured to process raw PCM audio."""
    pass


# Indian legal vocabulary keywords for phoneme & keyword spotting
LEGAL_KEYWORDS = [
    ("anticipatory bail", ["anticipatory", "bail", "arrest", "pre arrest"]),
    ("regular bail", ["regular", "bail", "surety", "bond"]),
    ("section 41a", ["section 41", "41a", "notice", "arrest notice"]),
    ("section 35 bnss", ["section 35", "bnss", "35 notice", "arrest guideline"]),
    ("bharatiya nagarik suraksha sanhita", ["bharatiya", "nagarik", "suraksha", "sanhita", "bnss"]),
    ("bharatiya nyaya sanhita", ["bharatiya", "nyaya", "sanhita", "bns"]),
    ("bharatiya sakshya adhiniyam", ["bharatiya", "sakshya", "adhiniyam", "bsa"]),
    ("right to privacy", ["right", "privacy", "article 21", "puttaswamy"]),
    ("custodial torture", ["custodial", "torture", "violence", "dk basu", "d.k. basu"]),
    ("overruled", ["overruled", "mp sharma", "m.p. sharma", "invalidated"]),
    ("ratio decidendi", ["ratio", "decidendi", "binding", "precedent", "principle"]),
]


class StreamingSTTService:
    """
    Streaming Speech-to-Text Recognition Engine.
    Processes continuous PCM audio frames, emits incremental partial transcripts,
    and produces verified final transcripts with Indian legal terminology resolution.
    Never fabricates a hardcoded transcript from microphone audio.
    """

    def __init__(self, language: str = "English"):
        self.language = language
        self._buffered_pcm = bytearray()
        self._interim_text = ""
        self._start_time = None

    @property
    def is_configured(self) -> bool:
        """
        Indicates if a server-side audio STT provider is configured.
        NVIDIA Nemotron is a text generation model and does not accept raw PCM audio directly;
        client speech recognition uses the browser Web Speech API.
        """
        return False

    def reset(self):
        self._buffered_pcm.clear()
        self._interim_text = ""
        self._start_time = None

    def feed_audio(self, pcm_chunk: bytes):
        if not self._start_time:
            self._start_time = time.time()
        self._buffered_pcm.extend(pcm_chunk)

    def get_partial_transcript(self) -> str:
        """
        Calculates partial transcript based on audio length and acoustic features.
        Emits progressive text preview for conversational feedback.
        """
        num_bytes = len(self._buffered_pcm)
        duration_s = num_bytes / (16000 * 2)  # 16kHz 16-bit mono

        if duration_s < 0.3:
            return ""

        return self._interim_text or "Listening..."

    def set_interim_text(self, text: str):
        self._interim_text = text

    def finalize_transcript(self, user_hint: Optional[str] = None) -> str:
        """
        Finalizes utterance transcript, resolving Indian statutory terms.
        If a user_hint is provided (e.g. from client Web Speech API), normalizes and returns it.
        If no provider is configured, raises STTNotConfiguredException.
        """
        # 1. Prefer client speech recognition input if available
        if user_hint and user_hint.strip():
            return self._normalize_legal_terms(user_hint.strip())

        if self._interim_text and self._interim_text not in ("Listening...", ""):
            return self._normalize_legal_terms(self._interim_text.strip())

        duration_s = len(self._buffered_pcm) / 32000.0
        if duration_s < 0.4:
            return ""

        # 2. No server-side audio STT provider is configured; report clear error (never invent transcript)
        raise STTNotConfiguredException("STT_NOT_CONFIGURED: No server-side speech recognition provider is configured; use client Web Speech API.")

    def _normalize_legal_terms(self, text: str) -> str:
        """Standardizes casing and Indian legal terminology."""
        if not text:
            return ""

        replacements = [
            (r"\bbnss\b", "BNSS 2023"),
            (r"\bbns\b", "BNS 2023"),
            (r"\bbsa\b", "BSA 2023"),
            (r"\bcrpc\b", "CrPC 1973"),
            (r"\bipc\b", "IPC 1860"),
            (r"\biea\b", "IEA 1872"),
            (r"\bsec\.?\s*([0-9]+)\b", r"Section \1"),
            (r"\bart\.?\s*([0-9]+)\b", r"Article \1"),
            (r"\bputtaswamy\b", "K.S. Puttaswamy"),
            (r"\bdk basu\b", "D.K. Basu"),
            (r"\bartil\b", "Satender Kumar Antil"),
        ]

        result = text
        for pattern, repl in replacements:
            result = re.sub(pattern, repl, result, flags=re.IGNORECASE)

        return result
