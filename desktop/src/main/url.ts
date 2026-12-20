export const DEFAULT_URL = "http://127.0.0.1:9979";

/** Endereço digitado pela pessoa -> origem http(s), ou null se não servir. */
export function normalizeUrl(text: unknown): string | null {
  const value = String(text ?? "").trim();
  if (!value) return null;
  try {
    const url = new URL(value.includes("://") ? value : `http://${value}`);
    const ok = (url.protocol === "http:" || url.protocol === "https:") && !url.username && !url.password;
    return ok ? url.origin : null;
  } catch {
    return null;
  }
}

/** Só o servidor configurado pode ser carregado na janela. */
export function sameOrigin(target: string, server: string): boolean {
  try {
    return new URL(target).origin === server;
  } catch {
    return false;
  }
}

/** Outro serviço pode estar na mesma porta: só abre o que responder como o AI for Alexa. */
type HealthRequest = (url: string, init?: RequestInit) => Promise<Pick<Response, "ok" | "json">>;

export async function isOurServer(server: string, request: HealthRequest = fetch): Promise<boolean> {
  try {
    const response = await request(`${server}/api/health`, { signal: AbortSignal.timeout(4000) });
    const body = (await response.json()) as Record<string, unknown>;
    return response.ok && typeof body.setup_completed === "boolean" && "llm" in body;
  } catch {
    return false;
  }
}
