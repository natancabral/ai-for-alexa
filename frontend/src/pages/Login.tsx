import AppIcon from "../components/AppIcon";
import LangFlags from "../components/LangFlags";
import { useState } from "react";
import { api } from "../api/client";
import { Button, ErrorText, Input } from "../components/ui";
import { useT } from "../i18n";

export default function Login({ onDone }: { onDone: () => void }) {
  const t = useT();
  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState<unknown>(null);

  function submit(event: React.FormEvent) {
    event.preventDefault();
    api("/api/auth/login", { body: { username, password } }).then(onDone, setError);
  }

  return (
    <main className="grid min-h-dvh place-items-center p-6">
      <form onSubmit={submit} className="w-full max-w-sm space-y-4">
        <div className="flex items-center justify-between pb-6">
          <AppIcon />
          <LangFlags />
        </div>
        <p className="label">AI for Alexa</p>
        <h1 className="pb-4 text-[44px] leading-[50px] font-semibold tracking-[-0.035em] whitespace-pre-line">{t("login.tagline")}</h1>
        <Input label={t("login.user")} autoComplete="username" value={username} onChange={(e) => setUsername(e.target.value)} />
        <Input label={t("login.password")} type="password" autoComplete="current-password" value={password} onChange={(e) => setPassword(e.target.value)} />
        <ErrorText error={error} />
        <Button type="submit" className="min-h-12 w-full">{t("login.submit")}</Button>
      </form>
    </main>
  );
}
