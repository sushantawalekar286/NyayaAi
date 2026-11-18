import math
import time
from collections import deque
from typing import List, Tuple, Optional
import numpy as np


class VADService:
    """
    Voice Activity Detection Service.
    Implements multi-feature speech detection with configurable speech duration threshold
    (targeting ~150ms), pre-roll circular buffer to preserve initial phonemes,
    and hangover timing to avoid clipping natural conversational pauses.
    """

    def __init__(
        self,
        sample_rate: int = 16000,
        frame_duration_ms: int = 20,
        speech_duration_threshold_ms: int = 150,
        hangover_duration_ms: int = 500,
        pre_roll_duration_ms: int = 200,
        energy_threshold_multiplier: float = 2.5,
        min_energy_threshold: float = 0.015,
    ):
        self.sample_rate = sample_rate
        self.frame_duration_ms = frame_duration_ms
        self.frame_size = int(sample_rate * (frame_duration_ms / 1000.0))
        self.speech_threshold_frames = max(1, speech_duration_threshold_ms // frame_duration_ms)
        self.hangover_frames = max(1, hangover_duration_ms // frame_duration_ms)
        self.pre_roll_frames = max(1, pre_roll_duration_ms // frame_duration_ms)
        self.energy_multiplier = energy_threshold_multiplier
        self.min_energy_threshold = min_energy_threshold

        # Adaptive background noise tracking
        self.noise_floor = min_energy_threshold
        self.alpha_noise = 0.95

        # State tracking per session
        self._consecutive_speech_frames = 0
        self._consecutive_silence_frames = 0
        self._is_speech_active = False
        self._speech_start_time = None
        self._pre_roll_buffer = deque(maxlen=self.pre_roll_frames)

    def reset(self):
        """Reset state tracking for a new utterance or after interruption."""
        self._consecutive_speech_frames = 0
        self._consecutive_silence_frames = 0
        self._is_speech_active = False
        self._speech_start_time = None
        self._pre_roll_buffer.clear()

    def process_frame(self, pcm_bytes: bytes) -> Tuple[bool, bool, Optional[bytes]]:
        """
        Processes a raw 16-bit PCM mono audio frame.
        Returns:
            (is_frame_speech, is_speech_started, pre_roll_audio)
            - is_frame_speech: Whether current frame exceeds speech threshold.
            - is_speech_started: True on the exact frame speech is confirmed (>= 150ms).
            - pre_roll_audio: Buffered PCM audio prior to trigger (if speech started).
        """
        if not pcm_bytes:
            return False, False, None

        # Convert 16-bit signed PCM to float32 normalized [-1.0, 1.0]
        samples = np.frombuffer(pcm_bytes, dtype=np.int16).astype(np.float32) / 32768.0
        if len(samples) == 0:
            return False, False, None

        # Feature 1: Root-Mean-Square (RMS) Energy
        rms = float(np.sqrt(np.mean(samples ** 2)))

        # Feature 2: Zero-Crossing Rate (ZCR)
        zcr = float(np.mean(np.abs(np.diff(np.signbit(samples)))))

        # Dynamic noise floor adaptation during silence
        effective_threshold = max(self.min_energy_threshold, self.noise_floor * self.energy_multiplier)

        # Classification heuristics: speech typically has higher energy than noise floor
        # and moderate ZCR (consonants/vowels: 0.05 to 0.45)
        is_speech_frame = (rms > effective_threshold) and (0.02 <= zcr <= 0.65)

        if not is_speech_frame and not self._is_speech_active:
            # Update background noise floor during quiet periods
            self.noise_floor = self.alpha_noise * self.noise_floor + (1.0 - self.alpha_noise) * max(0.002, rms)

        self._pre_roll_buffer.append(pcm_bytes)
        speech_started_event = False
        pre_roll_audio = None

        if is_speech_frame:
            self._consecutive_speech_frames += 1
            self._consecutive_silence_frames = 0

            # Confirm speech once threshold frames reached (e.g. ~150ms)
            if self._consecutive_speech_frames >= self.speech_threshold_frames and not self._is_speech_active:
                self._is_speech_active = True
                self._speech_start_time = time.time()
                speech_started_event = True
                # Combine pre-roll buffer to deliver full initial phonemes
                pre_roll_audio = b"".join(list(self._pre_roll_buffer))
        else:
            self._consecutive_silence_frames += 1
            if self._consecutive_silence_frames >= self.hangover_frames and self._is_speech_active:
                self._is_speech_active = False
                self._consecutive_speech_frames = 0

        return is_speech_frame, speech_started_event, pre_roll_audio

    @property
    def is_speech_active(self) -> bool:
        return self._is_speech_active
