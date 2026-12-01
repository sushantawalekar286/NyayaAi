import hashlib
import hmac
import time
import unittest
from unittest.mock import AsyncMock, patch

from fastapi.testclient import TestClient

from app.api.routes.voice import _verify_voice_session_token, default_voice_session_manager
from app.core.config import settings
from app.main import app


class TestVoiceSessionAuthorization(unittest.TestCase):
    def _token(self, session_id, user_id, case_id, expires_at):
        payload = f"{session_id}:{user_id}:{expires_at}:{case_id or '-'}"
        signature = hmac.new(
            b"voice-session-test-secret",
            payload.encode("utf-8"),
            hashlib.sha256,
        ).hexdigest()
        return f"{payload}.{signature}"

    @patch("app.api.routes.voice.settings.VOICE_SESSION_SECRET", "voice-session-test-secret")
    def test_valid_token_returns_only_signed_user_and_case_claims(self):
        session_id = "vs_test-session"
        user_id = "user-123"
        case_id = "case-456"
        token = self._token(session_id, user_id, case_id, int(time.time()) + 60)

        claims = _verify_voice_session_token(session_id, user_id, token)

        self.assertEqual(claims, {"user_id": user_id, "case_id": case_id})

    @patch("app.api.routes.voice.settings.VOICE_SESSION_SECRET", "voice-session-test-secret")
    def test_token_rejects_changed_identity_or_case_claims(self):
        session_id = "vs_test-session"
        user_id = "user-123"
        token = self._token(session_id, user_id, "case-456", int(time.time()) + 60)

        self.assertIsNone(_verify_voice_session_token(session_id, "user-other", token))
        self.assertIsNone(_verify_voice_session_token("vs_other-session", user_id, token))
        self.assertIsNone(
            _verify_voice_session_token(
                session_id,
                user_id,
                token.replace("case-456", "case-other"),
            )
        )

    @patch("app.api.routes.voice.settings.VOICE_SESSION_SECRET", "voice-session-test-secret")
    def test_expired_token_is_rejected(self):
        session_id = "vs_test-session"
        user_id = "user-123"
        token = self._token(session_id, user_id, None, int(time.time()) - 1)

        self.assertIsNone(_verify_voice_session_token(session_id, user_id, token))

    def test_internal_token_endpoint_requires_service_secret(self):
        client = TestClient(app)
        original_secret = settings.AI_SERVICE_SECRET
        settings.AI_SERVICE_SECRET = "test-internal-secret"
        try:
            response = client.post(
                "/api/v1/internal/voice/sessions/vs_test/token",
                json={"user_id": "user-123", "case_id": None},
            )
            self.assertEqual(response.status_code, 403)
        finally:
            settings.AI_SERVICE_SECRET = original_secret

    def test_internal_token_endpoint_issues_verifiable_token(self):
        client = TestClient(app)
        original_ai_secret = settings.AI_SERVICE_SECRET
        original_voice_secret = settings.VOICE_SESSION_SECRET
        settings.AI_SERVICE_SECRET = "test-internal-secret"
        settings.VOICE_SESSION_SECRET = "voice-session-test-secret"
        try:
            response = client.post(
                "/api/v1/internal/voice/sessions/vs_test/token",
                headers={"X-AI-Service-Secret": "test-internal-secret"},
                json={"user_id": "user-123", "case_id": "case-456"},
            )
            self.assertEqual(response.status_code, 200)
            token = response.json()["data"]["sessionToken"]
            claims = _verify_voice_session_token("vs_test", "user-123", token)
            self.assertEqual(claims, {"user_id": "user-123", "case_id": "case-456"})
        finally:
            settings.AI_SERVICE_SECRET = original_ai_secret
            settings.VOICE_SESSION_SECRET = original_voice_secret

    def test_internal_turn_endpoint_passes_only_authenticated_payload(self):
        client = TestClient(app)
        original_secret = settings.AI_SERVICE_SECRET
        settings.AI_SERVICE_SECRET = "test-internal-secret"
        with patch.object(
            default_voice_session_manager,
            "process_text_turn",
            new=AsyncMock(
                return_value={
                    "transcript": "What is bail?",
                    "response": "The answer is grounded in the available corpus.",
                    "sources": [],
                    "sourcePanel": {"sources": [], "citations": []},
                    "latencyMetrics": {},
                }
            ),
        ) as process_turn:
            try:
                response = client.post(
                    "/api/v1/internal/voice/sessions/vs_test/turns",
                    headers={"X-AI-Service-Secret": "test-internal-secret"},
                    json={
                        "user_id": "user-123",
                        "case_id": None,
                        "language": "English",
                        "transcript": "What is bail?",
                    },
                )
                self.assertEqual(response.status_code, 200)
                self.assertEqual(
                    response.json()["data"]["response"],
                    "The answer is grounded in the available corpus.",
                )
                process_turn.assert_awaited_once_with(
                    session_id="vs_test",
                    user_id="user-123",
                    case_id=None,
                    language="English",
                    transcript="What is bail?",
                )
            finally:
                settings.AI_SERVICE_SECRET = original_secret


if __name__ == "__main__":
    unittest.main()
