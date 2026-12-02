import json
import math
import re
from typing import Any, Dict, List, Optional, Tuple
from app.services.nvidia.nvidia_error_handler import NvidiaMalformedResponseError


def extract_chat_text_and_usage(payload: Dict[str, Any]) -> Tuple[str, Dict[str, int]]:
    """Extracts assistant text and token usage from OpenAI-compatible NVIDIA chat response."""
    if not isinstance(payload, dict):
        raise NvidiaMalformedResponseError("NVIDIA chat response payload is not a JSON object.")

    choices = payload.get("choices")
    if not isinstance(choices, list) or len(choices) == 0:
        raise NvidiaMalformedResponseError("NVIDIA chat response contains no choices.")

    first = choices[0] or {}
    message = first.get("message") or {}
    content = message.get("content")
    if content is None:
        content = first.get("text")

    if not isinstance(content, str) or not content.strip():
        raise NvidiaMalformedResponseError("NVIDIA chat response returned empty content.")

    usage_raw = payload.get("usage") or {}
    usage = {
        "promptTokens": int(usage_raw.get("prompt_tokens") or 0),
        "completionTokens": int(usage_raw.get("completion_tokens") or 0),
        "totalTokens": int(usage_raw.get("total_tokens") or 0),
    }
    return content.strip(), usage


def extract_stream_delta(line: str) -> Optional[str]:
    """Parses a single SSE line from NVIDIA /chat/completions stream."""
    if not line:
        return None
    stripped = line.strip()
    if not stripped.startswith("data:"):
        return None
    data_str = stripped[5:].strip()
    if not data_str or data_str == "[DONE]":
        return None
    try:
        parsed = json.loads(data_str)
    except json.JSONDecodeError:
        return None
    choices = parsed.get("choices")
    if not isinstance(choices, list) or not choices:
        return None
    delta = choices[0].get("delta") or {}
    content = delta.get("content")
    return content if isinstance(content, str) and content else None


def parse_json_object(raw_text: str) -> Dict[str, Any]:
    """
    Strictly parses a JSON object from model output.
    Strips optional reasoning tags or markdown code fences and extracts a valid JSON object.
    Raises NvidiaMalformedResponseError if no valid JSON object is found.
    """
    if not isinstance(raw_text, str) or not raw_text.strip():
        raise NvidiaMalformedResponseError("Empty response cannot be parsed as JSON.")

    cleaned = raw_text.strip()
    without_think = re.sub(r"<think>[\s\S]*?</think>", "", cleaned, flags=re.IGNORECASE).strip()
    candidates: List[str] = []
    if without_think:
        candidates.append(without_think)
    if cleaned != without_think:
        candidates.append(cleaned)

    for text in candidates:
        if text.startswith("```"):
            stripped_fence = re.sub(r"^```(?:json)?\s*", "", text, flags=re.IGNORECASE)
            stripped_fence = re.sub(r"\s*```$", "", stripped_fence).strip()
            try:
                parsed = json.loads(stripped_fence)
                if isinstance(parsed, dict):
                    return parsed
            except json.JSONDecodeError:
                pass

        for match in re.finditer(r"```(?:json)?\s*([\s\S]*?)\s*```", text, flags=re.IGNORECASE):
            fenced_body = match.group(1).strip()
            if not fenced_body:
                continue
            try:
                parsed = json.loads(fenced_body)
                if isinstance(parsed, dict):
                    return parsed
            except json.JSONDecodeError:
                pass

        try:
            parsed = json.loads(text)
            if isinstance(parsed, dict):
                return parsed
        except json.JSONDecodeError:
            pass

        decoder = json.JSONDecoder()
        for idx, ch in enumerate(text):
            if ch != "{":
                continue
            try:
                parsed, _ = decoder.raw_decode(text[idx:])
                if isinstance(parsed, dict):
                    return parsed
            except json.JSONDecodeError:
                continue

        start = text.find("{")
        end = text.rfind("}")
        if start != -1 and end > start:
            candidate = text[start : end + 1]
            try:
                parsed = json.loads(candidate)
                if isinstance(parsed, dict):
                    return parsed
            except json.JSONDecodeError:
                pass

    raise NvidiaMalformedResponseError("Model response did not contain a valid JSON object.")


def validate_and_normalize_vector(
    vector: Any,
    expected_dimension: int,
    normalize_if_needed: bool = True,
) -> List[float]:
    """
    Validates that an embedding vector has finite numeric elements and matches expected_dimension.
    Supports Matryoshka truncation from larger native dimensions (e.g. 2048 -> 1024/512) with L2 renormalization.
    """
    if not isinstance(vector, list) or len(vector) == 0:
        raise NvidiaMalformedResponseError("Embedding vector is empty or not a list.")

    if len(vector) < expected_dimension:
        raise NvidiaMalformedResponseError(
            f"Embedding dimension mismatch: expected {expected_dimension}, got {len(vector)}."
        )

    truncated = False
    if len(vector) > expected_dimension:
        vector = vector[:expected_dimension]
        truncated = True

    cleaned: List[float] = []
    for val in vector:
        if isinstance(val, bool) or not isinstance(val, (int, float)):
            raise NvidiaMalformedResponseError("Embedding vector contains non-numeric element.")
        fval = float(val)
        if not math.isfinite(fval):
            raise NvidiaMalformedResponseError("Embedding vector contains NaN or infinite value.")
        cleaned.append(fval)

    norm = math.sqrt(sum(x * x for x in cleaned))
    if norm == 0.0 or not math.isfinite(norm):
        raise NvidiaMalformedResponseError("Embedding vector has zero or non-finite L2 norm.")

    if truncated or (normalize_if_needed and abs(norm - 1.0) > 1e-3):
        cleaned = [x / norm for x in cleaned]

    return cleaned


def extract_embeddings_from_response(
    payload: Dict[str, Any],
    expected_count: int,
    expected_dimension: int,
) -> List[List[float]]:
    """Parses OpenAI-compatible NVIDIA /embeddings response sorted by index."""
    if not isinstance(payload, dict):
        raise NvidiaMalformedResponseError("NVIDIA embeddings response is not a JSON object.")

    data = payload.get("data")
    if not isinstance(data, list) or len(data) != expected_count:
        raise NvidiaMalformedResponseError(
            f"Expected {expected_count} embedding(s), got {len(data) if isinstance(data, list) else type(data)}."
        )

    sorted_items = sorted(data, key=lambda item: item.get("index", 0))
    vectors: List[List[float]] = []
    for item in sorted_items:
        raw_vec = item.get("embedding") if isinstance(item, dict) else None
        vectors.append(validate_and_normalize_vector(raw_vec, expected_dimension))
    return vectors
