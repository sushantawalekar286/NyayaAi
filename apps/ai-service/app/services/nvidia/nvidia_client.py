import time
import logging
from typing import Any, AsyncGenerator, Dict, Optional
import httpx

from app.core.config import settings
from app.services.nvidia.nvidia_model_config import NvidiaModelConfig, default_model_config
from app.services.nvidia.nvidia_error_handler import (
    NvidiaMissingCredentialsError,
    NvidiaProviderError,
    NvidiaTimeoutError,
    NvidiaUnavailableError,
    map_http_status_to_error,
)

logger = logging.getLogger("nyaya.nvidia.client")


class NvidiaClient:
    """
    Low-level HTTP client for NVIDIA NIM API (https://integrate.api.nvidia.com/v1).
    Enforces timeouts, bounded retries, rate-limit backoff, non-sensitive metrics, and secret protection.
    """

    def __init__(
        self,
        api_key: Optional[str] = None,
        config: Optional[NvidiaModelConfig] = None,
    ):
        self._explicit_api_key = api_key
        self.config = config or default_model_config
        self.metrics: Dict[str, int] = {
            "totalRequests": 0,
            "successfulRequests": 0,
            "failedRequests": 0,
            "retriedRequests": 0,
            "promptTokens": 0,
            "completionTokens": 0,
            "totalTokens": 0,
        }

    @property
    def api_key(self) -> Optional[str]:
        if self._explicit_api_key is not None:
            return self._explicit_api_key
        return settings.NVIDIA_API_KEY

    @property
    def is_configured(self) -> bool:
        key = self.api_key
        return bool(key and isinstance(key, str) and len(key.strip()) > 10 and not key.strip().startswith("your-"))

    def _build_headers(self) -> Dict[str, str]:
        if not self.is_configured:
            raise NvidiaMissingCredentialsError(
                "NVIDIA_API_KEY is not configured. Live NVIDIA Nemotron inference is unavailable."
            )
        return {
            "Authorization": f"Bearer {self.api_key.strip()}",
            "Content-Type": "application/json",
            "Accept": "application/json",
        }

    def _timeout(self) -> httpx.Timeout:
        return httpx.Timeout(
            connect=self.config.connect_timeout,
            read=self.config.read_timeout,
            write=self.config.connect_timeout,
            pool=self.config.connect_timeout,
        )

    def _record_usage(self, payload: Dict[str, Any]) -> None:
        usage = payload.get("usage") if isinstance(payload, dict) else None
        if isinstance(usage, dict):
            self.metrics["promptTokens"] += int(usage.get("prompt_tokens") or 0)
            self.metrics["completionTokens"] += int(usage.get("completion_tokens") or 0)
            self.metrics["totalTokens"] += int(usage.get("total_tokens") or 0)

    def post_json(self, url: str, payload: Dict[str, Any]) -> Dict[str, Any]:
        """Executes a synchronous POST JSON request with bounded retry and timeout handling."""
        headers = self._build_headers()
        max_attempts = max(1, self.config.max_retries + 1)
        last_error: Optional[NvidiaProviderError] = None

        for attempt in range(max_attempts):
            self.metrics["totalRequests"] += 1
            try:
                with httpx.Client(timeout=self._timeout()) as client:
                    response = client.post(url, headers=headers, json=payload)

                if response.status_code == 200:
                    data = response.json()
                    self.metrics["successfulRequests"] += 1
                    self._record_usage(data)
                    return data

                detail = ""
                try:
                    err_json = response.json()
                    detail = (
                        err_json.get("detail")
                        or (err_json.get("error") or {}).get("message")
                        or err_json.get("message")
                        or response.text[:300]
                    )
                except Exception:
                    detail = response.text[:300]

                err = map_http_status_to_error(
                    response.status_code,
                    detail=detail,
                    retry_after_header=response.headers.get("Retry-After"),
                )
                last_error = err

                if not err.retryable or attempt >= max_attempts - 1:
                    self.metrics["failedRequests"] += 1
                    raise err

                wait_s = err.retry_after if err.retry_after is not None else min(4.0, 0.8 * (2 ** attempt))
                self.metrics["retriedRequests"] += 1
                logger.warning(f"NVIDIA API HTTP {response.status_code} on attempt {attempt + 1}/{max_attempts}; retrying in {wait_s:.1f}s.")
                time.sleep(wait_s)

            except NvidiaProviderError:
                raise
            except httpx.TimeoutException as e:
                last_error = NvidiaTimeoutError(f"NVIDIA API request timed out: {type(e).__name__}")
                if attempt >= max_attempts - 1:
                    self.metrics["failedRequests"] += 1
                    raise last_error from e
                self.metrics["retriedRequests"] += 1
                time.sleep(min(3.0, 0.8 * (2 ** attempt)))
            except httpx.RequestError as e:
                last_error = NvidiaUnavailableError(f"NVIDIA API network error: {type(e).__name__}")
                if attempt >= max_attempts - 1:
                    self.metrics["failedRequests"] += 1
                    raise last_error from e
                self.metrics["retriedRequests"] += 1
                time.sleep(min(3.0, 0.8 * (2 ** attempt)))

        self.metrics["failedRequests"] += 1
        raise last_error or NvidiaUnavailableError("NVIDIA API request failed after retries.")

    async def stream_post_sse(self, url: str, payload: Dict[str, Any]) -> AsyncGenerator[str, None]:
        """Executes an asynchronous streaming POST request yielding raw SSE lines."""
        headers = self._build_headers()
        headers["Accept"] = "text/event-stream"
        self.metrics["totalRequests"] += 1

        try:
            async with httpx.AsyncClient(timeout=self._timeout()) as client:
                async with client.stream("POST", url, headers=headers, json=payload) as response:
                    if response.status_code != 200:
                        raw_body = await response.aread()
                        detail = raw_body.decode("utf-8", errors="ignore")[:300]
                        self.metrics["failedRequests"] += 1
                        raise map_http_status_to_error(
                            response.status_code,
                            detail=detail,
                            retry_after_header=response.headers.get("Retry-After"),
                        )

                    self.metrics["successfulRequests"] += 1
                    async for line in response.aiter_lines():
                        if line:
                            yield line
        except NvidiaProviderError:
            raise
        except httpx.TimeoutException as e:
            self.metrics["failedRequests"] += 1
            raise NvidiaTimeoutError(f"NVIDIA SSE stream timed out: {type(e).__name__}") from e
        except httpx.RequestError as e:
            self.metrics["failedRequests"] += 1
            raise NvidiaUnavailableError(f"NVIDIA SSE stream network error: {type(e).__name__}") from e


default_nvidia_client = NvidiaClient()
