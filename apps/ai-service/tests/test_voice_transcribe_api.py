import pytest
from httpx import AsyncClient, ASGITransport
from app.main import app
from app.core.config import settings
from unittest.mock import patch, MagicMock


@pytest.mark.anyio
async def test_transcribe_unauthenticated_fails():
    async with AsyncClient(transport=ASGITransport(app=app), base_url="http://test") as client:
        response = await client.post("/api/v1/internal/voice/transcribe")
        # Should be 403 or 401 without secret
        assert response.status_code in (401, 403)


@pytest.mark.anyio
async def test_transcribe_authenticated_empty_audio():
    headers = {"X-AI-Service-Secret": settings.AI_SERVICE_SECRET}
    files = {"audio": ("test.webm", b"", "audio/webm")}
    data = {"language": "English"}

    async with AsyncClient(transport=ASGITransport(app=app), base_url="http://test") as client:
        response = await client.post(
            "/api/v1/internal/voice/transcribe",
            headers=headers,
            files=files,
            data=data,
        )
        assert response.status_code == 200
        json_data = response.json()
        assert json_data["success"] is True
        assert json_data["data"]["empty"] is True
        assert json_data["data"]["transcript"] == ""


@pytest.mark.anyio
async def test_transcribe_unsupported_mime():
    headers = {"X-AI-Service-Secret": settings.AI_SERVICE_SECRET}
    files = {"audio": ("test.txt", b"plain text is not audio", "text/plain")}
    data = {"language": "English"}

    async with AsyncClient(transport=ASGITransport(app=app), base_url="http://test") as client:
        response = await client.post(
            "/api/v1/internal/voice/transcribe",
            headers=headers,
            files=files,
            data=data,
        )
        assert response.status_code == 415


@pytest.mark.anyio
async def test_transcribe_success_mocked():
    headers = {"X-AI-Service-Secret": settings.AI_SERVICE_SECRET}
    dummy_wav = b"RIFF" + b"\x00" * 200  # Fake wav header + data
    files = {"audio": ("recording.wav", dummy_wav, "audio/wav")}
    data = {"language": "English"}

    with patch("app.api.routes.voice.default_local_stt.transcribe") as mock_stt:
        mock_stt.return_value = "What is the bail provision under Section 437 CrPC?"
        async with AsyncClient(transport=ASGITransport(app=app), base_url="http://test") as client:
            response = await client.post(
                "/api/v1/internal/voice/transcribe",
                headers=headers,
                files=files,
                data=data,
            )
            assert response.status_code == 200
            json_data = response.json()
            assert json_data["success"] is True
            assert json_data["data"]["empty"] is False
            assert "Section 437" in json_data["data"]["transcript"]
