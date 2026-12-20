import { useCallback, useEffect, useRef, useState } from "react";
import { api } from "../../api/client";
import HaAccount, { browserUrl } from "../../components/HaAccount";
import { Button, ErrorText, Input } from "../../components/ui";
import { useT } from "../../i18n";
import type { Entity } from "../../types";

export interface HAResult {
  ok: boolean;
  message?: string;
  entities: Entity[];
  areas: string[];
  url?: string;
  ha_port?: number;
  /** Só vem quando a conta foi criada pelo app. */
  username?: string;
  password?: string;
  /** O Home Assistant já tem uma conta que o app não conhece. */
  login?: boolean;
}

/** searching: procurando e conectando; login: só usuário e senha; address: não encontrou. */
type Phase = "searching" | "login" | "address" | "done";

// O Home Assistant recém-instalado demora a responder.
const ATTEMPTS = 3;
const WAIT_MS = 5000;

export default function HaStep({ result, onConnected }: {
  result: HAResult | null;
  onConnected: (url: string, result: HAResult | null) => void;
}) {
  const t = useT();
  const [phase, setPhase] = useState<Phase>(result ? "done" : "searching");
  const [url, setUrl] = useState(result?.url ?? "http://localhost:8123");
  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");
  const [token, setToken] = useState("");
  const [busy, setBusy] = useState(false);
  const [port, setPort] = useState(result?.ha_port);
  const [error, setError] = useState<unknown>(null);
  const started = useRef(false);

  const finish = useCallback((address: string, value: HAResult) => {
    setUrl(address);
    setPhase("done");
    onConnected(address, value);
  }, [onConnected]);

  const connect = useCallback(async (address: string) => {
    const value = await api<HAResult>("/setup/ha/connect", { body: { url: address } });
    const found = value.url ?? address;
    setUrl(found);
    setPort(value.ha_port);
    if (value.ok) return finish(found, value);
    setPhase(value.login ? "login" : "address");
    if (value.message) setError(new Error(value.message));
  }, [finish]);

  const search = useCallback(async () => {
    setPhase("searching");
    setError(null);
    try {
      for (let attempt = 1; attempt <= ATTEMPTS; attempt++) {
        const [found] = await api<string[]>("/setup/ha/discover");
        if (found) return await connect(found);
        if (attempt < ATTEMPTS) await new Promise((done) => setTimeout(done, WAIT_MS));
      }
      setPhase("address");
    } catch (e) {
      setError(e);
      setPhase("address");
    }
  }, [connect]);

  useEffect(() => {
    if (result || started.current) return;
    started.current = true;
    void search();
  }, [result, search]);

  async function run(action: () => Promise<void>) {
    setBusy(true);
    setError(null);
    try {
      await action();
    } catch (e) {
      setError(e);
    } finally {
      setBusy(false);
    }
  }

  const submit = (path: string, body: object) => void run(async () => {
    const value = await api<HAResult>(path, { body });
    if (!value.ok) throw new Error(value.message);
    finish(value.url ?? url, value);
  });

  const change = () => { onConnected(url, null); setError(null); setPhase("address"); };
  const browser = browserUrl(url, port);

  return (<>
    <h2 className="font-semibold">{t("ha.title")}</h2>
    <p className="text-sm text-muted">{t("ha.what")}</p>

    {phase === "searching" && <p role="status" className="animate-pulse text-sm">{t("ha.auto")}</p>}

    {phase === "address" && (
      <form className="space-y-2" onSubmit={(e) => { e.preventDefault(); void run(() => connect(url)); }}>
        <p className="text-sm text-warning">{t("ha.none")}</p>
        <Input label={t("ha.url")} value={url} onChange={(e) => setUrl(e.target.value)} />
        <div className="flex flex-wrap gap-2">
          <Button type="submit" disabled={busy || !url.trim()}>{t(busy ? "ha.testing" : "ha.connect")}</Button>
          <Button type="button" variant="ghost" disabled={busy} onClick={() => void search()}>{t("ha.search")}</Button>
        </div>
      </form>
    )}

    {phase === "login" && (
      <div className="space-y-3">
        <p className="text-sm">{t("ha.foundAt")} <a className="link break-all" href={browser} target="_blank" rel="noreferrer">{browser} ↗</a></p>
        <form className="space-y-2" onSubmit={(e) => { e.preventDefault(); submit("/setup/ha/login", { url, username: username.trim(), password }); }}>
          <p className="text-sm text-muted">{t("ha.loginWhat")}</p>
          <Input label={t("ha.user")} autoComplete="off" value={username} onChange={(e) => setUsername(e.target.value)} />
          <Input label={t("ha.password")} type="password" autoComplete="off" value={password} onChange={(e) => setPassword(e.target.value)} />
          <Button type="submit" disabled={busy || !username.trim() || !password}>{t(busy ? "ha.testing" : "ha.loginButton")}</Button>
          <p className="text-sm text-muted">{t("ha.forgot")}</p>
        </form>
        <details className="space-y-2">
          <summary className="cursor-pointer text-sm font-medium">{t("ha.manual")}</summary>
          <p className="text-sm text-muted">{t("ha.tokenWhat")}</p>
          <ol className="list-decimal space-y-1 pl-5 text-sm">
            <li>{t("ha.token1", { address: browser })}</li>
            <li>{t("ha.token2")}</li>
            <li>{t("ha.token3")}</li>
          </ol>
          <Input label={t("ha.token")} type="password" autoComplete="off" value={token} onChange={(e) => setToken(e.target.value)} />
          <Button variant="ghost" disabled={busy || !token} onClick={() => submit("/setup/ha/test", { url, token })}>{t(busy ? "ha.testing" : "ha.test")}</Button>
        </details>
        <button type="button" className="link text-sm" onClick={change}>{t("ha.other")}</button>
      </div>
    )}

    {phase === "done" && result && (
      <div className="space-y-3">
        <p role="status" className="text-sm text-success">{t("ha.ok", { devices: result.entities.length, areas: result.areas.length })}</p>
        {result.password && (<>
          <p className="text-sm text-muted">{t("ha.created")}</p>
          <HaAccount username={result.username ?? ""} password={result.password} port={port} />
        </>)}
        <button type="button" className="link text-sm" onClick={change}>{t("ha.other")}</button>
      </div>
    )}
    <ErrorText error={error} />
  </>);
}
