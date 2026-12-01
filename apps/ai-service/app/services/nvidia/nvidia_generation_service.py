import logging
from typing import Any, AsyncGenerator, Dict, List, Optional

from app.services.nvidia.nvidia_client import NvidiaClient, default_nvidia_client
from app.services.nvidia.nvidia_error_handler import NvidiaBadRequestError
from app.services.nvidia.nvidia_response_parser import (
    extract_chat_text_and_usage,
    extract_stream_delta,
    parse_json_object,
)

logger = logging.getLogger("nyaya.nvidia.generation")


class NvidiaGenerationService:
    """
    Centralized text and structured JSON generation service powered by NVIDIA Nemotron.
    """

    def __init__(self, client: Optional[NvidiaClient] = None):
        self.client = client or default_nvidia_client

    @property
    def is_live_ready(self) -> bool:
        return self.client.is_configured

    @property
    def model_name(self) -> str:
        return self.client.config.chat_model

    def generate_text(
        self,
        prompt: str,
        system_prompt: Optional[str] = None,
        model: Optional[str] = None,
        temperature: float = 0.15,
        max_tokens: Optional[int] = None,
        messages: Optional[List[Dict[str, str]]] = None,
    ) -> Dict[str, Any]:
        """Generates a non-streaming completion from NVIDIA Nemotron."""
        target_model = model or self.client.config.chat_model
        effective_max_tokens = min(
            max_tokens or self.client.config.max_output_tokens,
            self.client.config.max_output_tokens * 2,
        )

        chat_messages = list(messages) if messages else []
        if not chat_messages:
            if system_prompt:
                chat_messages.append({"role": "system", "content": system_prompt})
            chat_messages.append({"role": "user", "content": prompt})

        payload = {
            "model": target_model,
            "messages": chat_messages,
            "temperature": temperature,
            "max_tokens": effective_max_tokens,
            "stream": False,
        }

        raw_response = self.client.post_json(self.client.config.chat_completions_url, payload)
        text, usage = extract_chat_text_and_usage(raw_response)
        return {
            "text": text,
            "model": raw_response.get("model") or target_model,
            "usage": usage,
        }

    def generate_json(
        self,
        prompt: str,
        system_prompt: Optional[str] = None,
        model: Optional[str] = None,
        temperature: float = 0.1,
        max_tokens: Optional[int] = None,
    ) -> Dict[str, Any]:
        """
        Generates and strictly parses a JSON object from NVIDIA Nemotron.
        Attempts JSON response_format first, falling back to plain text + strict JSON extraction
        if the endpoint rejects response_format with HTTP 400.
        """
        target_model = model or self.client.config.chat_model
        effective_max_tokens = min(
            max_tokens or self.client.config.max_output_tokens,
            self.client.config.max_output_tokens * 2,
        )

        chat_messages = []
        if system_prompt:
            chat_messages.append({"role": "system", "content": system_prompt})
        chat_messages.append({"role": "user", "content": prompt})

        payload = {
            "model": target_model,
            "messages": chat_messages,
            "temperature": temperature,
            "max_tokens": effective_max_tokens,
            "stream": False,
            "response_format": {"type": "json_object"},
        }

        try:
            raw_response = self.client.post_json(self.client.config.chat_completions_url, payload)
        except NvidiaBadRequestError:
            payload.pop("response_format", None)
            raw_response = self.client.post_json(self.client.config.chat_completions_url, payload)

        text, usage = extract_chat_text_and_usage(raw_response)
        parsed = parse_json_object(text)
        return {
            "data": parsed,
            "rawText": text,
            "model": raw_response.get("model") or target_model,
            "usage": usage,
        }

    async def stream_text(
        self,
        prompt: str,
        system_prompt: Optional[str] = None,
        model: Optional[str] = None,
        temperature: float = 0.15,
        max_tokens: Optional[int] = None,
        messages: Optional[List[Dict[str, str]]] = None,
    ) -> AsyncGenerator[str, None]:
        """Streams incremental text tokens from NVIDIA /chat/completions SSE."""
        target_model = model or self.client.config.chat_model
        effective_max_tokens = min(
            max_tokens or self.client.config.max_output_tokens,
            self.client.config.max_output_tokens * 2,
        )

        chat_messages = list(messages) if messages else []
        if not chat_messages:
            if system_prompt:
                chat_messages.append({"role": "system", "content": system_prompt})
            chat_messages.append({"role": "user", "content": prompt})

        payload = {
            "model": target_model,
            "messages": chat_messages,
            "temperature": temperature,
            "max_tokens": effective_max_tokens,
            "stream": True,
        }

        async for line in self.client.stream_post_sse(self.client.config.chat_completions_url, payload):
            delta = extract_stream_delta(line)
            if delta:
                yield delta


default_nvidia_generation_service = NvidiaGenerationService()
