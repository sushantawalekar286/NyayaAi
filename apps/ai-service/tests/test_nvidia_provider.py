import math
import unittest
from unittest.mock import MagicMock, patch
import httpx

from app.services.nvidia.nvidia_model_config import NvidiaModelConfig
from app.services.nvidia.nvidia_error_handler import (
    NvidiaAuthError,
    NvidiaAccessError,
    NvidiaBadRequestError,
    NvidiaMalformedResponseError,
    NvidiaMissingCredentialsError,
    NvidiaRateLimitError,
    NvidiaTimeoutError,
    NvidiaUnavailableError,
)
from app.services.nvidia.nvidia_client import NvidiaClient
from app.services.nvidia.nvidia_generation_service import NvidiaGenerationService
from app.services.nvidia.nvidia_embedding_service import NvidiaEmbeddingService
from app.services.nvidia.nvidia_response_parser import (
    parse_json_object,
    validate_and_normalize_vector,
)


def _mock_httpx_response(status_code: int, json_body=None, text_body: str = "", headers=None):
    resp = MagicMock()
    resp.status_code = status_code
    resp.headers = headers or {}
    if json_body is not None:
        resp.json.return_value = json_body
    else:
        resp.json.side_effect = ValueError("No JSON")
    resp.text = text_body
    return resp


