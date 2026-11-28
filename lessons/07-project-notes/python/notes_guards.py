"""Rate limiting and secret-safe logging for the notes server."""

import json
import logging
import re
import sys
import time
from collections import defaultdict, deque

SENSITIVE_KEYS = re.compile(r"(token|secret|password|passwd|api[_-]?key|authorization|cookie)", re.IGNORECASE)
# Values that look like credentials even under an innocent key name.
SENSITIVE_VALUES = re.compile(r"(bearer\s+\S+|sk-[A-Za-z0-9_-]{8,}|eyJ[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+)", re.IGNORECASE)
MAX_LOGGED_VALUE = 80


def redact(value: object, key: str = "") -> object:
    """Return a copy that is safe to log: secret-like keys and values are masked, long strings cut."""
    if SENSITIVE_KEYS.search(key):
        return "[REDACTED]"
    if isinstance(value, dict):
        return {k: redact(v, k) for k, v in value.items()}
    if isinstance(value, list):
        return [redact(v, key) for v in value]
    if isinstance(value, str):
        value = SENSITIVE_VALUES.sub("[REDACTED]", value)
        return value if len(value) <= MAX_LOGGED_VALUE else value[:MAX_LOGGED_VALUE] + "..."
    return value


class JsonFormatter(logging.Formatter):
    def format(self, record: logging.LogRecord) -> str:
        entry = {"level": record.levelname, "logger": record.name, "msg": record.getMessage()}
        entry.update(getattr(record, "fields", {}))
        return json.dumps(entry, default=str)


def get_logger() -> logging.Logger:
    logger = logging.getLogger("notes")
    if not logger.handlers:
        # stderr, never stdout: on stdio, stdout is the protocol channel.
        handler = logging.StreamHandler(sys.stderr)
        handler.setFormatter(JsonFormatter())
        logger.addHandler(handler)
        logger.setLevel(logging.INFO)
        logger.propagate = False
    return logger


class RateLimiter:
    """Sliding-window limit per caller, in process memory.

    Good for one process. Several replicas each keep their own window, so put a
    shared store (Redis) or your gateway's limiter in front when you scale out.
    """

    def __init__(self, max_calls: int, per_seconds: float = 60.0, clock=time.monotonic):
        self.max_calls = max_calls
        self.per_seconds = per_seconds
        self._clock = clock
        self._calls: dict[str, deque[float]] = defaultdict(deque)

    def check(self, caller: str) -> float | None:
        """Record a call. Returns None if allowed, or the seconds to wait if not."""
        now = self._clock()
        window = self._calls[caller]
        while window and now - window[0] >= self.per_seconds:
            window.popleft()
        if len(window) >= self.max_calls:
            return self.per_seconds - (now - window[0])
        window.append(now)
        return None
