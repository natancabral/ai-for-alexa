import { Lightbulb, Mic } from "lucide-react";
import AppIcon from "../components/AppIcon";
import LangFlags from "../components/LangFlags";
import { useState } from "react";
import { api } from "../api/client";
import { Button, Card, ErrorText, Input } from "../components/ui";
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
    <main className="grid min-h-dvh place-items-center p-4">
      <Card className="relative w-full max-w-sm overflow-hidden !p-0">
        {/* Círculos decorativos da capa. */}
        <div className="relative h-52" aria-hidden>
          <AppIcon className="absolute top-6 left-6 size-16" />
          <span className="absolute -top-10 -right-8 size-32 rounded-full bg-accent-soft" />
          <span className="hero absolute top-16 left-28 grid size-32 place-items-center rounded-full"><Mic className="size-10" /></span>
          <span className="absolute top-6 left-[13.5rem] grid size-16 place-items-center rounded-full bg-soft"><Lightbulb className="size-6" /></span>
          <span className="absolute top-32 -right-10 size-32 rounded-full bg-brand" />
        </div>
        <form onSubmit={submit} className="space-y-3 p-6">
          <p className="text-xs tracking-[0.25em] text-muted uppercase">AI for Alexa</p>
          <h1 className="pb-2 text-4xl leading-tight font-semibold tracking-tight whitespace-pre-line">{t("login.tagline")}</h1>
          <Input label={t("login.user")} autoComplete="username" value={username} onChange={(e) => setUsername(e.target.value)} />
          <Input label={t("login.password")} type="password" autoComplete="current-password" value={password} onChange={(e) => setPassword(e.target.value)} />
          <ErrorText error={error} />
          <Button type="submit" className="w-full !py-4">{t("login.submit")}</Button>
          <div className="flex justify-center pt-1"><LangFlags /></div>
        </form>
      </Card>
    </main>
  );
}
