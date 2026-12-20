// Confere, peça por peça, o que precisa estar certo para o servidor e a Alexa funcionarem.
import fs from "node:fs";
import path from "node:path";
import { output } from "./installer";

export type Status = "ok" | "fail" | "warn";
export interface Item {
  id: string;
  status: Status;
  /** Chave de texto com a orientação (ou o que foi encontrado). */
  note: string;
  extra?: string;
}

export interface Facts {
  installed: boolean;
  docker: boolean;
  panel: boolean;
  /** null: o Home Assistant não foi instalado pelo app. */
  ha: boolean | null;
  server: ServerFacts | null;
  alexa: boolean;
  tunnel: boolean;
  endpoint: string | null;
  /** Resposta de um pedido sem assinatura feito ao endereço público. */
  probe: { status: number; body: string } | null;
}

export interface ServerFacts {
  setup: boolean;
  providers: number;
  /** null: o provedor não roda nesta máquina. */
  localAi: boolean | null;
  skillEnabled: boolean;
  skillId: boolean;
  publicUrl: string;
  /** Último pedido vindo de fora: aceito (`ok`) ou recusado. */
  request: { ts: string; ok: boolean } | null;
}

const item = (id: string, ok: boolean, bad: string, extra?: string): Item =>
  ({ id, status: ok ? "ok" : "fail", note: ok ? "checkOk" : bad, ...(extra ? { extra } : {}) });

export function evaluate(f: Facts): Item[] {
  if (!f.installed) return [item("docker", f.docker, "fixDocker"), item("install", false, "fixInstall")];
  if (!f.docker) return [item("docker", false, "fixDocker")];
  const items = [item("docker", true, ""), item("panel", f.panel, "fixPanel")];
  if (f.ha !== null) items.push(item("ha", f.ha, "fixHa"));
  const s = f.server;
  if (s) {
    items.push(item("setup", s.setup, "fixSetup"));
    items.push(item("ai", s.providers > 0 && s.localAi !== false, s.providers ? "fixLocalAi" : "fixAi"));
  }
  if (!f.alexa) return [...items, { id: "tunnel", status: "warn", note: "fixAlexaOff" }];
  items.push(item("tunnel", f.tunnel, "fixInstall"));
  // Sem assinatura, um servidor pronto recusa com 400: é a prova de que o pedido chegou nele.
  const reached = f.probe?.status === 400;
  const off = f.probe?.status === 404 && f.probe.body.includes("skill desativada");
  items.push(f.endpoint
    ? item("public", reached || off, "fixPublic", f.endpoint)
    : { id: "public", status: "warn", note: "fixNoUrl" });
  if (s) {
    items.push(item("skill", s.skillEnabled && s.skillId, "fixSkill"));
    items.push(s.request
      ? item("request", s.request.ok, "fixRejected", s.request.ts)
      : { id: "request", status: "warn", note: "fixNoRequest" });
  }
  return items;
}

/** Roda dentro do contêiner do painel; não devolve segredo nenhum. */
const PROBE = `
import json, re, sqlite3, httpx
from app.config import get_settings
from app.crypto import Crypto
from app.settings_store import SettingsStore
from app.store.db import Database
c = get_settings()
s = SettingsStore(Database(c.data_dir), Crypto(c.data_dir, c.afa_secret_key)).load()
rows = sqlite3.connect(c.data_dir / "ai-for-alexa.db").execute("select preset_id, base_url from llm_provider where enabled").fetchall()
local = None
for preset, url in rows:
    if preset == "ollama":
        target = re.sub("localhost|127[.]0[.]0[.]1", "host.docker.internal", url or "http://localhost:11434")
        try:
            local = httpx.get(target.rstrip("/") + "/api/tags", timeout=4).is_success
        except httpx.HTTPError:
            local = False
last = None
log = c.data_dir / "logs" / "ai-for-alexa.log"
for line in log.read_text(errors="ignore").splitlines() if log.exists() else []:
    try:
        entry = json.loads(line)
    except ValueError:
        continue
    if entry.get("logger") != "app.alexa.skill":
        continue
    msg = entry.get("msg", "")
    if msg.startswith("alexa: "):
        last = {"ts": entry["ts"], "ok": True}
    elif "rejeitada" in msg and not re.search("user-agent=(curl|node|undici|python)", msg):
        last = {"ts": entry["ts"], "ok": False}
print(json.dumps({"setup": s.setup_completed, "providers": len(rows), "localAi": local,
    "skillEnabled": s.alexa_enabled, "skillId": bool(s.alexa_skill_id), "publicUrl": s.alexa_public_url, "request": last}))
`;

const answers = (url: string) => fetch(url, { signal: AbortSignal.timeout(5000) }).then(() => true, () => false);

export async function gather(dir: string, project = "ai-for-alexa-desktop"): Promise<Facts> {
  let state: { port?: number; haPort?: number | null; alexa?: boolean } = {};
  try {
    state = JSON.parse(fs.readFileSync(path.join(dir, "install.json"), "utf8"));
  } catch {
    // ainda não instalado
  }
  const facts: Facts = {
    installed: state.port !== undefined, docker: false, panel: false, ha: null,
    server: null, alexa: state.alexa === true, tunnel: false, endpoint: null, probe: null,
  };
  facts.docker = await output(["info", "--format", "{{.ServerVersion}}"]).then(() => true, () => false);
  if (!facts.installed || !facts.docker) return facts;
  const compose = ["compose", "-p", project, "-f", path.join(dir, "docker-compose.yml")];
  const running = (await output([...compose, "ps", "--services", "--status", "running"]).catch(() => "")).split("\n");
  facts.panel = await answers(`http://127.0.0.1:${state.port}/api/health`);
  if (state.haPort) facts.ha = await answers(`http://127.0.0.1:${state.haPort}/`);
  facts.tunnel = running.includes("cloudflared") && running.includes("alexa-proxy");
  if (running.includes("ai-for-alexa")) {
    const text = await output([...compose, "exec", "-T", "ai-for-alexa", "python", "-c", PROBE]).catch(() => "");
    try {
      facts.server = JSON.parse(text.split("\n").pop() ?? "");
    } catch {
      facts.panel = false;
    }
  }
  const base = facts.server?.publicUrl.trim().replace(/\/+$/, "").replace(/\/alexa$/, "");
  if (facts.alexa && base?.startsWith("https://")) {
    facts.endpoint = `${base}/alexa`;
    facts.probe = await fetch(facts.endpoint, { method: "POST", body: "{}", signal: AbortSignal.timeout(12000) })
      .then(async (r) => ({ status: r.status, body: await r.text() }), () => null);
  }
  return facts;
}
