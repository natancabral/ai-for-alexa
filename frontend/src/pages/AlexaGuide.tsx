import { useQuery } from "@tanstack/react-query";
import { useState, type ReactNode } from "react";
import model from "../../../alexa/interaction-model.pt-BR.json";
import { api } from "../api/client";
import { Button, Card } from "../components/ui";
import { useT } from "../i18n";

const CONSOLE = "https://developer.amazon.com/alexa/console/ask";

function Copy({ text }: { text: string }) {
  const t = useT();
  const [state, setState] = useState<"idle" | "done" | "manual">("idle");
  // Sem HTTPS (painel aberto pela rede local) o navegador não libera a área de transferência.
  const copy = () =>
    (navigator.clipboard?.writeText(text) ?? Promise.reject()).then(() => setState("done"), () => setState("manual"));
  return (
    <div className="space-y-2">
      <Button variant="ghost" onClick={() => void copy()}>{state === "done" ? t("guide.copied") : t("guide.copy")}</Button>
      {state === "manual" && (
        <textarea readOnly rows={6} value={text} onFocus={(e) => e.target.select()}
          className="w-full rounded-2xl bg-soft p-3 font-mono text-xs" />
      )}
    </div>
  );
}

function Step({ n, children }: { n: number; children?: ReactNode }) {
  const t = useT();
  return (
    <Card className="space-y-3 text-sm">
      <h2 className="flex items-center gap-3 text-base font-semibold">
        <span aria-hidden className="grid size-9 shrink-0 place-items-center rounded-full bg-brand text-sm text-white">{n}</span>
        {t(`guide.step${n}.title`)}
      </h2>
      <p className="whitespace-pre-line text-muted">{t(`guide.step${n}.text`)}</p>
      {children}
    </Card>
  );
}

export default function AlexaGuide({ onSettings }: { onSettings: () => void }) {
  const t = useT();
  const settings = useQuery({ queryKey: ["settings"], queryFn: () => api<{ alexa_public_url: string }>("/api/settings") });
  const base = settings.data?.alexa_public_url.trim().replace(/\/+$/, "").replace(/\/alexa$/, "");
  const endpoint = base ? `${base}/alexa` : "";
  return (
    <div className="mx-auto max-w-3xl space-y-3 px-4 py-3">
      <div className="hero rounded-3xl p-6">
        <h2 className="text-lg font-semibold">{t("guide.title")}</h2>
        <p className="mt-1 text-sm">{t("guide.intro")}</p>
      </div>
      <Step n={1}>
        <a className="text-brand underline" href={CONSOLE} target="_blank" rel="noreferrer">{CONSOLE}</a>
      </Step>
      <Step n={2}><Copy text={JSON.stringify(model, null, 2)} /></Step>
      <Step n={3}>
        {endpoint ? (
          <>
            <code className="block rounded-2xl bg-soft p-3 break-all">{endpoint}</code>
            <Copy text={endpoint} />
          </>
        ) : (
          <p className="text-amber-600">{t("guide.noUrl")}</p>
        )}
      </Step>
      <Step n={4}><Button variant="ghost" onClick={onSettings}>{t("guide.openSettings")}</Button></Step>
      <Step n={5} />
      <Step n={6} />
    </div>
  );
}
