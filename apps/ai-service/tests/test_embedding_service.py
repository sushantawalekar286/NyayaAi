import os
import unittest
from unittest.mock import MagicMock, patch

from app.services.embedding_service import (
    EmbeddingService,
    EmbeddingServiceError,
    MissingCredentialsError,
    DimensionMismatchError,
    normalize_text_for_embedding,
    APPROVED_VECTOR_DIMENSION,
    APPROVED_EMBEDDING_MODEL,
)


class TestEmbeddingService(unittest.TestCase):
    def setUp(self):
        # Set dummy key for tests that don't test missing credentials
        self.service = EmbeddingService(api_key="test-api-key-123", mock_mode=False)

    def test_normalize_text_for_embedding(self):
        text = "  Section  103.   Punishment for   murder.\n\n(1) Whoever  commits   murder  "
        normalized = normalize_text_for_embedding(text)
        self.assertEqual(normalized, "Section 103. Punishment for murder. (1) Whoever commits murder")

        empty = normalize_text_for_embedding("   \n\t  ")
        self.assertEqual(empty, "")

    def test_missing_credentials(self):
        service = EmbeddingService(api_key=None, mock_mode=False)
        with self.assertRaises(MissingCredentialsError):
            service.generate_embedding("Section 302 IPC")

    def test_empty_text_rejection(self):
        with self.assertRaises(EmbeddingServiceError) as ctx:
            self.service.generate_embedding("   ")
        self.assertIn("cannot be empty", str(ctx.exception))

    def test_successful_embedding_mock_mode(self):
        mock_service = EmbeddingService(mock_mode=True)
        vec = mock_service.generate_embedding("Section 103 BNS Murder")
        self.assertEqual(len(vec), APPROVED_VECTOR_DIMENSION)
        self.assertIsInstance(vec[0], float)
        # Verify deterministic output
        vec2 = mock_service.generate_embedding("Section 103 BNS Murder")
        self.assertEqual(vec, vec2)

    @patch("google.genai.Client")
    def test_successful_embedding_with_mocked_gemini(self, mock_client_cls):
        mock_client = MagicMock()
        mock_client_cls.return_value = mock_client
        mock_response = MagicMock()
        mock_embedding = MagicMock()
        mock_embedding.values = [0.01] * 768
        mock_response.embeddings = [mock_embedding]
        mock_client.models.embed_content.return_value = mock_response

        service = EmbeddingService(api_key="real-mock-key")
        vec = service.generate_embedding("Article 21 Constitution of India")

        self.assertEqual(len(vec), 768)
        mock_client.models.embed_content.assert_called_once()

    @patch("google.genai.Client")
    def test_dimension_mismatch_error(self, mock_client_cls):
        mock_client = MagicMock()
        mock_client_cls.return_value = mock_client
        mock_response = MagicMock()
        mock_embedding = MagicMock()
        mock_embedding.values = [0.01] * 512  # Wrong dimension (512 instead of 768)
        mock_response.embeddings = [mock_embedding]
        mock_client.models.embed_content.return_value = mock_response

        service = EmbeddingService(api_key="real-mock-key")
        with self.assertRaises(DimensionMismatchError) as ctx:
            service.generate_embedding("Section 420 IPC")
        self.assertIn("Expected 768 dimensions", str(ctx.exception))

    @patch("google.genai.Client")
    def test_api_failure_retry_and_exception(self, mock_client_cls):
        mock_client = MagicMock()
        mock_client_cls.return_value = mock_client
        mock_client.models.embed_content.side_effect = RuntimeError("API quota exhausted or network error")

        service = EmbeddingService(api_key="real-mock-key")
        with self.assertRaises(EmbeddingServiceError) as ctx:
            service.generate_embedding("Section 124A IPC")
        self.assertIn("failed after 3 attempts", str(ctx.exception))

    def test_batch_processing_mock_mode(self):
        mock_service = EmbeddingService(mock_mode=True)
        texts = [
            "Section 103 BNS",
            "Section 35 BNSS",
            "Section 63 BSA",
            "Article 21 COI",
        ]
        vectors = mock_service.generate_batch_embeddings(texts, batch_size=2)
        self.assertEqual(len(vectors), 4)
        for v in vectors:
            self.assertEqual(len(v), 768)


if __name__ == "__main__":
    unittest.main()
