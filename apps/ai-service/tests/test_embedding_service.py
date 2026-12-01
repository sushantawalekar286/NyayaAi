import math
import unittest
from unittest.mock import MagicMock, patch

from app.services.embedding_service import (
    EmbeddingService,
    EmbeddingServiceError,
    MissingCredentialsError,
    normalize_text_for_embedding,
    APPROVED_VECTOR_DIMENSION,
    APPROVED_EMBEDDING_MODEL,
)


def _mock_nvidia_embed_response(status_code: int, json_body=None, text_body: str = ""):
    resp = MagicMock()
    resp.status_code = status_code
    resp.headers = {}
    if json_body is not None:
        resp.json.return_value = json_body
    else:
        resp.json.side_effect = ValueError("No JSON")
    resp.text = text_body
    return resp


class TestEmbeddingService(unittest.TestCase):
    def setUp(self):
        self.service = EmbeddingService(api_key="nvapi-test-key-1234567890", mock_mode=False)

    def test_normalize_text_for_embedding(self):
        text = "  Section  103.   Punishment for   murder.\n\n(1) Whoever  commits   murder  "
        normalized = normalize_text_for_embedding(text)
        self.assertEqual(normalized, "Section 103. Punishment for murder. (1) Whoever commits murder")

        empty = normalize_text_for_embedding("   \n\t  ")
        self.assertEqual(empty, "")

    def test_missing_credentials(self):
        service = EmbeddingService(api_key="", mock_mode=False)
        with self.assertRaises(MissingCredentialsError):
            service.generate_embedding("Section 302 IPC")

    def test_empty_text_rejection(self):
        with self.assertRaises(EmbeddingServiceError) as ctx:
            self.service.generate_embedding("   ")
        self.assertIn("cannot be empty", str(ctx.exception))

    def test_successful_embedding_mock_mode(self):
        mock_service = EmbeddingService(mock_mode=True)
        res = mock_service.generate_embedding_with_metadata("Section 103 BNS Murder")
        vec = res["vector"]
        self.assertEqual(len(vec), APPROVED_VECTOR_DIMENSION)
        self.assertTrue(res["is_mock"])
        self.assertFalse(res["is_genuine"])
        self.assertIsInstance(vec[0], float)
        vec2 = mock_service.generate_embedding("Section 103 BNS Murder")
        self.assertEqual(vec, vec2)

    @patch("app.services.nvidia.nvidia_client.httpx.Client")
    def test_successful_embedding_with_mocked_nvidia(self, mock_client_cls):
        mock_http = mock_client_cls.return_value.__enter__.return_value
        unit_val = 1.0 / math.sqrt(APPROVED_VECTOR_DIMENSION)
        mock_http.post.return_value = _mock_nvidia_embed_response(
            200,
            {
                "model": APPROVED_EMBEDDING_MODEL,
                "data": [{"index": 0, "embedding": [unit_val] * APPROVED_VECTOR_DIMENSION}],
            },
        )

        service = EmbeddingService(api_key="nvapi-real-mock-key-12345")
        res = service.generate_embedding_with_metadata("Article 21 Constitution of India", task_type="RETRIEVAL_QUERY")

        self.assertEqual(len(res["vector"]), APPROVED_VECTOR_DIMENSION)
        self.assertEqual(res["provider"], "nvidia-nim")
        self.assertEqual(res["input_type"], "query")
        self.assertTrue(res["is_genuine"])
        self.assertFalse(res["is_mock"])
        mock_http.post.assert_called_once()

    @patch("app.services.nvidia.nvidia_client.httpx.Client")
    def test_dimension_mismatch_error(self, mock_client_cls):
        mock_http = mock_client_cls.return_value.__enter__.return_value
        mock_http.post.return_value = _mock_nvidia_embed_response(
            200,
            {
                "model": APPROVED_EMBEDDING_MODEL,
                "data": [{"index": 0, "embedding": [0.01] * 512}],
            },
        )

        service = EmbeddingService(api_key="nvapi-real-mock-key-12345")
        with self.assertRaises(EmbeddingServiceError) as ctx:
            service.generate_embedding("Section 420 IPC")
        self.assertIn("expected", str(ctx.exception).lower())

    @patch("app.services.nvidia.nvidia_client.httpx.Client")
    def test_api_failure_no_retry_on_429(self, mock_client_cls):
        mock_http = mock_client_cls.return_value.__enter__.return_value
        mock_http.post.side_effect = RuntimeError("API quota exhausted or network error")

        service = EmbeddingService(api_key="nvapi-real-mock-key-12345")
        with self.assertRaises(EmbeddingServiceError):
            service.generate_embedding("Section 124A IPC")
        self.assertEqual(mock_http.post.call_count, 1)


if __name__ == "__main__":
    unittest.main()
