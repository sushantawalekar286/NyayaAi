import asyncio
import json
import unittest
from unittest.mock import patch

from app.services.voice.session_manager import VoiceSessionManager


class TestVoiceTextTurns(unittest.TestCase):
    def test_turns_stream_grounded_answer_and_preserve_conversation_history(self):
        requests = []

        async def fake_rag_stream(**kwargs):
            requests.append({**kwargs, "history": list(kwargs["history"])})
            answer = (
                "Grounded response."
                if len(requests) == 1
                else "This follows from the prior question."
            )
            yield f"event: token\ndata: {json.dumps({'token': answer.split()[0]})}\n\n"
            remainder = " ".join(answer.split()[1:])
            if remainder:
                yield f"event: token\ndata: {json.dumps({'token': ' ' + remainder})}\n\n"
            source_data = {
                "sourcesUsed": [],
                "relevantSections": [],
                "citations": [{"title": "Verified source"}],
                "disclaimer": "Notice",
            }
            yield f"event: source\ndata: {json.dumps(source_data)}\n\n"
            yield (
                "event: message_complete\n"
                f"data: {json.dumps({'content': answer, **source_data})}\n\n"
            )

        manager = VoiceSessionManager()
        with patch(
            "app.services.voice.session_manager.default_rag_service.stream_legal_answer",
            side_effect=fake_rag_stream,
        ):
            first = asyncio.run(
                manager.process_text_turn(
                    session_id="vs_test",
                    user_id="user-1",
                    case_id=None,
                    language="English",
                    transcript="What is the first question?",
                )
            )
            second = asyncio.run(
                manager.process_text_turn(
                    session_id="vs_test",
                    user_id="user-1",
                    case_id=None,
                    language="English",
                    transcript="What follows?",
                )
            )

        self.assertEqual(first["response"], "Grounded response.")
        self.assertEqual(second["response"], "This follows from the prior question.")
        self.assertEqual(
            second["sourcePanel"]["citations"],
            [{"title": "Verified source"}],
        )
        self.assertEqual(
            requests[1]["history"],
            [
                {"sender": "user", "content": "What is the first question?"},
                {"sender": "assistant", "content": "Grounded response."},
            ],
        )

    def test_turn_rejects_reuse_with_different_session_identity(self):
        manager = VoiceSessionManager()
        manager.get_or_create_session("vs_test", user_id="user-1")

        with self.assertRaises(PermissionError):
            asyncio.run(
                manager.process_text_turn(
                    session_id="vs_test",
                    user_id="user-2",
                    case_id=None,
                    language="English",
                    transcript="What is the question?",
                )
            )


if __name__ == "__main__":
    unittest.main()
