import { useState, type ReactNode } from "react";
import model from "../../../alexa/interaction-model.pt-BR.json";
import { api } from "../api/client";
import { useT } from "../i18n";
import { Go, Screen } from "./Amazon";
import { Button, ErrorText, Input } from "./ui";

const TOTAL = 4;

function Copy({ text, label }: { text: string; label: string }) {
  const t = useT();
  const [done, setDone] = useState(false);
  return (
    <Button variant="ghost" onClick={() => void navigator.clipboard?.writeText(text).then(() => setDone(true))}>
      {done ? `✓ ${t("common.copied")}` : label}
    </Button>
  );
}

/** Barra de passos: mostra onde a pessoa está e deixa voltar tocando no número. */
function Steps({ step, reachable, onStep }: { step: number; reachable: boolean; onStep: (n: number) => void }) {
  const t = useT();
  return (
    <ol className="flex items-start">
      {Array.from({ length: TOTAL }, (_, i) => i + 1).map((n) => (
        <li key={n} className="relative flex min-w-0 flex-1 flex-col items-center">
          {n > 1 && <span aria-hidden className={`absolute top-[15px] right-1/2 left-[-50%] h-0.5 ${n <= step ? "bg-ink" : "bg-line"}`} />}
          <button type="button" aria-current={n === step ? "step" : undefined} aria-label={t(`al.t${n}`)}
            disabled={n > 1 && !reachable} onClick={() => onStep(n)}
            className={`relative z-10 grid size-8 place-items-center rounded-full border-2 font-mono text-sm ${n <= step ? "border-ink bg-ink text-surface" : "border-line bg-surface text-muted"}`}>
            {n < step ? "✓" : n}
          </button>
          <span className={`mt-1 px-1 text-center text-xs ${n === step ? "font-semibold" : "text-muted"}`}>{t(`al.short${n}`)}</span>
        </li>
      ))}
    </ol>
  );
}

/** Uma coisa para fazer, com o desenho de onde ela fica. */
function Todo({ children }: { children: ReactNode }) {
  return <ol className="list-decimal space-y-5 pl-5 text-base [&>li]:space-y-2">{children}</ol>;
}

/** Um passo por vez, com um botão grande em cada um. */
export default function AlexaSetup({ publicUrl, skillId, onSkillId, onPublicUrl, onTunnel, onBack, onFinish, finishing }: {
  publicUrl: string;
  skillId: string;
  onSkillId: (value: string) => void;
  onPublicUrl: (value: string) => void;
  /** O servidor já gravou o endereço. */
  onTunnel: (value: string) => void;
  /** No assistente, os botões daqui também saem deste passo dele. */
  onBack?: () => void;
  onFinish?: () => void;
  finishing?: boolean;
}) {
  const t = useT();
  const [step, setStep] = useState(1);
  const [token, setToken] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  const base = publicUrl.trim().replace(/\/+$/, "").replace(/\/alexa$/, "");
  const endpoint = base ? `${base}/alexa` : "";

  async function enable() {
    setBusy(true);
    setError("");
    try {
      const result = await api<{ ok: boolean; url?: string; message?: string }>("/api/alexa/tunnel", { body: { token } });
      if (!result.ok) return setError(result.message ?? "");
      setToken("");
      if (result.url) onTunnel(result.url);
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="space-y-4">
      <Steps step={step} reachable={Boolean(endpoint)} onStep={setStep} />
      <h3 className="text-lg font-semibold">{t(`al.t${step}`)}</h3>

      {step === 1 && (<>
        <p>{t("al.p1")}</p>
        {endpoint && <p role="status" className="text-lg font-semibold text-success">✓ {t("al.on")}</p>}
        <Button {...(endpoint ? { variant: "ghost" as const } : {})} className="w-full" onClick={() => void enable()} disabled={busy}>
          {t(busy ? "al.turningOn" : endpoint ? "al.again" : "al.turnOn")}
        </Button>
        {error && <ErrorText error={new Error(error)} />}
        <details>
          <summary className="cursor-pointer text-sm text-muted">{t("al.own")}</summary>
          <div className="mt-2 space-y-2">
            <Input label={t("alexa.tunnel")} type="password" autoComplete="off" value={token} onChange={(e) => setToken(e.target.value)} />
            <Input label={t("alexa.publicUrl")} value={publicUrl} onChange={(e) => onPublicUrl(e.target.value)} />
          </div>
        </details>
      </>)}

      {step === 2 && (<>
        <Go path={["Alexa Skills", "Create Skill"]} />
        <Todo>
          <li><p>{t("al.s2a")}</p><Screen shot="create" /></li>
          <li><p>{t("al.s2b")}</p><Screen shot="options" /></li>
          <li>
            <p>{t("al.s2d")}</p>
            <Copy text={JSON.stringify(model, null, 2)} label={t("al.copyModel")} />
            <p className="text-sm">{t("al.path")} <code>Build → Interaction Model → JSON Editor</code></p>
            <Screen shot="json" />
          </li>
          <li><p>{t("al.s2e")}</p></li>
        </Todo>
      </>)}

      {step === 3 && (endpoint ? (<>
        <Go path={["Jarvis Casa", "Build", "Endpoint"]} />
        <Todo>
          <li>
            <p>{t("al.s3a")}</p>
            <code className="block break-all rounded bg-soft p-3">{endpoint}</code>
            <Copy key={endpoint} text={endpoint} label={t("al.copyAddress")} />
          </li>
          <li><p>{t("al.s3b")}</p><p>{t("al.s3c")}</p><p>{t("al.s3d")}</p><Screen shot="endpoint" address={endpoint} /></li>
        </Todo>
        <p className="text-sm text-muted">{t("al.changes")}</p>
      </>) : <p className="text-warning">{t("al.first")}</p>)}

      {step === 4 && (<>
        <Go path={["Alexa Skills", "Jarvis Casa", "Copy Skill ID"]} />
        <Todo>
          <li><p>{t("al.s4a")}</p><Screen shot="skillId" /></li>
          <li>
            <p>{t("al.s4b")}</p>
            <Input label={t("alexa.skillId")} placeholder="amzn1.ask.skill…" value={skillId} onChange={(e) => onSkillId(e.target.value)} />
          </li>
          <li>
            <p>{t("al.s4c")}</p>
            <p className="text-sm">{t("al.path")} <code>Jarvis Casa → Test</code></p>
            <Screen shot="test" />
          </li>
        </Todo>
        {skillId.trim() && <p className="text-success">✓ {t("al.done")}</p>}
      </>)}

      <div className="flex justify-between gap-2 border-t border-line pt-4">
        {step > 1 || onBack
          ? <Button variant="ghost" onClick={() => (step > 1 ? setStep(step - 1) : onBack?.())}>{t("common.back")}</Button>
          : <span />}
        {step < TOTAL && <Button disabled={!endpoint} onClick={() => setStep(step + 1)}>{t("al.did")} →</Button>}
        {step === TOTAL && onFinish && <Button disabled={finishing} onClick={onFinish}>{t(finishing ? "common.loading" : "al.finish")}</Button>}
      </div>
    </div>
  );
}
