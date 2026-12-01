import unittest
from unittest.mock import MagicMock, patch
import os
import io

from app.services.voice.local_stt import (
    LocalSTTService,
    _normalize_legal_terms,
    MAX_AUDIO_BYTES,
)


class TestLocalSTTService(unittest.TestCase):
    """
    Unit tests for LocalSTTService (faster-whisper local STT pipeline).
    Tests Indian legal normalization, audio validation, size limits, and error handling.
    """

    def setUp(self):
        self.stt = LocalSTTService(model_name="tiny")

    def test_normalize_legal_terms_bnss(self):
        result = _normalize_legal_terms("According to bnss section 35 arrest rules apply")
        self.assertIn("BNSS 2023", result)
        self.assertIn("Section 35", result)

    def test_normalize_legal_terms_bns_and_bsa(self):
        result = _normalize_legal_terms("Compare bns provisions with bsa rules and crpc guidelines")
        self.assertIn("BNS 2023", result)
        self.assertIn("BSA 2023", result)
        self.assertIn("CrPC 1973", result)

    def test_normalize_legal_terms_puttaswamy(self):
        result = _normalize_legal_terms("The puttaswamy judgment recognized right to privacy")
        self.assertIn("K.S. Puttaswamy", result)

    def test_normalize_legal_terms_dk_basu(self):
        result = _normalize_legal_terms("Custodial violence safeguards from dk basu are mandatory")
        self.assertIn("D.K. Basu", result)

    def test_normalize_legal_terms_empty(self):
        self.assertEqual(_normalize_legal_terms(""), "")
        self.assertEqual(_normalize_legal_terms(None), "")

    def test_empty_audio_returns_empty_string(self):
        result = self.stt.transcribe(b"")
        self.assertEqual(result, "")

    def test_oversized_audio_raises_value_error(self):
        oversized = b"x" * (MAX_AUDIO_BYTES + 1024)
        with self.assertRaises(ValueError) as ctx:
            self.stt.transcribe(oversized)
        self.assertIn("Audio file too large", str(ctx.exception))

    @patch("app.services.voice.local_stt.LocalSTTService._ensure_model")
    def test_transcribe_model_unavailable_raises_runtime_error(self, mock_ensure):
        mock_ensure.return_value = False
        LocalSTTService._load_error = "Model download failed"
        with self.assertRaises(RuntimeError) as ctx:
            self.stt.transcribe(b"dummy audio content 1234567890")
        self.assertIn("Local STT model unavailable", str(ctx.exception))
        # Reset
        LocalSTTService._load_error = None

    @patch("app.services.voice.local_stt.LocalSTTService._ensure_model")
    def test_transcribe_success_mocked(self, mock_ensure):
        mock_ensure.return_value = True
        mock_model = MagicMock()
        mock_segment = MagicMock()
        mock_segment.text = "In puttaswamy under art 21 the right to privacy was upheld"
        mock_info = MagicMock()
        mock_info.duration = 4.5
        mock_model.transcribe.return_value = ([mock_segment], mock_info)

        LocalSTTService._model = mock_model
        try:
            result = self.stt.transcribe(b"fake-audio-bytes-at-least-100-long" * 5, mime_type="audio/webm")
            self.assertIn("K.S. Puttaswamy", result)
            self.assertIn("Article 21", result)
        finally:
            LocalSTTService._model = None

    @patch("app.services.voice.local_stt.LocalSTTService._ensure_model")
    def test_transcribe_silent_audio_returns_empty(self, mock_ensure):
        mock_ensure.return_value = True
        mock_model = MagicMock()
        mock_info = MagicMock()
        mock_info.duration = 2.0
        mock_model.transcribe.return_value = ([], mock_info)  # No segments

        LocalSTTService._model = mock_model
        try:
            result = self.stt.transcribe(b"silence-bytes-here" * 10, mime_type="audio/webm")
            self.assertEqual(result, "")
        finally:
            LocalSTTService._model = None
