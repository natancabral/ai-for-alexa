import { spawn } from "node:child_process";
import fs from "node:fs";
import net from "node:net";
import path from "node:path";
import { alexaServices, parseToken, PROXY_SCRIPT, quickTunnelUrl, type Tunnel } from "./alexa";
import { docker, dockerEnv } from "./docker";

const PUBLISHED = "ghcr.io/natancabral/ai-for-alexa:latest";
const LOCAL = "ai-for-alexa:local";
const HA_IMAGE = "ghcr.io/home-assistant/home-assistant:stable";

/** docker-compose.yml da instalação feita pelo app. Os dados ficam em volumes nomeados. */
export interface ComposeOptions {
  image: string;
  port: number;
  haPort: number | null;
  platform: NodeJS.Platform;
  tunnel?: Tunnel | null;
}

export function composeFile({ image, port, haPort, platform, tunnel = null }: ComposeOptions): string {
  // No Linux a rede do host enxerga a casa; no Mac e no Windows o Docker só publica portas.
  const host = platform === "linux";
  const app = [
    "  ai-for-alexa:",
    `    image: ${image}`,
    "    restart: unless-stopped",
    ...(host
      ? ["    network_mode: host", `    environment: ["AFA_PORT=${port}"]`]
      : [
          `    ports: ["127.0.0.1:${port}:9979"]`,
          '    environment: ["AFA_PORT=9979"]',
          '    extra_hosts: ["host.docker.internal:host-gateway"]',
        ]),
    '    volumes: ["app-data:/data"]',
  ];
  const ha = [
    "  homeassistant:",
    `    image: ${HA_IMAGE}`,
    "    restart: unless-stopped",
    ...(host ? ["    network_mode: host"] : [`    ports: ["127.0.0.1:${haPort}:8123"]`]),
    '    volumes: ["ha-config:/config"]',
  ];
  return [
    "# Gerado pelo app de desktop do AI for Alexa.",
    "services:",
    ...app,
    ...(haPort ? ha : []),
    ...(tunnel
      ? alexaServices(tunnel, image, host ? `http://host.docker.internal:${port}/alexa` : "http://ai-for-alexa:9979/alexa")
      : []),
    "volumes:",
    "  app-data:",
    ...(haPort ? ["  ha-config:"] : []),
    ...(tunnel ? ["networks:", "  alexa:"] : []),
    "",
  ].join("\n");
}

function isFree(port: number): Promise<boolean> {
  return new Promise((resolve) => {
    const probe = net.createServer();
    probe.once("error", () => resolve(false));
    probe.listen(port, "127.0.0.1", () => probe.close(() => resolve(true)));
  });
}

export async function freePort(start: number): Promise<number> {
  for (let port = start; port < start + 50; port++) if (await isFree(port)) return port;
  throw new Error("noPort");
}

/** Roda o docker mostrando a última linha de saída como progresso. */
type Line = (text: string) => void;

function run(args: string[], onLine: Line, onData?: Line): Promise<void> {
  return new Promise((resolve, reject) => {
    const child = spawn(docker(), args, { stdio: ["ignore", "pipe", "pipe"], env: dockerEnv() });
    let last = "";
    const read = (chunk: Buffer) => {
      onData?.(String(chunk));
      const line = String(chunk).trim().split("\n").pop();
      if (line) onLine((last = line.slice(0, 200)));
    };
    child.stdout.on("data", read);
    child.stderr.on("data", read);
    child.on("error", () => reject(new Error("noDocker")));
    child.on("close", (code) => (code === 0 ? resolve() : reject(new Error(last || `docker saiu com ${code}`))));
  });
}

/** Usa a imagem que houver; sem imagem publicada, monta a partir do código que vem com o app. */
async function ensureImage(source: string, say: Line, log: Line): Promise<string> {
  if (await run(["image", "inspect", PUBLISHED], () => undefined).then(() => true, () => false)) return PUBLISHED;
  say("downloading");
  if (await run(["pull", PUBLISHED], log).then(() => true, () => false)) return PUBLISHED;
  say("building");
  await run(["build", "--progress", "plain", "-t", LOCAL, source], log);
  return LOCAL;
}

async function waitHealthy(url: string): Promise<void> {
  for (let i = 0; i < 60; i++) {
    if (await fetch(`${url}/api/health`).then((r) => r.ok, () => false)) return;
    await new Promise((done) => setTimeout(done, 2000));
  }
  throw new Error("unhealthy");
}

export interface InstallResult {
  url: string;
  haPort: number | null;
  /** `url` é null quando o endereço é o do domínio do usuário ou ainda não apareceu. */
  alexa: { tunnel: Tunnel; url: string | null } | null;
}

/** O que a instalação anterior escolheu, para a tela já vir marcada. */
export function installState(dir: string): { alexa: boolean } {
  try {
    return { alexa: JSON.parse(fs.readFileSync(path.join(dir, "install.json"), "utf8")).alexa === true };
  } catch {
    return { alexa: false };
  }
}

