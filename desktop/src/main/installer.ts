import { spawn } from "node:child_process";
import fs from "node:fs";
import net from "node:net";
import path from "node:path";
import { alexaServices, parseDomain, parseToken, PROXY_SCRIPT, quickTunnelUrl, type Tunnel } from "./alexa";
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
      ? ["    network_mode: host", `    environment: ["AFA_PORT=${port}"${haPort && haPort !== 8123 ? `, "AFA_HA_PORT=${haPort}"` : ""}]`]
      : [
          `    ports: ["127.0.0.1:${port}:9979"]`,
          `    environment: ["AFA_PORT=9979"${haPort && haPort !== 8123 ? `, "AFA_HA_PORT=${haPort}"` : ""}]`,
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

function run(args: string[], onLine: Line, onData?: Line, env: NodeJS.ProcessEnv = {}): Promise<void> {
  return new Promise((resolve, reject) => {
    const child = spawn(docker(), args, { stdio: ["ignore", "pipe", "pipe"], env: { ...dockerEnv(), ...env } });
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

/** Como a Alexa chega ao servidor: endereço temporário sorteado ou o domínio do usuário. */
export type AlexaMode = "quick" | "domain";

export interface InstallState {
  installed: boolean;
  alexa: boolean;
  withHa: boolean;
  mode: AlexaMode;
  domain: string;
}

/** O que a instalação anterior escolheu, para a tela já vir marcada. */
export function installState(dir: string): InstallState {
  try {
    const state = JSON.parse(fs.readFileSync(path.join(dir, "install.json"), "utf8"));
    return {
      installed: true,
      alexa: state.alexa === true,
      withHa: Boolean(state.haPort),
      mode: state.tunnel === "token" ? "domain" : "quick",
      domain: typeof state.domain === "string" ? state.domain : "",
    };
  } catch {
    return { installed: false, alexa: false, withHa: false, mode: "quick", domain: "" };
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

/** Configurações ficam no SQLite do servidor; o valor vai pelo ambiente, fora dos argumentos. */
const STORE = [
  "import os, sys",
  "from app.config import get_settings",
  "from app.crypto import Crypto",
  "from app.settings_store import SettingsStore",
  "from app.store.db import Database",
  "c = get_settings()",
  "store = SettingsStore(Database(c.data_dir), Crypto(c.data_dir, c.afa_secret_key))",
  "if len(sys.argv) > 1: store.set(sys.argv[1], os.environ['AFA_VALUE'])",
  "else: print(store.load().cloudflare_tunnel_token)",
].join("\n");

const save = (compose: string[], key: string, value: string) =>
  run([...compose, "exec", "-T", "-e", "AFA_VALUE", "ai-for-alexa", "python", "-c", STORE, key], () => undefined, undefined, {
    AFA_VALUE: value,
  });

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
  /**
   * "quick" apaga o token salvo e usa endereço temporário; "domain" exige um token (digitado ou salvo).
   * Sem modo, vale o token: digitado, salvo ou nenhum.
   */
  mode?: AlexaMode;
  /** Endereço do domínio próprio, ex.: alexa.seudominio.com.br. */
  domain?: string;
  project?: string;
  startPort?: number;
  say: Line;
  log: Line;
}

export async function install(options: InstallOptions): Promise<InstallResult> {
  const { dir, source, withHa, alexa = false, token = "", mode, domain = "", project = "ai-for-alexa-desktop", startPort = 9979, say, log } = options;
  const typed = token.trim() && mode !== "quick" ? parseToken(token) : null;
  if (alexa && token.trim() && mode !== "quick" && !typed) throw new Error("badToken");
  const host = alexa && mode === "domain" ? parseDomain(domain) : null;
  if (alexa && mode === "domain" && !host) throw new Error("badDomain");
  say("findingDocker");
  await ensureDocker(say);
  const stateFile = path.join(dir, "install.json");
  let state: { port?: number; haPort?: number | null; domain?: string } = {};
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
  const compose = ["compose", "-p", project, "-f", file];
  const url = `http://127.0.0.1:${port}`;
  const write = (tunnel: Tunnel | null) =>
    fs.writeFileSync(file, composeFile({ image, port, haPort, platform: process.platform, tunnel }));

  // Primeiro o painel: é no banco dele que o token do túnel fica guardado.
  say("starting");
  write(null);
  await run([...compose, "up", "-d", "ai-for-alexa"], log);
  await waitHealthy(url);
  // Instalações anteriores guardavam o token num .env: passa para o banco e apaga o arquivo.
  const envFile = path.join(dir, ".env");
  const old = fs.existsSync(envFile) ? parseToken(fs.readFileSync(envFile, "utf8").split("=").slice(1).join("=")) : null;
  const fresh = !alexa || mode === "quick" ? "" : (typed ?? old);
  if (fresh !== null) await save(compose, "cloudflare_tunnel_token", fresh);
  fs.rmSync(envFile, { force: true });
  const secret = alexa ? await output([...compose, "exec", "-T", "ai-for-alexa", "python", "-c", STORE]) : "";

  if (alexa && mode === "domain" && !secret) throw new Error("needToken");
  const tunnel: Tunnel | null = alexa ? (secret ? "token" : "quick") : null;
  // Sem modo (pedido do painel), mantém o domínio que já estava salvo.
  const named = tunnel === "token" ? (host ?? state.domain ?? "") : "";
  if (tunnel) fs.writeFileSync(path.join(dir, "alexa-proxy.py"), PROXY_SCRIPT, { mode: 0o644 });
  write(tunnel);
  fs.writeFileSync(stateFile, JSON.stringify({ port, haPort, alexa, tunnel, domain: named }));
  // --remove-orphans derruba o túnel quando a opção da Alexa é desmarcada.
  await run([...compose, "up", "-d", "--remove-orphans"], log, undefined, { CLOUDFLARE_TUNNEL_TOKEN: secret });
  await waitHealthy(url);
  if (!tunnel) return { url, haPort, alexa: null };
  say("openingTunnel");
  const address = tunnel === "quick" ? await findTunnelUrl(compose) : named ? `https://${named}` : null;
  // Se falhar, o endereço ainda aparece na tela de instalação.
  if (address) await save(compose, "alexa_public_url", address).catch(() => undefined);
  return { url, haPort, alexa: { tunnel, url: address && `${address}/alexa` } };
}
