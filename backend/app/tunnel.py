"""Acesso da Alexa aberto pelo próprio servidor: cloudflared com um proxy que só libera o /alexa."""

import asyncio
import logging
import os
import re
import threading
import urllib.error
import urllib.request
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer

log = logging.getLogger(__name__)

WAIT = 40.0
SKIP = {"host", "connection", "content-length", "transfer-encoding", "accept-encoding"}
QUICK_URL = re.compile(r"https://(?!api\.)[a-z0-9-]+\.trycloudflare\.com")


class TunnelError(Exception):
    pass


def parse_token(text: str) -> str:
    """Aceita o token puro ou o comando inteiro que o painel da Cloudflare manda copiar."""
    last = text.split()[-1] if text.split() else ""
    return last if re.fullmatch(r"eyJ[A-Za-z0-9_=-]{20,}", last) else ""


def _proxy(upstream: str) -> ThreadingHTTPServer:
    class Handler(BaseHTTPRequestHandler):
        timeout = 15

        def do_POST(self):
            size = int(self.headers.get("content-length") or 0)
            if self.path != "/alexa" or not 0 < size <= 65536:
                return self.answer(404, b"")
            headers = {k: v for k, v in self.headers.items() if k.lower() not in SKIP}
            request = urllib.request.Request(upstream, self.rfile.read(size), headers, method="POST")
            try:
                with urllib.request.urlopen(request, timeout=10) as r:
                    self.answer(r.status, r.read())
            except urllib.error.HTTPError as e:
                self.answer(e.code, e.read())
            except OSError:
                self.answer(502, b"")

        def answer(self, status: int, body: bytes):
            self.send_response(status)
            self.send_header("Content-Type", "application/json")
            self.send_header("Content-Length", str(len(body)))
            self.end_headers()
            self.wfile.write(body)

        def log_message(self, *args):
            pass

    server = ThreadingHTTPServer(("127.0.0.1", 0), Handler)
    threading.Thread(target=server.serve_forever, daemon=True).start()
    return server


class Tunnel:
    def __init__(self, port: int) -> None:
        self.upstream = f"http://127.0.0.1:{port}/alexa"
        self.url = ""
        self._server: ThreadingHTTPServer | None = None
        self._process: asyncio.subprocess.Process | None = None
        self._reader: asyncio.Task | None = None
        self._lock = asyncio.Lock()

    async def open(self, token: str = "") -> str:
        """Liga o túnel. Sem token devolve o endereço temporário; com token devolve vazio."""
        async with self._lock:
            running = self._process is not None and self._process.returncode is None
            if running and not token and self.url:
                return self.url
            await self._stop()
            self._server = _proxy(self.upstream)
            local = f"http://127.0.0.1:{self._server.server_address[1]}"
            # Com token, o painel da Cloudflare manda para um serviço fixo, sem passar pelo proxy;
            # o app continua recusando pelo túnel tudo que não seja /alexa.
            args = ["run"] if token else ["--url", local]
            env = {**os.environ, "TUNNEL_TOKEN": token} if token else dict(os.environ)
            try:
                self._process = await asyncio.create_subprocess_exec(
                    "cloudflared",
                    "tunnel",
                    "--no-autoupdate",
                    *args,
                    env=env,
                    stdout=asyncio.subprocess.DEVNULL,
                    stderr=asyncio.subprocess.PIPE,
                )
            except OSError:
                await self._stop()
                message = "este servidor não tem o programa de túnel; atualize a instalação"
                raise TunnelError(message) from None
            ready: asyncio.Future[str] = asyncio.get_running_loop().create_future()
            self._reader = asyncio.create_task(self._read(self._process, ready, bool(token)))
            try:
                self.url = await asyncio.wait_for(ready, WAIT)
            except (TimeoutError, TunnelError):
                await self._stop()
                raise TunnelError("não consegui abrir o acesso; confira a internet e tente de novo") from None
            return self.url

    async def _read(self, process, ready: asyncio.Future, named: bool) -> None:
        # Continua lendo depois de pronto para o cloudflared não travar com o cano cheio.
        async for raw in process.stderr:
            line = raw.decode(errors="ignore")
            if ready.done():
                continue
            if named and "Registered tunnel connection" in line:
                ready.set_result("")
            elif not named and (found := QUICK_URL.search(line)):
                ready.set_result(found.group())
        if not ready.done():
            ready.set_exception(TunnelError("o túnel encerrou"))

    async def close(self) -> None:
        async with self._lock:
            await self._stop()

    async def _stop(self) -> None:
        self.url = ""
        if self._process and self._process.returncode is None:
            self._process.terminate()
            await self._process.wait()
        if self._reader:
            self._reader.cancel()
        if self._server:
            await asyncio.to_thread(self._server.shutdown)
            self._server.server_close()
        self._process = self._reader = self._server = None
