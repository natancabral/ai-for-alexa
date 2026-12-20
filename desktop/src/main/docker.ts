import { execFile } from "node:child_process";
import fs from "node:fs";
import path from "node:path";

// Apps abertos pelo Finder não herdam o PATH do terminal.
const CANDIDATES = [
  "/usr/local/bin/docker",
  "/opt/homebrew/bin/docker",
  "/usr/bin/docker",
  "C:\\Program Files\\Docker\\Docker\\resources\\bin\\docker.exe",
];
export const docker = (): string => CANDIDATES.find((path) => fs.existsSync(path)) ?? "docker";

/**
 * O docker chama auxiliares pelo nome (ex.: docker-credential-desktop), então a pasta deles precisa
 * estar no PATH. No Windows o PATH já vem do sistema.
 */
export function dockerEnv(env: NodeJS.ProcessEnv = process.env, platform = process.platform): NodeJS.ProcessEnv {
  if (platform === "win32") return env;
  const extra = [
    "/usr/local/bin",
    "/opt/homebrew/bin",
    "/Applications/Docker.app/Contents/Resources/bin",
    ...(path.isAbsolute(docker()) ? [path.dirname(docker())] : []),
  ];
  const dirs = [...(env.PATH?.split(":") ?? []), ...extra];
  return { ...env, PATH: [...new Set(dirs)].join(":") };
}

function run(args: string[], input?: string, timeout = 30000): Promise<string> {
  return new Promise((resolve, reject) => {
    const child = execFile(docker(), args, { timeout, env: dockerEnv() }, (error, stdout, stderr) => {
      if (error) reject(new Error(stderr.trim().split("\n").pop() || "dockerFailed"));
      else resolve(stdout.trim());
    });
    child.stdin?.end(input ?? "");
  });
}

/** Escolhe o contêiner do painel: o que publica a porta, ou o serviço do docker compose. */
export function pickContainer(list: string, port: string): string | null {
  const rows = list.split("\n").filter(Boolean).map((line) => line.split("\t"));
  const byPort = rows.find(([, ports]) => ports?.includes(`:${port}->`));
  const byCompose = rows.find(([, , service]) => service === "ai-for-alexa");
  return (byPort ?? byCompose)?.[0] ?? null;
}

/** Só o servidor desta máquina pode ter a senha trocada pelo Docker local. */
export function isLocal(server: string): boolean {
  return ["127.0.0.1", "localhost", "[::1]"].includes(new URL(server).hostname);
}

export async function setPassword(server: string, password: string): Promise<string> {
  if (!isLocal(server)) throw new Error("localOnly");
  const format = '{{.Names}}\t{{.Ports}}\t{{.Label "com.docker.compose.service"}}';
  const name = pickContainer(await run(["ps", "--format", format]), new URL(server).port || "80");
  if (!name) throw new Error("noContainer");
  // A senha vai pela entrada padrão, nunca nos argumentos do processo.
  return run(["exec", "-i", name, "python", "-m", "app.cli", "senha"], `${password}\n`);
}

/** O Home Assistant instalado pelo app; senão, o único que estiver rodando. */
export function pickHomeAssistant(list: string): string | null {
  const rows = list.split("\n").map((line) => line.split("\t"))
    .filter(([, image]) => image?.includes("home-assistant/home-assistant"));
  const ours = rows.find(([, , project]) => project === "ai-for-alexa-desktop");
  return (ours ?? (rows.length === 1 ? rows[0] : undefined))?.[0] ?? null;
}

/** Usuários listados por `hass --script auth list`, que termina com "Total users: N". */
export function parseUsers(output: string): string[] {
  const lines = output.split("\n").map((line) => line.trim()).filter(Boolean);
  const total = lines.findIndex((line) => line.startsWith("Total users:"));
  if (total < 0) return [];
  return lines.slice(total - Number(lines[total].split(":")[1]), total);
}

const AUTH = "hass --script auth -c /config";

/** Troca a senha no Home Assistant local e o reinicia. Devolve o usuário alterado. */
export async function setHaPassword(username: string, password: string): Promise<string> {
  const format = '{{.Names}}\t{{.Image}}\t{{.Label "com.docker.compose.project"}}';
  const name = pickHomeAssistant(await run(["ps", "--format", format]));
  if (!name) throw new Error("noHa");
  let user = username.trim();
  if (!user) {
    const users = parseUsers(await run(["exec", name, "sh", "-c", `${AUTH} list`]));
    if (users.length !== 1) throw new Error("haUserNeeded");
    user = users[0];
  }
  // A senha vai pela entrada padrão, fora dos argumentos visíveis nesta máquina.
  const script = `IFS= read -r p; exec ${AUTH} change_password "$0" "$p"`;
  const output = await run(["exec", "-i", name, "sh", "-c", script, user], `${password}\n`);
  if (!output.includes("Password changed")) throw new Error("haNoUser");
  await run(["restart", name], undefined, 120000);
  return user;
}
