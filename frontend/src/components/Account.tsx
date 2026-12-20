import { useQuery } from "@tanstack/react-query";
import { useState } from "react";
import { api } from "../api/client";
import { useT } from "../i18n";
import HaAccount from "./HaAccount";
import { Button, ErrorText, Input, Section } from "./ui";

function PanelPassword() {
  const t = useT();
  const [current, setCurrent] = useState("");
  const [next, setNext] = useState("");
  const [again, setAgain] = useState("");
  const [message, setMessage] = useState<unknown>(null);
  const [busy, setBusy] = useState(false);
  const mismatch = next !== again || next.length < 8;

  async function save() {
    setBusy(true);
    setMessage(null);
    try {
      await api("/api/auth/password", { body: { current, new: next } });
      setCurrent("");
      setNext("");
      setAgain("");
      setMessage(t("common.saved"));
    } catch (e) {
      setMessage(e);
    } finally {
      setBusy(false);
    }
  }

  return (
    <Section title={t("account.panel")} hint={t("account.panelHint")}>
      <form className="space-y-2" onSubmit={(e) => { e.preventDefault(); void save(); }}>
        <Input label={t("account.current")} type="password" autoComplete="current-password" value={current} onChange={(e) => setCurrent(e.target.value)} />
        <Input label={t("account.new")} type="password" autoComplete="new-password" value={next} onChange={(e) => setNext(e.target.value)} />
        <Input label={t("setup.password2")} type="password" autoComplete="new-password" value={again} onChange={(e) => setAgain(e.target.value)} />
        <div className="flex flex-wrap items-center gap-3">
          <Button type="submit" disabled={busy || !current || mismatch}>{t("account.change")}</Button>
          {next && mismatch && <span className="text-sm text-muted">{t("setup.mismatch")}</span>}
          {typeof message === "string" ? <span className="text-sm text-success">{message}</span> : <ErrorText error={message} />}
        </div>
      </form>
    </Section>
  );
}

export default function Account() {
  const t = useT();
  const ha = useQuery({ queryKey: ["ha-account"], queryFn: () => api<{ username: string; password: string; ha_port: number }>("/api/ha/account") });
  return (
    <div className="sections">
      <PanelPassword />
      <Section title={t("account.ha")} hint={t(ha.data?.password ? "account.haHint" : "account.haNone")}>
        {ha.data?.password ? <HaAccount username={ha.data.username} password={ha.data.password} port={ha.data.ha_port} /> : null}
        <ErrorText error={ha.error} />
      </Section>
    </div>
  );
}
