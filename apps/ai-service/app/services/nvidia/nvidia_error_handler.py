from typing import Optional


class NvidiaProviderError(Exception):
    """Base exception for all NVIDIA NIM provider errors."""

    def __init__(
        self,
        message: str,
        status_code: Optional[int] = None,
        reason_code: str = "NVIDIA_PROVIDER_ERROR",
        retryable: bool = False,
        retry_after: Optional[float] = None,
    ):
        super().__init__(message)
        self.status_code = status_code
        self.reason_code = reason_code
        self.retryable = retryable
        self.retry_after = retry_after


class NvidiaMissingCredentialsError(NvidiaProviderError):
    def __init__(self, message: str = "NVIDIA_API_KEY is not configured."):
        super().__init__(message, status_code=None, reason_code="NVIDIA_NOT_CONFIGURED", retryable=False)


class NvidiaAuthError(NvidiaProviderError):
    def __init__(self, message: str, status_code: int = 401):
        super().__init__(message, status_code=status_code, reason_code="NVIDIA_AUTH_FAILED", retryable=False)


class NvidiaAccessError(NvidiaProviderError):
    def __init__(self, message: str, status_code: int = 403):
        super().__init__(message, status_code=status_code, reason_code="NVIDIA_ACCESS_RESTRICTED", retryable=False)


class NvidiaBadRequestError(NvidiaProviderError):
    def __init__(self, message: str, status_code: int = 400):
        super().__init__(message, status_code=status_code, reason_code="NVIDIA_BAD_REQUEST", retryable=False)


class NvidiaRateLimitError(NvidiaProviderError):
    def __init__(self, message: str, retry_after: Optional[float] = None):
        super().__init__(
            message,
            status_code=429,
            reason_code="NVIDIA_RATE_LIMITED",
            retryable=True,
            retry_after=retry_after,
        )


class NvidiaTimeoutError(NvidiaProviderError):
    def __init__(self, message: str = "NVIDIA API request timed out.", status_code: int = 408):
        super().__init__(message, status_code=status_code, reason_code="NVIDIA_TIMEOUT", retryable=True)


class NvidiaUnavailableError(NvidiaProviderError):
    def __init__(self, message: str, status_code: int = 503):
        super().__init__(message, status_code=status_code, reason_code="NVIDIA_SERVICE_UNAVAILABLE", retryable=True)


class NvidiaMalformedResponseError(NvidiaProviderError):
    def __init__(self, message: str = "Malformed or empty response from NVIDIA model."):
        super().__init__(message, status_code=None, reason_code="NVIDIA_MALFORMED_RESPONSE", retryable=False)


def parse_retry_after(header_value: Optional[str]) -> Optional[float]:
    if not header_value:
        return None
    try:
        seconds = float(header_value.strip())
        return max(0.0, min(seconds, 15.0))
    except (ValueError, TypeError):
        return None


def map_http_status_to_error(
    status_code: int,
    detail: str = "",
    retry_after_header: Optional[str] = None,
) -> NvidiaProviderError:
    """Maps HTTP 400..504 status codes to structured NvidiaProviderError subclasses."""
    msg = detail or f"NVIDIA API returned HTTP {status_code}"
    if status_code == 400 or status_code == 422:
        return NvidiaBadRequestError(msg, status_code=status_code)
    if status_code == 401:
        return NvidiaAuthError(msg, status_code=401)
    if status_code == 403:
        return NvidiaAccessError(msg, status_code=403)
    if status_code == 404:
        return NvidiaBadRequestError(f"Model or endpoint not found: {msg}", status_code=404)
    if status_code == 408:
        return NvidiaTimeoutError(msg, status_code=408)
    if status_code == 429:
        return NvidiaRateLimitError(msg, retry_after=parse_retry_after(retry_after_header))
    if status_code in (500, 502, 503, 504):
        return NvidiaUnavailableError(msg, status_code=status_code)
    return NvidiaProviderError(msg, status_code=status_code, retryable=False)


def classify_nvidia_exception(exc: Exception) -> str:
    """Returns a standardized, non-sensitive fallback reason code for any exception."""
    if isinstance(exc, NvidiaProviderError):
        return exc.reason_code
    msg = str(exc).lower()
    if "401" in msg or "unauthorized" in msg or "invalid api key" in msg:
        return "NVIDIA_AUTH_FAILED"
    if "403" in msg or "forbidden" in msg:
        return "NVIDIA_ACCESS_RESTRICTED"
    if "429" in msg or "rate limit" in msg:
        return "NVIDIA_RATE_LIMITED"
    if "timeout" in msg or "timed out" in msg or "408" in msg:
        return "NVIDIA_TIMEOUT"
    if any(code in msg for code in ("500", "502", "503", "504", "unavailable")):
        return "NVIDIA_SERVICE_UNAVAILABLE"
    if "not configured" in msg or "missing" in msg:
        return "NVIDIA_NOT_CONFIGURED"
    return "NVIDIA_EXECUTION_ERROR"
