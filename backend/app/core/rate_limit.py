from collections import deque
from collections.abc import Callable
from threading import Lock
from time import monotonic


class LoginRateLimiter:
    def __init__(
        self,
        max_attempts: int = 10,
        window_seconds: float = 300,
        clock: Callable[[], float] = monotonic,
    ) -> None:
        self.max_attempts = max_attempts
        self.window_seconds = window_seconds
        self._clock = clock
        self._attempts: dict[tuple[str, str], deque[float]] = {}
        self._lock = Lock()

    def allow_attempt(self, ip_address: str, email: str) -> bool:
        now = self._clock()
        key = (ip_address, email.casefold())
        cutoff = now - self.window_seconds
        with self._lock:
            attempts = self._attempts.setdefault(key, deque())
            while attempts and attempts[0] <= cutoff:
                attempts.popleft()
            if len(attempts) >= self.max_attempts:
                return False
            attempts.append(now)
            self._prune_empty_buckets()
            return True

    def reset(self) -> None:
        with self._lock:
            self._attempts.clear()

    def _prune_empty_buckets(self) -> None:
        if len(self._attempts) < 1000:
            return
        cutoff = self._clock() - self.window_seconds
        expired = [
            key
            for key, attempts in self._attempts.items()
            if not attempts or attempts[-1] <= cutoff
        ]
        for key in expired:
            del self._attempts[key]
