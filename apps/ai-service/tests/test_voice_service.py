import unittest
import numpy as np

from app.services.voice.vad_service import VADService
from app.services.voice.noise_suppression import NoiseSuppressionService
from app.services.voice.interruption_manager import InterruptionManager
from app.services.voice.streaming_stt import StreamingSTTService
from app.services.voice.streaming_tts import StreamingTTSService


class TestVoiceService(unittest.TestCase):
    """
    Unit test suite for NyayaAI Real-Time Voice Intelligence.
    Tests VAD speech boundaries, noise suppression, barge-in coordinator,
    incremental TTS clause chunking, and STT Indian legal terminology resolution.
    """

    def setUp(self):
        self.sample_rate = 16000
        self.frame_duration_ms = 20
        self.frame_size = int(self.sample_rate * (self.frame_duration_ms / 1000.0))

    def _generate_pcm_frame(self, freq_hz: float = 440.0, amplitude: float = 0.5) -> bytes:
        """Helper to generate a 20ms synthetic PCM audio frame."""
        t = np.linspace(0, self.frame_duration_ms / 1000.0, self.frame_size, endpoint=False)
        wave = amplitude * np.sin(2 * np.pi * freq_hz * t)
        pcm = (wave * 32767.0).astype(np.int16).tobytes()
        return pcm

    def _generate_silence_frame(self, amplitude: float = 0.001) -> bytes:
        """Helper to generate a 20ms silent/low-noise PCM audio frame."""
        samples = np.random.normal(0, amplitude, self.frame_size)
        pcm = (samples * 32767.0).astype(np.int16).tobytes()
        return pcm

    # ==========================================
    # 1. Voice Activity Detection (VAD) Tests
    # ==========================================
    def test_vad_detects_silence(self):
        vad = VADService(sample_rate=16000, speech_duration_threshold_ms=150)
        silence_frame = self._generate_silence_frame(amplitude=0.002)

        is_speech, speech_started, pre_roll = vad.process_frame(silence_frame)
        self.assertFalse(is_speech)
        self.assertFalse(speech_started)
        self.assertIsNone(pre_roll)
        self.assertFalse(vad.is_speech_active)

    def test_vad_confirms_speech_after_150ms_threshold(self):
        # 150ms with 20ms frames = 7-8 frames
        vad = VADService(sample_rate=16000, speech_duration_threshold_ms=150)
        speech_frame = self._generate_pcm_frame(freq_hz=300.0, amplitude=0.6)

        started = False
        captured_pre_roll = None

        # Feed 10 consecutive speech frames (200ms)
        for i in range(10):
            is_speech, speech_started, pre_roll = vad.process_frame(speech_frame)
            self.assertTrue(is_speech)
            if speech_started:
                started = True
                captured_pre_roll = pre_roll

        self.assertTrue(started, "VAD should trigger speech_started once 150ms threshold is reached.")
        self.assertTrue(vad.is_speech_active)
        self.assertIsNotNone(captured_pre_roll, "VAD should provide pre-roll audio buffer.")

    def test_vad_resets_properly(self):
        vad = VADService(sample_rate=16000)
        speech_frame = self._generate_pcm_frame(freq_hz=400.0, amplitude=0.5)

        for _ in range(10):
            vad.process_frame(speech_frame)
        self.assertTrue(vad.is_speech_active)

        vad.reset()
        self.assertFalse(vad.is_speech_active)

    # ==========================================
    # 2. Noise Suppression Tests
    # ==========================================
    def test_noise_suppression_attenuates_low_frequency_rumble(self):
        ns = NoiseSuppressionService(sample_rate=16000, high_pass_cutoff_hz=80.0)

        # 40Hz sub-bass AC/fan rumble frame
        rumble_frame = self._generate_pcm_frame(freq_hz=40.0, amplitude=0.6)
        cleaned_bytes = ns.process_pcm(rumble_frame)

        orig_samples = np.frombuffer(rumble_frame, dtype=np.int16).astype(np.float32)
        clean_samples = np.frombuffer(cleaned_bytes, dtype=np.int16).astype(np.float32)

        orig_energy = np.mean(orig_samples ** 2)
        clean_energy = np.mean(clean_samples ** 2)

        # High pass should significantly reduce 40Hz energy
        self.assertLess(clean_energy, orig_energy * 0.7)

    def test_noise_suppression_preserves_speech_frequencies(self):
        ns = NoiseSuppressionService(sample_rate=16000, high_pass_cutoff_hz=80.0)

        # 500Hz human voice fundamental frame
        speech_frame = self._generate_pcm_frame(freq_hz=500.0, amplitude=0.5)
        cleaned_bytes = ns.process_pcm(speech_frame)

        orig_samples = np.frombuffer(speech_frame, dtype=np.int16).astype(np.float32)
        clean_samples = np.frombuffer(cleaned_bytes, dtype=np.int16).astype(np.float32)

        orig_rms = np.sqrt(np.mean(orig_samples ** 2))
        clean_rms = np.sqrt(np.mean(clean_samples ** 2))

        # 500Hz should pass through with minimal attenuation
        self.assertGreater(clean_rms, orig_rms * 0.75)

    # ==========================================
    # 3. Barge-In Interruption Manager Tests
    # ==========================================
    def test_interruption_state_machine_transitions(self):
        mgr = InterruptionManager(session_id="test_session")
        self.assertEqual(mgr.state, "idle")

        self.assertTrue(mgr.transition_to("listening"))
        self.assertEqual(mgr.state, "listening")

        self.assertTrue(mgr.transition_to("user_speaking"))
        self.assertEqual(mgr.state, "user_speaking")

        self.assertTrue(mgr.transition_to("ai_speaking"))
        self.assertEqual(mgr.state, "ai_speaking")

        # Invalid state
        self.assertFalse(mgr.transition_to("invalid_state_name"))
        self.assertEqual(mgr.state, "ai_speaking")

    def test_barge_in_advances_generation_id_and_rejects_stale_chunks(self):
        mgr = InterruptionManager(session_id="test_session")
        mgr.transition_to("ai_speaking")

        initial_gen_id = mgr.current_generation_id
        self.assertTrue(mgr.is_chunk_valid(initial_gen_id))

        callback_called = []
        mgr.on_interrupt(lambda new_gen_id: callback_called.append(new_gen_id))

        # Trigger barge-in
        was_interrupted = mgr.trigger_barge_in()
        self.assertTrue(was_interrupted)
        self.assertEqual(mgr.state, "user_speaking")
        self.assertGreater(mgr.current_generation_id, initial_gen_id)

        # Stale chunk with older generation ID must be rejected
        self.assertFalse(mgr.is_chunk_valid(initial_gen_id))
        # Chunk with new generation ID is valid
        self.assertTrue(mgr.is_chunk_valid(mgr.current_generation_id))
        self.assertEqual(len(callback_called), 1)

    def test_barge_in_ignored_if_ai_not_speaking(self):
        mgr = InterruptionManager(session_id="test_session")
        mgr.transition_to("listening")

        was_interrupted = mgr.trigger_barge_in()
        self.assertFalse(was_interrupted)
        self.assertEqual(mgr.state, "listening")

    # ==========================================
    # 4. Streaming TTS & Clause Chunking Tests
    # ==========================================
    def test_tts_clause_splitting(self):
        tts = StreamingTTSService(sample_rate=16000)
        text = "Under Section 35 of the BNSS 2023, arrest requires mandatory notice. The police officer must record reasons in writing."

        clauses = tts.split_into_speech_chunks(text)
        self.assertGreaterEqual(len(clauses), 2)
        self.assertIn("Under Section 35 of the BNSS 2023", clauses[0])

    def test_tts_synthesizes_valid_pcm(self):
        tts = StreamingTTSService(sample_rate=16000)
        clause = "Anticipatory bail is governed by Section 482 of BNSS."

        pcm_bytes = tts.synthesize_pcm_chunk(clause)
        self.assertGreater(len(pcm_bytes), 0)
        # Verify 16-bit mono format (length must be even)
        self.assertEqual(len(pcm_bytes) % 2, 0)

    # ==========================================
    # 5. Streaming STT & Indian Legal Lexicon Tests
    # ==========================================
    def test_stt_normalizes_indian_legal_terms(self):
        stt = StreamingSTTService(language="English")
        raw_speech = "can police arrest without warrant under bnss or bns and what about sec 41?"

        normalized = stt._normalize_legal_terms(raw_speech)
        self.assertIn("BNSS 2023", normalized)
        self.assertIn("BNS 2023", normalized)
        self.assertIn("Section 41", normalized)


if __name__ == "__main__":
    unittest.main()