/** Como abrir o Docker Desktop em cada sistema; no Linux o serviço exige administrador. */
export function dockerDesktop(platform: NodeJS.Platform): [string, string[]] | null {
  if (platform === "darwin") return ["open", ["-a", "Docker"]];
  if (platform === "win32") return ["C:\\Program Files\\Docker\\Docker\\Docker Desktop.exe", []];
  return null;
}

async function ensureDocker(say: Line): Promise<void> {
  const ready = () => run(["info", "--format", "{{.ServerVersion}}"], () => undefined);
  const first = await ready().then(() => null, (error: Error) => error);
  if (!first) return;
  if (first.message === "noDocker") throw first;
  const launch = dockerDesktop(process.platform);
  if (!launch) throw new Error("dockerOff");
  say("startingDocker");
  spawn(launch[0], launch[1], { detached: true, stdio: "ignore" }).on("error", () => undefined).unref();
  for (let i = 0; i < 60; i++) {
    await new Promise((done) => setTimeout(done, 2000));
    if (await ready().then(() => true, () => false)) return;
  }
  throw new Error("dockerOff");
}

export async function output(args: string[]): Promise<string> {
  let text = "";
  await run(args, () => undefined, (chunk) => (text += chunk));
  return text.trim();
}

/** Grava o endereço no painel, para o manual da Alexa mostrar o endpoint pronto. */
const SAVE_URL = [
  "import sys",
  "from app.config import get_settings",
  "from app.crypto import Crypto",
  "from app.settings_store import SettingsStore",
  "from app.store.db import Database",
  "c = get_settings()",
  "SettingsStore(Database(c.data_dir), Crypto(c.data_dir, c.afa_secret_key)).set('alexa_public_url', sys.argv[1])",
].join("\n");

async function findTunnelUrl(compose: string[]): Promise<string | null> {
  const id = await output([...compose, "ps", "-q", "cloudflared"]);
  // Só os registros desta execução: o endereço de antes de um reinício já não vale.
  const since = await output(["inspect", "--format", "{{.State.StartedAt}}", id]);
  for (let i = 0; i < 15; i++) {
    const url = quickTunnelUrl(await output(["logs", "--since", since, id]));
    if (url) return url;
    await new Promise((done) => setTimeout(done, 2000));
  }
  return null;
}

/**
 * Instala (ou religa) o servidor em `dir`. Rodar de novo mantém as portas e os dados.
 * Devolve o endereço do painel.
 */
export interface InstallOptions {
  dir: string;
  source: string;
  withHa: boolean;
  alexa?: boolean;
  /** Token de um túnel com domínio próprio; vazio mantém o salvo ou usa endereço temporário. */
  token?: string;
  project?: string;
  startPort?: number;
  say: Line;
  log: Line;
}

export async function install(options: InstallOptions): Promise<InstallResult> {
  const { dir, source, withHa, alexa = false, token = "", project = "ai-for-alexa-desktop", startPort = 9979, say, log } = options;
  const typed = token.trim() ? parseToken(token) : null;
  if (alexa && token.trim() && !typed) throw new Error("badToken");
  say("findingDocker");
  await ensureDocker(say);
  const stateFile = path.join(dir, "install.json");
  let state: { port?: number; haPort?: number | null } = {};
  try {
    state = JSON.parse(fs.readFileSync(stateFile, "utf8"));
  } catch {
    // primeira instalação
  }
  const port = state.port ?? (await freePort(startPort));
  const haPort = state.haPort ?? (withHa ? await freePort(8123) : null);
  const image = await ensureImage(source, say, log);
  fs.mkdirSync(dir, { recursive: true });
  const file = path.join(dir, "docker-compose.yml");
  // O token é segredo: fica só no .env, legível apenas pelo dono.
  const envFile = path.join(dir, ".env");
  if (!alexa) fs.rmSync(envFile, { force: true });
  else if (typed) fs.writeFileSync(envFile, `CLOUDFLARE_TUNNEL_TOKEN=${typed}\n`, { mode: 0o600 });
  const tunnel: Tunnel | null = alexa ? (fs.existsSync(envFile) ? "token" : "quick") : null;
  if (tunnel) fs.writeFileSync(path.join(dir, "alexa-proxy.py"), PROXY_SCRIPT, { mode: 0o644 });
  fs.writeFileSync(file, composeFile({ image, port, haPort, platform: process.platform, tunnel }));
  fs.writeFileSync(stateFile, JSON.stringify({ port, haPort, alexa }));
  say("starting");
  const compose = ["compose", "-p", project, "-f", file];
  // --remove-orphans derruba o túnel quando a opção da Alexa é desmarcada.
  await run([...compose, "up", "-d", "--remove-orphans"], log);
  const url = `http://127.0.0.1:${port}`;
  await waitHealthy(url);
  if (!tunnel) return { url, haPort, alexa: null };
  say("openingTunnel");
  const address = tunnel === "quick" ? await findTunnelUrl(compose) : null;
  if (address) {
    // Se falhar, o endereço ainda aparece na tela de instalação.
    await run([...compose, "exec", "-T", "ai-for-alexa", "python", "-c", SAVE_URL, address], log).catch(() => undefined);
  }
  return { url, haPort, alexa: { tunnel, url: address && `${address}/alexa` } };
}
