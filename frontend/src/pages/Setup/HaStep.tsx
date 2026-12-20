import { useEffect, useState, type ReactNode } from "react";
import { api } from "../../api/client";
import { Button, Input } from "../../components/ui";
import { useT } from "../../i18n";

interface Props {
  url: string;
  token: string;
  candidates: string[] | null;
  result: { entities: unknown[]; areas: string[] } | null;
  busy: "search" | "test" | null;
  onUrl: (url: string) => void;
  onToken: (token: string) => void;
  onSearch: () => void;
  onTest: () => void;
  onLogin: (username: string, password: string) => void;
}

function Part({ n, title, children }: { n: number; title: string; children: ReactNode }) {
  return (
    <section className="space-y-2 border-t border-line pt-4">
      <h3 className="flex items-center gap-2 text-sm font-semibold">
        <span aria-hidden className="grid size-6 place-items-center rounded-full bg-ink font-mono text-xs text-surface">{n}</span>
        {title}
      </h3>
      {children}
    </section>
  );
}

const hint = "text-sm text-muted";

export default function HaStep({ url, token, candidates, result, busy, onUrl, onToken, onSearch, onTest, onLogin }: Props) {
  const t = useT();
  // O endereço que o navegador usa pode ser diferente do que o servidor usa (Docker).
  const browser = `http://${window.location.hostname}:8123`;
  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");
  const [again, setAgain] = useState("");
  // true: o Home Assistant ainda não tem conta; null: endereço sem resposta.
  const [isNew, setNew] = useState<boolean | null>(null);

  useEffect(() => {
    let current = true;
    setNew(null);
    const timer = setTimeout(() => {
      void api<{ new: boolean | null }>("/setup/ha/account", { body: { url } })
        .then((r) => current && setNew(r.new))
        .catch(() => undefined);
    }, 500);
    return () => { current = false; clearTimeout(timer); };
  }, [url, result]);

  const mismatch = isNew === true && (password !== again || password.length < 8);
  return (<>
    <h2 className="font-semibold">{t("ha.title")}</h2>
    <p className={hint}>{t("ha.what")}</p>
    <p className="rounded-[14px] bg-soft p-3 text-center text-sm ">{t("ha.flow")}</p>
    <p className={hint}>{t("ha.fresh")}</p>

    <Part n={1} title={t("ha.addressTitle")}>
      <Input label={t("ha.url")} value={url} onChange={(e) => onUrl(e.target.value)} />
      <div className="flex flex-wrap items-center gap-2">
        <Button variant="ghost" disabled={busy !== null} onClick={onSearch}>
          {t(busy === "search" ? "ha.searching" : "ha.search")}
        </Button>
        <span className={hint}>{t("ha.searchHint")}</span>
      </div>
      {candidates?.length === 0 && <p className="text-sm text-warning">{t("ha.none")}</p>}
      {candidates?.map((c) => (
        <div key={c} className="flex flex-wrap items-center gap-2 text-sm">
          <span>{t("ha.found")}</span>
          <code>{c}</code>
          {c === url
            ? <span className="text-success">✓ {t("ha.inUse")}</span>
            : <Button variant="ghost" onClick={() => onUrl(c)}>{t("ha.use")}</Button>}
        </div>
      ))}
    </Part>

    <Part n={2} title={t(isNew ? "ha.createTitle" : "ha.loginTitle")}>
      <p className={hint}>{t(isNew ? "ha.createWhat" : "ha.loginWhat")}</p>
      <form className="space-y-2" onSubmit={(e) => { e.preventDefault(); onLogin(username.trim(), password); }}>
        <Input label={t("ha.user")} autoComplete="off" value={username} onChange={(e) => setUsername(e.target.value)} />
        <Input label={t("ha.password")} type="password" autoComplete="off" value={password} onChange={(e) => setPassword(e.target.value)} />
        {isNew && <Input label={t("ha.password2")} type="password" autoComplete="off" value={again} onChange={(e) => setAgain(e.target.value)} />}
        <div className="flex flex-wrap items-center gap-2">
          <Button type="submit" disabled={busy !== null || !username.trim() || !password || mismatch}>
            {t(busy === "test" ? "ha.testing" : isNew ? "ha.createButton" : "ha.loginButton")}
          </Button>
          {isNew && mismatch && <span className={hint}>{t("setup.mismatch")}</span>}
        </div>
      </form>
      {!isNew && <p className={hint}>{t("ha.forgot")}</p>}
      {result && <p role="status" className="text-sm text-success">{t("ha.ok", { devices: result.entities.length, areas: result.areas.length })}</p>}
      {!isNew && (
        <details className="space-y-2">
          <summary className="cursor-pointer text-sm font-medium">{t("ha.manual")}</summary>
          <p className={hint}>{t("ha.tokenWhat")}</p>
          <ol className="list-decimal space-y-1 pl-5 text-sm">
            <li>{t("ha.token1", { address: browser })}</li>
            <li>{t("ha.token2")}</li>
            <li>{t("ha.token3")}</li>
          </ol>
          <Input label={t("ha.token")} type="password" autoComplete="off" value={token} onChange={(e) => onToken(e.target.value)} />
          <p className={hint}>{t("ha.testWhat")}</p>
          <Button variant="ghost" disabled={busy !== null || !token} onClick={onTest}>
            {t(busy === "test" ? "ha.testing" : "ha.test")}
          </Button>
        </details>
      )}
    </Part>
  </>);
}
