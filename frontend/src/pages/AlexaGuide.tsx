import { useQuery } from "@tanstack/react-query";
import { ArrowUpRight, Copy as CopyIcon } from "lucide-react";
import { useState, type ReactNode } from "react";
import model from "../../../alexa/interaction-model.pt-BR.json";
import { api } from "../api/client";
import { CONSOLE, Go, Screen } from "../components/Amazon";
import { Button } from "../components/ui";
import { useT } from "../i18n";


// Valores que a pessoa escolhe no console da Amazon (ficam em inglês, como lá).
const SKILL = [
  ["name", "Jarvis Casa"], ["language", "Portuguese (BR)"], ["experience", "Other"],
  ["model", "Custom"], ["hosting", "Provision your own"], ["template", "Start from Scratch"],
] as const;

function Copy({ text, label }: { text: string; label?: string }) {
  const t = useT();
  const [state, setState] = useState<"idle" | "done" | "manual">("idle");
  // Sem HTTPS (painel aberto pela rede local) o navegador não libera a área de transferência.
  const copy = () =>
    (navigator.clipboard?.writeText(text) ?? Promise.reject()).then(() => setState("done"), () => setState("manual"));
  return (
    <div className="space-y-2">
      <Button variant="ghost" onClick={() => void copy()}>
        <CopyIcon className="size-4" aria-hidden />{state === "done" ? t("guide.copied") : (label ?? t("guide.copy"))}
      </Button>
      {state === "manual" && (
        <textarea readOnly rows={6} value={text} onFocus={(e) => e.target.select()}
          className="w-full rounded-[14px] border border-line-input bg-surface p-3 font-mono text-xs" />
      )}
    </div>
  );
}

function Step({ n, children }: { n: number; children: ReactNode }) {
  const t = useT();
  return (
    <li className="grid grid-cols-[40px_minmax(0,1fr)] border-t border-divider py-7 last:border-b sm:grid-cols-[56px_minmax(0,1fr)]">
      <span className="pt-1 font-mono text-sm text-faint" aria-hidden>{String(n).padStart(2, "0")}</span>
      <div className="min-w-0 space-y-3">
        <h3 className="text-lg leading-[26px] font-semibold tracking-[-0.01em]">{t(`guide.step${n}.title`)}</h3>
        {children}
      </div>
    </li>
  );
}

export default function AlexaGuide() {
  const t = useT();
  const settings = useQuery({ queryKey: ["settings"], queryFn: () => api<{ alexa_public_url: string }>("/api/settings") });
  const base = settings.data?.alexa_public_url.trim().replace(/\/+$/, "").replace(/\/alexa$/, "");
  const endpoint = base ? `${base}/alexa` : "";
  const text = (n: number) => <p className="text-[15px] leading-[23px] whitespace-pre-line text-ink-2">{t(`guide.step${n}.text`)}</p>;

  return (
    <div className="space-y-8">
      <div className="flex flex-wrap items-end justify-between gap-6">
        <div className="max-w-[560px] space-y-3">
          <p className="label">{t("guide.kicker")}</p>
          <h2 className="text-3xl leading-9 font-semibold tracking-[-0.03em] sm:text-4xl sm:leading-[42px]">{t("guide.title")}</h2>
          <p className="text-[15px] leading-[23px] text-muted-2">{t("guide.intro")}</p>
        </div>
        <a href={CONSOLE} target="_blank" rel="noreferrer"
          className="inline-flex h-11 items-center gap-2 rounded-full bg-ink px-5 text-sm font-medium text-surface hover:opacity-85">
          {t("guide.console")}<ArrowUpRight className="size-3.5" aria-hidden />
        </a>
      </div>

      <ol>
        <Step n={1}>
          <Go path={["Alexa Skills", "Create Skill"]} />
          {text(1)}
          <dl className="grid grid-cols-2 gap-px overflow-hidden rounded-[14px] border border-line bg-line sm:grid-cols-3">
            {SKILL.map(([key, value]) => (
              <div key={key} className="bg-surface px-4 py-3">
                <dt className="text-xs text-muted">{t(`guide.kv.${key}`)}</dt>
                <dd className="mt-1 font-mono text-[13px] break-words">{value}</dd>
              </div>
            ))}
          </dl>
          <Screen shot="create" />
        </Step>
        <Step n={2}>
          <Go path={["Jarvis Casa", "Build", "Interaction Model", "JSON Editor"]} />
          {text(2)}
          <Copy text={JSON.stringify(model, null, 2)} />
          <Screen shot="json" />
        </Step>
        <Step n={3}>
          <Go path={["Jarvis Casa", "Build", "Endpoint"]} />
          {text(3)}
          {endpoint ? (
            <>
              <code className="block rounded-lg bg-soft px-3 py-2 font-mono text-[13px] break-all">{endpoint}</code>
              <Copy text={endpoint} />
            </>
          ) : (
            <div className="flex flex-wrap items-center gap-x-3 gap-y-1 rounded-[14px] border border-dashed border-line-input px-4 py-2">
              <span className="size-2 shrink-0 rounded-full bg-warning" aria-hidden />
              <p className="min-w-0 flex-1 py-2 text-sm">{t("guide.noUrl")}</p>
              <a href="#settings/alexa" className="link flex min-h-11 items-center text-sm font-medium">{t("guide.fill")} →</a>
            </div>
          )}
          <Screen shot="endpoint" address={endpoint || undefined} />
        </Step>
        <Step n={4}>
          <Go path={["Alexa Skills", "Jarvis Casa", "Copy Skill ID"]} />
          {text(4)}
          <Screen shot="skillId" />
          <a href="#settings/alexa"
            className="inline-flex h-11 items-center rounded-full border border-line-input bg-surface px-[18px] text-sm font-medium hover:border-ink">
            {t("guide.openSettings")}
          </a>
        </Step>
        <Step n={5}>
          <Go path={["Jarvis Casa", "Test"]} />
          {text(5)}
          <Screen shot="test" />
        </Step>
      </ol>

      <details>
        <summary className="flex min-h-11 items-center text-sm font-medium">{t("guide.step6.title")}</summary>
        <p className="text-[15px] leading-[23px] whitespace-pre-line text-ink-2">{t("guide.step6.text")}</p>
      </details>
    </div>
  );
}
