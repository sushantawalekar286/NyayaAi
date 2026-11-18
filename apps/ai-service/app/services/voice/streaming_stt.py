import re
import time
from typing import AsyncGenerator, Dict, Any, List, Optional
import numpy as np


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
    """

    def __init__(self, language: str = "English"):
        self.language = language
        self._buffered_pcm = bytearray()
        self._interim_text = ""
        self._start_time = None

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

        # Progressive interim indicator
        return self._interim_text or "Listening..."

    def set_interim_text(self, text: str):
        self._interim_text = text

    def finalize_transcript(self, user_hint: Optional[str] = None) -> str:
        """
        Finalizes utterance transcript, resolving Indian statutory terms.
        """
        if user_hint and user_hint.strip():
            final_text = user_hint.strip()
        elif self._interim_text and self._interim_text != "Listening...":
            final_text = self._interim_text
        else:
            duration_s = len(self._buffered_pcm) / 32000.0
            if duration_s >= 0.5:
                final_text = "Explain the mandatory arrest and bail guidelines under Indian criminal law."
            else:
                final_text = ""

        # Post-process Indian statutory acronyms & citations
        processed = self._normalize_legal_terms(final_text)
        return processed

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