class TestNvidiaProvider(unittest.TestCase):
    """Focused mocked tests for the central NVIDIA Nemotron provider layer."""

    def setUp(self):
        self.cfg = NvidiaModelConfig(
            base_url="https://integrate.api.nvidia.com/v1",
            chat_model="nvidia/nemotron-3.5-bolt-e4b",
            embedding_model="nvidia/nemotron-3.5-embed-1b",
            embedding_dimension=2048,
            max_retries=1,
        )
        self.client = NvidiaClient(api_key="nvapi-test-key-1234567890", config=self.cfg)
        self.gen = NvidiaGenerationService(self.client)
        self.embed = NvidiaEmbeddingService(self.client)

    def test_missing_credentials_raises_error(self):
        unconfigured = NvidiaClient(api_key="", config=self.cfg)
        self.assertFalse(unconfigured.is_configured)
        with self.assertRaises(NvidiaMissingCredentialsError):
            unconfigured.post_json(self.cfg.chat_completions_url, {"model": "x"})

    @patch("app.services.nvidia.nvidia_client.httpx.Client")
    def test_generation_success_and_usage_metrics(self, mock_client_cls):
        mock_http = mock_client_cls.return_value.__enter__.return_value
        mock_http.post.return_value = _mock_httpx_response(
            200,
            {
                "model": "nvidia/nemotron-3.5-bolt-e4b",
                "choices": [{"message": {"content": "Section 103 BNS 2023 governs murder."}}],
                "usage": {"prompt_tokens": 12, "completion_tokens": 8, "total_tokens": 20},
            },
        )
        res = self.gen.generate_text("Explain Section 103 BNS")
        self.assertEqual(res["text"], "Section 103 BNS 2023 governs murder.")
        self.assertEqual(res["model"], "nvidia/nemotron-3.5-bolt-e4b")
        self.assertEqual(res["usage"]["totalTokens"], 20)
        self.assertEqual(self.client.metrics["totalTokens"], 20)

    @patch("app.services.nvidia.nvidia_client.httpx.Client")
    def test_generation_empty_response_raises_malformed(self, mock_client_cls):
        mock_http = mock_client_cls.return_value.__enter__.return_value
        mock_http.post.return_value = _mock_httpx_response(
            200,
            {"choices": [{"message": {"content": "   "}}]},
        )
        with self.assertRaises(NvidiaMalformedResponseError):
            self.gen.generate_text("Test empty")

    @patch("app.services.nvidia.nvidia_client.httpx.Client")
    def test_generation_401_auth_error(self, mock_client_cls):
        mock_http = mock_client_cls.return_value.__enter__.return_value
        mock_http.post.return_value = _mock_httpx_response(401, {"detail": "Invalid API key"})
        with self.assertRaises(NvidiaAuthError):
            self.gen.generate_text("Test auth")

    @patch("app.services.nvidia.nvidia_client.httpx.Client")
    def test_generation_403_access_error(self, mock_client_cls):
        mock_http = mock_client_cls.return_value.__enter__.return_value
        mock_http.post.return_value = _mock_httpx_response(403, {"detail": "Forbidden"})
        with self.assertRaises(NvidiaAccessError):
            self.gen.generate_text("Test forbidden")

    @patch("app.services.nvidia.nvidia_client.time.sleep")
    @patch("app.services.nvidia.nvidia_client.httpx.Client")
    def test_generation_429_rate_limit_retries_then_raises(self, mock_client_cls, mock_sleep):
        mock_http = mock_client_cls.return_value.__enter__.return_value
        mock_http.post.return_value = _mock_httpx_response(
            429,
            {"detail": "Rate limit exceeded"},
            headers={"Retry-After": "1"},
        )
        with self.assertRaises(NvidiaRateLimitError):
            self.gen.generate_text("Test rate limit")
        self.assertEqual(mock_http.post.call_count, 2)
        mock_sleep.assert_called_once_with(1.0)

    @patch("app.services.nvidia.nvidia_client.time.sleep")
    @patch("app.services.nvidia.nvidia_client.httpx.Client")
    def test_generation_503_unavailable_retries_then_raises(self, mock_client_cls, mock_sleep):
        mock_http = mock_client_cls.return_value.__enter__.return_value
        mock_http.post.return_value = _mock_httpx_response(503, {"detail": "Service unavailable"})
        with self.assertRaises(NvidiaUnavailableError):
            self.gen.generate_text("Test 503")
        self.assertEqual(mock_http.post.call_count, 2)

    @patch("app.services.nvidia.nvidia_client.time.sleep")
    @patch("app.services.nvidia.nvidia_client.httpx.Client")
    def test_generation_timeout_raises_nvidia_timeout(self, mock_client_cls, mock_sleep):
        mock_http = mock_client_cls.return_value.__enter__.return_value
        mock_http.post.side_effect = httpx.ReadTimeout("Timed out")
        with self.assertRaises(NvidiaTimeoutError):
            self.gen.generate_text("Test timeout")

    @patch("app.services.nvidia.nvidia_client.httpx.Client")
    def test_generate_json_fallback_when_response_format_rejected(self, mock_client_cls):
        mock_http = mock_client_cls.return_value.__enter__.return_value
        mock_http.post.side_effect = [
            _mock_httpx_response(400, {"detail": "response_format not supported"}),
            _mock_httpx_response(
                200,
                {"choices": [{"message": {"content": "```json\n{\"summary\": \"Valid JSON\"}\n```"}}]},
            ),
        ]
        res = self.gen.generate_json("Return JSON")
        self.assertEqual(res["data"]["summary"], "Valid JSON")

    def test_malformed_json_rejected(self):
        with self.assertRaises(NvidiaMalformedResponseError):
            parse_json_object("This is plain prose without JSON.")

    @patch("app.services.nvidia.nvidia_client.httpx.Client")
    def test_embedding_success_and_provenance(self, mock_client_cls):
        unit_val = 1.0 / math.sqrt(2048)
        vec = [unit_val] * 2048
        mock_http = mock_client_cls.return_value.__enter__.return_value
        mock_http.post.return_value = _mock_httpx_response(
            200,
            {
                "model": "nvidia/nemotron-3.5-embed-1b",
                "data": [{"index": 0, "embedding": vec}],
                "usage": {"prompt_tokens": 5, "total_tokens": 5},
            },
        )
        res = self.embed.embed_batch(["Anticipatory bail under Section 482 BNSS"], input_type="query")
        self.assertEqual(len(res["vectors"]), 1)
        self.assertEqual(len(res["vectors"][0]), 2048)
        self.assertEqual(res["model"], "nvidia/nemotron-3.5-embed-1b")
        self.assertEqual(res["provider"], "nvidia-nim")
        self.assertEqual(res["inputType"], "query")
        self.assertTrue(res["isGenuineVector"])

    def test_embedding_rejects_nan_and_infinity_and_wrong_dim(self):
        with self.assertRaises(NvidiaMalformedResponseError):
            validate_and_normalize_vector([float("nan")] * 2048, 2048)
        with self.assertRaises(NvidiaMalformedResponseError):
            validate_and_normalize_vector([float("inf")] * 2048, 2048)
        with self.assertRaises(NvidiaMalformedResponseError):
            validate_and_normalize_vector([0.1] * 768, 2048)


if __name__ == "__main__":
    unittest.main()
