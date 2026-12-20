import { useState } from "react";
import { useT } from "../i18n";
import { Button, Input } from "./ui";

/** "homeassistant" e "localhost" valem para o servidor; o navegador usa o endereço do painel. */
export function browserUrl(url: string, port = 8123): string {
  const internal = /^https?:\/\/(homeassistant|localhost|127\.0\.0\.1)([:/]|$)/.test(url);
  return internal ? `http://${window.location.hostname}:${port}` : url;
}

/** Conta que o app criou no Home Assistant, para a pessoa entrar lá quando quiser. */
export default function HaAccount({ username, password, port }: { username: string; password: string; port?: number }) {
  const t = useT();
  const [show, setShow] = useState(false);
  const [copied, setCopied] = useState(false);
  const address = browserUrl("http://homeassistant", port);
  return (
    <div className="space-y-2">
      <Input label={t("ha.user")} value={username} readOnly />
      <Input label={t("ha.password")} type={show ? "text" : "password"} value={password} readOnly />
      <div className="flex flex-wrap items-center gap-2">
        <Button variant="ghost" onClick={() => setShow(!show)}>{t(show ? "account.hide" : "account.show")}</Button>
        <Button variant="ghost" onClick={() => void navigator.clipboard?.writeText(password).then(() => setCopied(true))}>
          {t(copied ? "common.copied" : "account.copy")}
        </Button>
        <a className="link text-sm" href={address} target="_blank" rel="noreferrer">{t("account.open")} ↗</a>
      </div>
    </div>
  );
}
