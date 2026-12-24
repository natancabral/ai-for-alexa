// Acesso da Alexa: um proxy que só libera o /alexa e o túnel da Cloudflare na frente dele.

/** Fica ao lado do docker-compose.yml e roda na própria imagem do servidor. */
export const PROXY_SCRIPT = `"""Repassa somente POST /alexa para o app; todo o resto recebe 404."""
import os
import urllib.error
import urllib.request
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer

UPSTREAM = os.environ["UPSTREAM"]
SKIP = {"host", "connection", "content-length", "transfer-encoding", "accept-encoding"}


class Handler(BaseHTTPRequestHandler):
    timeout = 15

    def do_POST(self):
        size = int(self.headers.get("content-length") or 0)
        if self.path != "/alexa" or not 0 < size <= 65536:
            return self.answer(404, b"")
        headers = {k: v for k, v in self.headers.items() if k.lower() not in SKIP}
        request = urllib.request.Request(UPSTREAM, self.rfile.read(size), headers, method="POST")
        try:
            with urllib.request.urlopen(request, timeout=10) as r:
                self.answer(r.status, r.read())
        except urllib.error.HTTPError as e:
            self.answer(e.code, e.read())
        except OSError:
            self.answer(502, b"")

    def answer(self, status, body):
        self.send_response(status)
        self.send_header("Content-Type", "application/json")
        self.send_header("Content-Length", str(len(body)))
        self.end_headers()
        self.wfile.write(body)


ThreadingHTTPServer(("0.0.0.0", 8080), Handler).serve_forever()
`;

export type Tunnel = "quick" | "token";

export function alexaServices(tunnel: Tunnel, image: string, upstream: string): string[] {
  return [
    "  alexa-proxy:",
    `    image: ${image}`,
    "    restart: unless-stopped",
    '    entrypoint: ["python", "-I", "/proxy.py"]',
    `    environment: ["UPSTREAM=${upstream}"]`,
    '    extra_hosts: ["host.docker.internal:host-gateway"]',
    '    volumes: ["./alexa-proxy.py:/proxy.py:ro"]',
    "    healthcheck: { disable: true }",
    "    networks: [default, alexa]",
    "  cloudflared:",
    "    image: cloudflare/cloudflared:latest",
    "    restart: unless-stopped",
    ...(tunnel === "token"
      ? ["    command: tunnel --no-autoupdate run", '    environment: ["TUNNEL_TOKEN=${CLOUDFLARE_TUNNEL_TOKEN}"]']
      : ["    command: tunnel --no-autoupdate --url http://alexa-proxy:8080"]),
    // Só enxerga o proxy: o painel fica fora do alcance do túnel.
    "    networks: [alexa]",
  ];
}

/** Aceita o token puro ou o comando inteiro que o painel da Cloudflare manda copiar. */
export function parseToken(text: string): string | null {
  const last = text.trim().split(/\s+/).pop() ?? "";
  return /^eyJ[A-Za-z0-9_=-]{20,}$/.test(last) ? last : null;
}

/** O endereço que o usuário digitou para o domínio próprio, só o host: "https://Alexa.x.com/alexa" vira "alexa.x.com". */
export function parseDomain(text: string): string | null {
  const host = text.trim().toLowerCase().replace(/^https?:\/\//, "").replace(/\/+$/, "").replace(/\/alexa$/, "");
  return /^(?=.{4,253}$)([a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z]{2,63}$/.test(host) ? host : null;
}

/** O endereço temporário mais recente nos registros do cloudflared. */
export function quickTunnelUrl(logs: string): string | null {
  return logs.match(/https:\/\/(?!api\.)[a-z0-9-]+\.trycloudflare\.com/g)?.pop() ?? null;
}
