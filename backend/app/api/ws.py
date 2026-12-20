import asyncio
from urllib.parse import urlsplit

from fastapi import APIRouter, WebSocket, WebSocketDisconnect

from ..auth import COOKIE

router = APIRouter()


@router.websocket("/ws")
async def events(socket: WebSocket) -> None:
    rt = socket.app.state.rt
    origin = socket.headers.get("origin")
    same_host = (
        origin is None or urlsplit(origin).hostname == urlsplit(f"//{socket.headers.get('host')}").hostname
    )
    if not same_host or not rt.auth.authenticated(
        socket.cookies.get(COOKIE), socket.headers.get("authorization")
    ):
        await socket.close(code=4401)
        return
    await socket.accept()
    queue = rt.bus.subscribe()

    async def send() -> None:
        while True:
            event = await queue.get()
            # Entidades fora do escopo não são enviadas.
            if event["type"] == "state_changed" and rt.agent:
                if not rt.agent.policy.is_visible(event["payload"]["entity_id"]):
                    continue
            await socket.send_json(event)

    sender = asyncio.create_task(send())
    try:
        while True:
            await socket.receive_text()
    except WebSocketDisconnect:
        pass
    finally:
        sender.cancel()
        rt.bus.unsubscribe(queue)
