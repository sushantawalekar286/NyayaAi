import time
import asyncio
import logging
from typing import Callable, Optional, Set

logger = logging.getLogger("nyaya.voice.interruption")

VALID_STATES = {
    "idle",
    "connecting",
    "listening",
    "user_speaking",
    "processing",
    "ai_generating",
    "ai_speaking",
    "interrupted",
    "reconnecting",
    "error",
    "disconnected",
}


class InterruptionManager:
    """
    Barge-In Interruption Coordinator & Session State Machine.
    Manages conversational turns, generation IDs, active task cancellation,
    and stale audio buffer discarding when user interrupts AI speech.
    """

    def __init__(self, session_id: str):
        self.session_id = session_id
        self._state = "idle"
        self._current_turn_id = 0
        self._current_generation_id = 0
        self._active_tasks: Set[asyncio.Task] = set()
        self._on_interrupt_callbacks = []
        self._interruption_latency_ms: Optional[float] = None
        self._last_state_change = time.time()

    @property
    def state(self) -> str:
        return self._state

    @property
    def current_turn_id(self) -> int:
        return self._current_turn_id

    @property
    def current_generation_id(self) -> int:
        return self._current_generation_id

    def register_task(self, task: asyncio.Task):
        """Register an active async generation or synthesis task to be cancelled on barge-in."""
        self._active_tasks.add(task)
        task.add_done_callback(lambda t: self._active_tasks.discard(t))

    def on_interrupt(self, callback: Callable):
        """Register callback invoked immediately when barge-in is triggered."""
        self._on_interrupt_callbacks.append(callback)

    def transition_to(self, new_state: str) -> bool:
        """Validate and apply a state machine transition."""
        if new_state not in VALID_STATES:
            logger.warning(f"Invalid voice state: {new_state}")
            return False

        old_state = self._state
        self._state = new_state
        self._last_state_change = time.time()
        logger.debug(f"[{self.session_id}] State transition: {old_state} -> {new_state}")
        return True

    def start_new_turn(self) -> int:
        """Advance turn ID and generation ID for a new user question."""
        self._current_turn_id += 1
        self._current_generation_id += 1
        self.transition_to("user_speaking")
        return self._current_turn_id

    def trigger_barge_in(self, detected_at_timestamp: Optional[float] = None) -> bool:
        """
        Executes immediate barge-in interruption:
        1. Confirms whether AI is currently speaking or generating.
        2. Advances generation ID to invalidate inflight chunks.
        3. Cancels all registered async generation/TTS tasks.
        4. Invokes interrupt callbacks to flush browser playback.
        5. Sets state to 'interrupted' then 'user_speaking' or 'listening'.
        """
        now = time.time()
        start_ts = detected_at_timestamp or now
        can_interrupt = self._state in ("ai_speaking", "ai_generating", "processing")

        if not can_interrupt:
            # Not speaking; no active speech to interrupt
            return False

        self.transition_to("interrupted")
        self._interruption_latency_ms = (now - start_ts) * 1000.0

        # Increment generation ID so any delayed chunk with older ID is discarded
        self._current_generation_id += 1

        # Cancel all active generation and TTS tasks
        for task in list(self._active_tasks):
            if not task.done():
                task.cancel()
        self._active_tasks.clear()

        # Invoke all registered interruption handlers
        for cb in self._on_interrupt_callbacks:
            try:
                cb(self._current_generation_id)
            except Exception as e:
                logger.error(f"Error in barge-in callback: {e}")

        # Transition directly to user speaking
        self.transition_to("user_speaking")
        return True

    def is_chunk_valid(self, chunk_generation_id: int) -> bool:
        """Check if an audio chunk belongs to the current active generation."""
        return chunk_generation_id == self._current_generation_id
