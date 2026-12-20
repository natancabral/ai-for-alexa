import { useState } from "react";
import model from "../../../../alexa/interaction-model.pt-BR.json";
import { api } from "../../api/client";
import ExposureForm, { DOMAINS, type Exposure } from "../../components/ExposureForm";
import { previewModels, ProviderForm, RoutingForm, type ProviderDraft } from "../../components/LlmConfig";
import VoiceForm, { type Device, type Voice } from "../../components/VoiceForm";
import { Button, Card, Check, ErrorText, Input, Select } from "../../components/ui";
import AppIcon from "../../components/AppIcon";
import LangFlags from "../../components/LangFlags";
import SkillIdHelp from "../../components/SkillIdHelp";
import { useLang, useT } from "../../i18n";
import HaStep from "./HaStep";
import type { Entity, Lang, Preset, Provider, Routing, SetupStatus, Slot } from "../../types";

interface HAResult { ok: boolean; message?: string; entities: Entity[]; areas: string[] }
interface Alexa {
  alexa_enabled: boolean;
  alexa_skill_id: string;
  alexa_public_url: string;
  cloudflare_tunnel_token: string;
}

export default function Setup({ status, onDone }: { status: SetupStatus; onDone: () => void }) {
  const t = useT();
  const { lang } = useLang();
  // Idioma das respostas da IA e da Alexa; acompanha a bandeira até a pessoa escolher outro.
  const [chosen, setAiLang] = useState<Lang | null>(null);
  const aiLang: Lang = chosen ?? (lang === "pt-BR" ? "pt-BR" : "en");
  const [step, setStep] = useState(status.steps.admin ? 2 : 0);
  const [error, setError] = useState<unknown>(null);
  const [busy, setBusy] = useState(false);

  const [username, setUsername] = useState("admin");
  const [password, setPassword] = useState("");
  const [password2, setPassword2] = useState("");

  const [url, setUrl] = useState("http://localhost:8123");
  const [token, setToken] = useState(status.steps.ha ? "••••" : "");
  const [candidates, setCandidates] = useState<string[] | null>(null);
  const [ha, setHa] = useState<HAResult | null>(null);
  const [haBusy, setHaBusy] = useState<"search" | "test" | null>(null);

  const [presets, setPresets] = useState<Preset[]>([]);
  const [providers, setProviders] = useState<Provider[]>([]);
  const [models, setModels] = useState<Slot[]>([]);
  const [routing, setRouting] = useState<Routing>({ main: null, fast: null, fallback: [] });

  const [exposure, setExposure] = useState<Exposure>({
    exposed_domains: DOMAINS.slice(0, 10),
    confirm_domains: ["lock", "alarm_control_panel", "cover"],
    blocked_entities: [],
  });
  const [voice, setVoice] = useState<Voice>({ voice_enabled: false, wakeword_model: "hey_jarvis", audio_input_device: "", audio_output_device: "" });
  const [audio, setAudio] = useState<{ available: boolean; message: string; inputs: Device[]; outputs: Device[] } | null>(null);
  const [voiceMessage, setVoiceMessage] = useState("");
  const [alexa, setAlexa] = useState<Alexa>({ alexa_enabled: false, alexa_skill_id: "", alexa_public_url: "", cloudflare_tunnel_token: "" });
  const [copied, setCopied] = useState(false);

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

  const go = (next: number) =>
    void run(async () => {
      if (next === 3) setPresets(await api<Preset[]>("/setup/presets"));
      if (next === 5) setAudio(await api("/setup/audio/devices"));
      setStep(next);
    });

  const createAdmin = () => void run(async () => {
    if (password !== password2 || password.length < 8) throw new Error(t("setup.mismatch"));
    await api("/setup/admin", { body: { username, password, language: aiLang } });
    setStep(2);
  });

  const haAction = (kind: "search" | "test", action: () => Promise<void>) => {
    setHaBusy(kind);
    void run(action).finally(() => setHaBusy(null));
  };

  const searchHa = () => haAction("search", async () => setCandidates(await api<string[]>("/setup/ha/discover")));

  const testHa = () => haAction("test", async () => {
    setHa(null);
    const result = await api<HAResult>("/setup/ha/test", { body: { url, token } });
    if (!result.ok) throw new Error(result.message);
    setHa(result);
  });

  const loginHa = (username: string, password: string) => haAction("test", async () => {
    setHa(null);
    const result = await api<HAResult>("/setup/ha/login", { body: { url, username, password } });
    if (!result.ok) throw new Error(result.message);
    // O token fica salvo no servidor e não volta para o navegador.
    setToken("••••");
    setHa(result);
  });

  async function addProvider(draft: ProviderDraft) {
    const result = await api<{ ok: boolean; message: string; provider: Provider }>("/setup/llm/test", { body: draft });
    if (!result.ok) throw new Error(result.message);
    const slot = { provider_id: result.provider.id, model: draft.model };
    setProviders((list) => [...list.filter((p) => p.id !== result.provider.id), result.provider]);
    setModels((list) => [...list, slot]);
    setRouting((r) => (r.main ? r : { ...r, main: slot }));
  }

  function download() {
    setVoiceMessage(t("common.loading"));
    const source = new EventSource(`/setup/models/download?wakeword=${voice.wakeword_model}`);
    source.onmessage = (event) => {
      const data = JSON.parse(event.data) as { file?: string; percent?: number; done?: boolean; error?: string };
      setVoiceMessage(data.done ? (data.error ?? "✓") : `${data.file}: ${data.percent}%`);
      if (data.done) source.close();
    };
    source.onerror = () => source.close();
  }

  const audioTest = (mode: "record" | "play") => void run(async () => {
    setVoiceMessage(t("common.loading"));
    const result = await api<{ ok: boolean; text: string }>("/setup/audio/test", {
      body: { mode, input_device: voice.audio_input_device, output_device: voice.audio_output_device },
    });
    setVoiceMessage(!result.ok ? result.text : mode === "record" ? t("voice.heard", { text: result.text }) : "✓");
  });

  const complete = () => void run(async () => {
    await api("/setup/complete", {
      body: { ha_url: url.replace(/\/$/, ""), ha_token: token, routing, ...exposure, ...voice, ...alexa },
    });
    setStep(7);
  });

  const nav = (next: () => void, disabled = false, back = true) => (
    <div className="flex justify-between pt-2">
      {back && step > 2 ? <Button variant="ghost" onClick={() => setStep(step - 1)}>{t("common.back")}</Button> : <span />}
      <Button disabled={busy || disabled} onClick={next}>{busy ? t("common.loading") : t("common.next")}</Button>
    </div>
  );

  // O token salvo no servidor não volta para o navegador.
  const haReady = Boolean(ha);

  return (
    <main className="mx-auto max-w-2xl space-y-4 p-4">
      <header>
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h1 className="flex items-center gap-3 text-xl font-semibold"><AppIcon className="size-10 shrink-0" />AI for Alexa — {t("setup.title")}</h1>
          <LangFlags />
        </div>
        <div role="progressbar" aria-valuenow={step + 1} aria-valuemin={0} aria-valuemax={8} className="mt-3 flex gap-1.5">
          {Array.from({ length: 8 }, (_, i) => <span key={i} className={`h-1.5 flex-1 rounded-full ${i <= step ? "bg-brand" : "bg-line"}`} />)}
        </div>
      </header>
      <Card className="space-y-4">
        {step === 0 && (<>
          <p>{t("setup.welcome")}</p>
          <Select label={t("setup.aiLanguage")} value={aiLang} onChange={(e) => setAiLang(e.target.value as Lang)}>
            <option value="pt-BR">Português (BR)</option>
            <option value="en">English</option>
          </Select>
          {nav(() => setStep(1), false, false)}
        </>)}

        {step === 1 && (<>
          <h2 className="font-semibold">{t("setup.admin")}</h2>
          <Input label={t("login.user")} autoComplete="username" value={username} onChange={(e) => setUsername(e.target.value)} />
          <Input label={t("login.password")} type="password" autoComplete="new-password" value={password} onChange={(e) => setPassword(e.target.value)} />
          <Input label={t("setup.password2")} type="password" autoComplete="new-password" value={password2} onChange={(e) => setPassword2(e.target.value)} />
          {nav(createAdmin, !password, false)}
        </>)}

        {step === 2 && (<>
          <HaStep url={url} token={token} candidates={candidates} result={ha} busy={haBusy}
            onUrl={(v) => { setUrl(v); setHa(null); }} onToken={(v) => { setToken(v); setHa(null); }}
            onSearch={searchHa} onTest={testHa} onLogin={loginHa} />
          {!haReady && <p className="text-right text-sm text-muted">{t("ha.needTest")}</p>}
          {nav(() => go(3), !haReady)}
        </>)}

        {step === 3 && (<>
          <h2 className="font-semibold">{t("llm.title")}</h2>
          <p className="text-sm text-muted">{t("llm.note")}</p>
          <ProviderForm presets={presets} loadModels={previewModels("/setup/llm/models")} onSubmit={addProvider} />
          {models.length > 0 && (<>
            <p className="text-sm text-emerald-600">{t("llm.added")}: {models.map((m) => m.model).join(", ")} ✓</p>
            <RoutingForm providers={providers} models={models} value={routing} onChange={setRouting} />
          </>)}
          {nav(() => go(4), !routing.main)}
        </>)}

        {step === 4 && (<>
          <h2 className="font-semibold">{t("exposure.title")}</h2>
          <ExposureForm entities={ha?.entities ?? []} value={exposure} onChange={setExposure} />
          {nav(() => go(5))}
        </>)}

        {step === 5 && (<>
          <h2 className="font-semibold">{t("voice.title")}</h2>
          {audio && !audio.available ? <p className="text-sm text-amber-600">{audio.message}</p> : (<>
            <VoiceForm value={voice} onChange={(v) => setVoice((old) => ({ ...old, ...v }))} inputs={audio?.inputs} outputs={audio?.outputs} />
            <div className="flex flex-wrap gap-2">
              <Button variant="ghost" onClick={download}>{t("voice.download")}</Button>
              <Button variant="ghost" onClick={() => audioTest("record")}>{t("voice.record")}</Button>
              <Button variant="ghost" onClick={() => audioTest("play")}>{t("voice.play")}</Button>
            </div>
            <p className="text-sm" aria-live="polite">{voiceMessage}</p>
          </>)}
          {nav(() => go(6))}
        </>)}

        {step === 6 && (<>
          <h2 className="font-semibold">{t("alexa.title")}</h2>
          <Check label={t("alexa.enable")} checked={alexa.alexa_enabled} onChange={(alexa_enabled) => setAlexa({ ...alexa, alexa_enabled })} />
          {alexa.alexa_enabled && (<>
            <ol className="list-decimal space-y-1 pl-5 text-sm">
              {[1, 2, 3, 4].map((i) => <li key={i}>{t(`alexa.step${i}`)}</li>)}
            </ol>
            <Button variant="ghost" onClick={() => void navigator.clipboard?.writeText(JSON.stringify(model, null, 2)).then(() => setCopied(true))}>
              {t(copied ? "common.copied" : "alexa.model")}
            </Button>
            <pre className="max-h-40 overflow-auto rounded bg-soft p-3 text-xs ">{JSON.stringify(model, null, 2)}</pre>
            <Input label={t("alexa.skillId")} value={alexa.alexa_skill_id} onChange={(e) => setAlexa({ ...alexa, alexa_skill_id: e.target.value })} />
            <SkillIdHelp value={alexa.alexa_skill_id} />
            <Input label={t("alexa.publicUrl")} value={alexa.alexa_public_url} onChange={(e) => setAlexa({ ...alexa, alexa_public_url: e.target.value })} />
            <Input label={t("alexa.tunnel")} type="password" autoComplete="off" value={alexa.cloudflare_tunnel_token} onChange={(e) => setAlexa({ ...alexa, cloudflare_tunnel_token: e.target.value })} />
            <p className="text-sm">{t("alexa.envNote")} {t("alexa.command")} <code>cd ~/ai-for-alexa && COMPOSE_PROFILES=ha,alexa docker compose up -d</code></p>
          </>)}
          {nav(complete)}
        </>)}

        {step === 7 && (<>
          <h2 className="font-semibold">{t("done.title")}</h2>
          <p>{t("done.text")}</p>
          <ul className="list-disc pl-5 text-sm">
            <li>{t("done.s1")}</li>
            <li>{t("done.s2")}</li>
          </ul>
          <Button onClick={onDone}>{t("done.open")}</Button>
        </>)}
        <ErrorText error={error} />
      </Card>
      <p className="text-center text-[10px] text-muted">{t("footer.disclaimer")}</p>
    </main>
  );
}
