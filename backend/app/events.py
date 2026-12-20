"""EventBus interno: componentes publicam, o /ws consome."""

import asyncio
from typing import Any


class EventBus:
    def __init__(self) -> None:
        self._subscribers: set[asyncio.Queue] = set()

    def subscribe(self) -> asyncio.Queue:
        queue: asyncio.Queue = asyncio.Queue(maxsize=500)
        self._subscribers.add(queue)
        return queue

    def unsubscribe(self, queue: asyncio.Queue) -> None:
        self._subscribers.discard(queue)

    def publish(self, type_: str, payload: Any) -> None:
        for queue in list(self._subscribers):
            if queue.full():  # cliente lento: descarta o mais antigo
                queue.get_nowait()
            queue.put_nowait({"type": type_, "payload": payload})
