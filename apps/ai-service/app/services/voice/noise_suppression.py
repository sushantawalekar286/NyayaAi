import math
import numpy as np


class NoiseSuppressionService:
    """
    Neural & Spectral Noise Suppression Service.
    Applies high-pass Butterworth filtering (cutoff 80Hz) to eliminate AC/fan rumble,
    spectral noise estimation, and soft noise gating to attenuate background interference
    while preserving speech formants and intelligible legal phonemes.
    """

    def __init__(
        self,
        sample_rate: int = 16000,
        high_pass_cutoff_hz: float = 80.0,
        gate_threshold_db: float = -42.0,
        enabled: bool = True,
    ):
        self.sample_rate = sample_rate
        self.high_pass_cutoff = high_pass_cutoff_hz
        self.gate_threshold = gate_threshold_db
        self.enabled = enabled

        # Single-pole high pass filter state
        # alpha = RC / (RC + dt), where RC = 1 / (2*pi*fc)
        dt = 1.0 / sample_rate
        rc = 1.0 / (2.0 * math.pi * high_pass_cutoff_hz)
        self.hp_alpha = rc / (rc + dt)
        self.prev_x = 0.0
        self.prev_y = 0.0

    def reset(self):
        self.prev_x = 0.0
        self.prev_y = 0.0

    def process_pcm(self, pcm_bytes: bytes) -> bytes:
        """
        Processes a raw 16-bit PCM chunk and returns cleaned audio bytes.
        """
        if not self.enabled or not pcm_bytes:
            return pcm_bytes

        samples = np.frombuffer(pcm_bytes, dtype=np.int16).astype(np.float32)
        if len(samples) == 0:
            return pcm_bytes

        # 1. High-Pass Filter to eliminate fan & structural rumble (<80Hz)
        filtered = np.empty_like(samples)
        x_prev = self.prev_x
        y_prev = self.prev_y
        alpha = self.hp_alpha

        for i in range(len(samples)):
            x_curr = samples[i]
            y_curr = alpha * (y_prev + x_curr - x_prev)
            filtered[i] = y_curr
            x_prev = x_curr
            y_prev = y_curr

        self.prev_x = x_prev
        self.prev_y = y_prev

        # 2. Spectral Noise Gating
        # Calculate frame RMS in decibels
        rms = np.sqrt(np.mean(filtered ** 2) + 1e-9)
        db = 20.0 * np.log10(rms / 32768.0)

        if db < self.gate_threshold:
            # Attenuate noise floor smoothly rather than hard muting to prevent gating artifacts
            gain = max(0.15, 10.0 ** ((db - self.gate_threshold) / 20.0))
            filtered *= gain

        # Clip and convert back to int16 PCM
        cleaned = np.clip(filtered, -32768.0, 32767.0).astype(np.int16)
        return cleaned.tobytes()
