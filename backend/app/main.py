"""FastAPI: API, WebSocket, assistente, skill e o painel React já compilado."""

import logging
from contextlib import asynccontextmanager
from pathlib import Path

from fastapi import FastAPI, HTTPException, Request
from fastapi.responses import FileResponse, JSONResponse

from .alexa import skill
from .api import (
    routes_chat,
    routes_checklist,
    routes_house,
    routes_llm,
    routes_logs,
    routes_settings,
    routes_tunnel,
    ws,
)
from .config import Settings, get_settings
from .logs import setup_logging
from .runtime import Runtime
from .setup import routes as setup_routes
from .version import VERSION

STATIC = Path(__file__).parent / "static"
log = logging.getLogger(__name__)


def create_app(config: Settings | None = None, env: dict[str, str] | None = None) -> FastAPI:
    config = config or get_settings()

    @asynccontextmanager
    async def lifespan(app: FastAPI):
        setup_logging(config.data_dir, config.log_level)
        app.state.rt = Runtime(config, env)
        await app.state.rt.start()
        yield
        await app.state.rt.close()

    app = FastAPI(
        title="AI for Alexa",
        version=VERSION,
        lifespan=lifespan,
        docs_url=None,
        redoc_url=None,
        openapi_url=None,
    )

    @app.middleware("http")
    async def protect(request: Request, call_next):
        # Defesa extra: o que chega pelo túnel da Cloudflare só pode acessar /alexa.
        if request.headers.get("cf-connecting-ip") and request.url.path != "/alexa":
            return JSONResponse({"detail": "não disponível externamente"}, status_code=403)
        response = await call_next(request)
        response.headers["X-Content-Type-Options"] = "nosniff"
        response.headers["X-Frame-Options"] = "DENY"
        response.headers["Referrer-Policy"] = "no-referrer"
        return response

    for router in (
        routes_settings.public,
        routes_settings.router,
        routes_chat.router,
        routes_house.router,
        routes_logs.router,
        routes_checklist.router,
        routes_tunnel.router,
        routes_llm.router,
        setup_routes.router,
        skill.router,
        ws.router,
    ):
        app.include_router(router)

    @app.get("/{path:path}", include_in_schema=False)
    async def spa(path: str):
        if path.startswith("api/"):
            raise HTTPException(404, "não encontrado")
        root = STATIC.resolve()
        target = (root / path).resolve()
        if path and target.is_file() and target.is_relative_to(root):
            return FileResponse(target)
        if (root / "index.html").is_file():
            return FileResponse(root / "index.html")
        return JSONResponse(
            {"detail": "painel não compilado; rode `pnpm build` no frontend"}, status_code=404
        )

    return app


app = create_app()
