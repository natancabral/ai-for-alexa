import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { api } from "../api/client";
import ExposureForm, { type Exposure } from "../components/ExposureForm";
import ActionLog from "../components/ActionLog";
import { ModelSelect, previewModels, ProviderForm, type ProviderDraft } from "../components/LlmConfig";
import VoiceForm, { type Voice } from "../components/VoiceForm";
import { Button, Card, Check, Chip, ErrorText, Input, Select } from "../components/ui";
import SkillIdHelp from "../components/SkillIdHelp";
import { useT } from "../i18n";
import { useShallow } from "zustand/react/shallow";
import { useStore } from "../store";
import type { Lang, ModelInfo, Preset, Provider, Routing, Slot } from "../types";

type Values = Exposure & Voice & {
  language: Lang;
  ha_url: string;
  ha_token: string;
  alexa_enabled: boolean;
  alexa_skill_id: string;
  alexa_public_url: string;
  cloudflare_tunnel_token: string;
  web_search: boolean;
  llm_prices: Record<string, [number, number]>;
};

type Tab = "general" | "ai" | "devices" | "voice" | "alexa" | "system";
const TABS: Tab[] = ["general", "ai", "devices", "voice", "alexa", "system"];

function Section({ title, hint, children }: { title: string; hint?: string; children: React.ReactNode }) {
  return (
    <Card className="space-y-3">
      <div>
        <h2 className="font-semibold">{title}</h2>
        {hint && <p className="text-sm text-muted">{hint}</p>}
      </div>
      {children}
    </Card>
  );
}

/** Abas que editam configurações salvas; uma barra de salvar aparece quando há mudanças. */
function Preferences({ tab, initial }: { tab: Tab; initial: Values }) {
  const t = useT();
  const client = useQueryClient();
  const [values, setValues] = useState(initial);
  const [saved, setSaved] = useState(initial);
  const [error, setError] = useState<unknown>(null);
  const entities = useStore(useShallow((s) => Object.values(s.entities)));
  const set = (changes: Partial<Values>) => setValues((v) => ({ ...v, ...changes }));

  // Envia só o que mudou.
  const changes = Object.fromEntries(Object.entries(values).filter(
    ([key, value]) => JSON.stringify(value) !== JSON.stringify(saved[key as keyof Values])));
  const dirty = Object.keys(changes).length > 0;

  async function save() {
    setError(null);
    try {
      const result = await api<Values>("/api/settings", { method: "PUT", body: changes });
      setSaved(result);
      setValues(result);
      await client.invalidateQueries({ queryKey: ["settings"] });
    } catch (e) {
      setError(e);
    }
  }

  // Bloqueadas não aparecem na lista de entidades; mostramos para poder desbloquear.
  const blocked = values.blocked_entities.filter((id) => !entities.some((e) => e.entity_id === id))
    .map((id) => ({ entity_id: id, domain: id.split(".")[0], name: id, area: null, state: "", attributes: {}, last_changed: "" }));

  return (
    <>
      {tab === "general" && (
        <>
          <Section title={t("setup.aiLanguage")}>
            <Select aria-label={t("setup.aiLanguage")} value={values.language} onChange={(e) => set({ language: e.target.value as Lang })}>
              <option value="pt-BR">Português (BR)</option>
              <option value="en">English</option>
            </Select>
          </Section>
          <Section title={t("settings.ha")} hint={t("ha.howto")}>
            <Input label={t("ha.url")} value={values.ha_url} onChange={(e) => set({ ha_url: e.target.value })} />
            <Input label={t("ha.token")} value={values.ha_token} onChange={(e) => set({ ha_token: e.target.value })} />
          </Section>
        </>
      )}
      {tab === "devices" && (
        <Section title={t("exposure.title")}>
          <ExposureForm entities={[...entities, ...blocked]} value={values} onChange={set} />
        </Section>
      )}
      {tab === "voice" && (
        <Section title={t("voice.title")}><VoiceForm value={values} onChange={set} /></Section>
      )}
      {tab === "alexa" && (
        <Section title={t("alexa.title")}>
          <Check label={t("alexa.enable")} checked={values.alexa_enabled} onChange={(alexa_enabled) => set({ alexa_enabled })} />
          <Input label={t("alexa.skillId")} value={values.alexa_skill_id} onChange={(e) => set({ alexa_skill_id: e.target.value })} />
          {values.alexa_enabled && <SkillIdHelp value={values.alexa_skill_id} />}
          <Input label={t("alexa.publicUrl")} value={values.alexa_public_url} onChange={(e) => set({ alexa_public_url: e.target.value })} />
          <Input label={t("alexa.tunnel")} value={values.cloudflare_tunnel_token} onChange={(e) => set({ cloudflare_tunnel_token: e.target.value })} />
        </Section>
      )}
      {(dirty || error != null) && (
        <div className="sticky bottom-2 flex items-center gap-3 rounded-3xl border border-line bg-surface p-3 shadow-xl">
          <span className="flex-1 text-sm">{error != null ? <ErrorText error={error} /> : t("settings.unsaved")}</span>
          <Button variant="ghost" onClick={() => { setValues(saved); setError(null); }}>{t("common.cancel")}</Button>
          <Button onClick={() => void save()}>{t("common.save")}</Button>
        </div>
      )}
    </>
  );
}

/** Escolhe provedor e modelo de um uso (principal, voz, reserva). */
function SlotPicker({ title, hint, providers, value, onChange }: {
  title: string;
  hint: string;
  providers: Provider[];
  value: Slot | null;
  onChange: (slot: Slot | null) => void;
}) {
  const t = useT();
  const id = value?.provider_id;
  const models = useQuery({
    queryKey: ["models", id], enabled: id != null, staleTime: 300000,
    queryFn: () => api<ModelInfo[]>(`/api/llm/providers/${id}/models`),
  });
  return (
    <div className="space-y-2 border-t border-line pt-3 first:border-0 first:pt-0 ">
      <div>
        <p className="text-sm font-medium">{title}</p>
        <p className="text-xs text-muted">{hint}</p>
      </div>
      <Select aria-label={title} value={id ?? ""} onChange={(e) => onChange(e.target.value ? { provider_id: Number(e.target.value), model: "" } : null)}>
        <option value="">{t("llm.none")}</option>
        {providers.map((p) => <option key={p.id} value={p.id}>{p.label}</option>)}
      </Select>
      {value && models.isLoading && <p className="animate-pulse text-sm text-muted">{t("llm.loadingModels")}</p>}
      {value && !models.isLoading && <ModelSelect models={models.data ?? []} value={value.model} onChange={(model) => onChange({ ...value, model })} />}
      <ErrorText error={models.error} />
    </div>
  );
}

function RoutingCard({ providers, initial }: { providers: Provider[]; initial: Routing }) {
  const t = useT();
  const client = useQueryClient();
  const [routing, setRouting] = useState(initial);
  const [message, setMessage] = useState<unknown>(null);
  const [busy, setBusy] = useState(false);
  const dirty = JSON.stringify(routing) !== JSON.stringify(initial);
  const incomplete = [routing.main, routing.fast, ...routing.fallback].some((s) => s && !s.model);

  async function save() {
    setBusy(true);
    setMessage(null);
    try {
      const complete = (s: Slot | null) => (s?.model ? s : null);
      const body = { main: complete(routing.main), fast: complete(routing.fast), fallback: routing.fallback.filter((s) => s.model) };
      // Só salva modelos que de fato chamam ferramentas.
      const before = JSON.stringify([initial.main, initial.fast, ...initial.fallback]);
      for (const slot of [body.main, body.fast, ...body.fallback]) {
        if (!slot || before.includes(JSON.stringify(slot))) continue;
        const test = await api<{ ok: boolean; message: string }>(`/api/llm/providers/${slot.provider_id}/test`, { body: { model: slot.model } });
        if (!test.ok) throw new Error(`${slot.model}: ${test.message}`);
      }
      await api("/api/llm/routing", { method: "PUT", body });
      setMessage(t("common.saved"));
      await client.invalidateQueries();
    } catch (e) {
      setMessage(e);
    } finally {
      setBusy(false);
    }
  }

  return (
    <Section title={t("settings.routing")}>
      <SlotPicker title={t("llm.main")} hint={t("llm.mainHint")} providers={providers} value={routing.main} onChange={(main) => setRouting({ ...routing, main })} />
      <SlotPicker title={t("llm.fast")} hint={t("llm.fastHint")} providers={providers} value={routing.fast} onChange={(fast) => setRouting({ ...routing, fast })} />
      <SlotPicker title={t("llm.fallback")} hint={t("llm.fallbackHint")} providers={providers} value={routing.fallback[0] ?? null}
        onChange={(slot) => setRouting({ ...routing, fallback: slot ? [slot] : [] })} />
      <div className="flex items-center gap-3">
        <Button disabled={!dirty || busy || incomplete} onClick={() => void save()}>{busy ? t("common.loading") : t("common.save")}</Button>
        {incomplete && <span className="text-sm text-amber-600">{t("llm.pickModel")}</span>}
        {typeof message === "string" ? <span className="text-sm text-emerald-600">{message}</span> : <ErrorText error={message} />}
      </div>
    </Section>
  );
}

function Intelligence() {
  const t = useT();
  const client = useQueryClient();
  const presets = useQuery({ queryKey: ["presets"], queryFn: () => api<Preset[]>("/api/llm/presets") });
  const providers = useQuery({ queryKey: ["providers"], queryFn: () => api<Provider[]>("/api/llm/providers") });
  const routing = useQuery({ queryKey: ["routing"], queryFn: () => api<Routing>("/api/llm/routing") });
  const month = new Date().toISOString().slice(0, 7);
  const usage = useQuery({
    queryKey: ["usage"],
    queryFn: () => api<{ provider_id: number; provider: string; model: string; input_tokens: number; output_tokens: number; cost: number | null }[]>(`/api/llm/usage?month=${month}`),
  });
  const settings = useQuery({ queryKey: ["settings"], queryFn: () => api<Values>("/api/settings") });
  const [adding, setAdding] = useState(false);
  const [error, setError] = useState<unknown>(null);
  const refresh = () => client.invalidateQueries();

  async function add(draft: ProviderDraft) {
    const saved = await api<Provider>("/api/llm/providers", { body: draft });
    const test = await api<{ ok: boolean; message: string }>(`/api/llm/providers/${saved.id}/test`, { body: { model: draft.model } });
    if (!test.ok) {
      await api(`/api/llm/providers/${saved.id}`, { method: "DELETE" });
      throw new Error(test.message);
    }
    setAdding(false);
    await refresh();
  }

  const setPrice = (key: string, index: 0 | 1, value: number) => {
    const prices = { ...settings.data?.llm_prices };
    const pair: [number, number] = [...(prices[key] ?? [0, 0])];
    pair[index] = value;
    api("/api/settings", { method: "PUT", body: { llm_prices: { ...prices, [key]: pair } } }).then(refresh, setError);
  };

  return (
    <>
      <Section title={t("settings.providers")} hint={t("llm.note")}>
        <ul className="divide-y divide-line text-sm ">
          {providers.data?.map((p) => (
            <li key={p.id} className="flex items-center gap-3 py-2">
              <span className="flex-1">{p.label} <span className="text-muted">{p.api_key}</span></span>
              <button type="button" className="text-sm text-red-600 hover:underline"
                onClick={() => void api(`/api/llm/providers/${p.id}`, { method: "DELETE" }).then(refresh, setError)}>{t("common.remove")}</button>
            </li>
          ))}
        </ul>
        <ErrorText error={error} />
        {adding
          ? <ProviderForm presets={presets.data ?? []} loadModels={previewModels("/api/llm/models")} onSubmit={add} />
          : <Button onClick={() => setAdding(true)}>+ {t("llm.addProvider")}</Button>}
      </Section>
      <Section title={t("search.title")} hint={t("search.hint")}>
        <Check label={t("search.enable")} checked={settings.data?.web_search ?? false}
          onChange={(web_search) => void api("/api/settings", { method: "PUT", body: { web_search } }).then(refresh, setError)} />
      </Section>
      {routing.data && providers.data && <RoutingCard key={JSON.stringify(routing.data)} providers={providers.data} initial={routing.data} />}
      <Card className="space-y-2 text-sm">
        <h2 className="font-semibold">{t("settings.usage")}</h2>
        {usage.data?.map((u) => {
          const key = `${u.provider_id}:${u.model}`;
          return (
            <div key={key} className="flex flex-wrap items-center gap-2">
              <span className="flex-1">{u.provider} · {u.model}: {u.input_tokens}↑ {u.output_tokens}↓ {u.cost != null && `≈ US$ ${u.cost.toFixed(4)}`}</span>
              <span className="text-xs text-muted">{t("settings.price")}</span>
              {([0, 1] as const).map((i) => (
                <input key={i} type="number" min={0} step="0.01" aria-label={`${key} ${i}`} className="w-20 rounded-xl bg-soft px-2 py-1"
                  defaultValue={settings.data?.llm_prices[key]?.[i] ?? ""} onBlur={(e) => e.target.value && setPrice(key, i, Number(e.target.value))} />
              ))}
            </div>
          );
        })}
      </Card>
    </>
  );
}

/** Espera o servidor cair e voltar antes de recarregar a página. */
async function reloadWhenBack(message: string) {
  for (let i = 0; i < 30; i++) {
    await new Promise((done) => setTimeout(done, 2000));
    if (await api("/api/health").then(() => true, () => false)) return window.location.replace("/");
  }
  throw new Error(message);
}

function FactoryReset() {
  const t = useT();
  const [password, setPassword] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<unknown>(null);

  async function reset() {
    if (!window.confirm(t("reset.confirm"))) return;
    setBusy(true);
    setError(null);
    try {
      await api("/api/system/reset", { body: { password } });
      await reloadWhenBack(t("restart.failed"));
    } catch (e) {
      setError(e);
      setBusy(false);
    }
  }

  return (
    <Section title={t("reset.title")} hint={t("reset.hint")}>
      <Input type="password" autoComplete="current-password" label={t("reset.password")} value={password} onChange={(e) => setPassword(e.target.value)} />
      <Button className="!bg-red-700" disabled={!password || busy} onClick={() => void reset()}>{busy ? t("restart.busy") : t("reset.button")}</Button>
      <ErrorText error={error} />
    </Section>
  );
}

function Restart() {
  const t = useT();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<unknown>(null);

  async function restart() {
    if (!window.confirm(t("restart.confirm"))) return;
    setBusy(true);
    setError(null);
    try {
      await api("/api/system/restart", { method: "POST" });
      await reloadWhenBack(t("restart.failed"));
    } catch (e) {
      setError(e);
      setBusy(false);
    }
  }

  return (
    <Section title={t("restart.title")} hint={t("restart.hint")}>
      <Button disabled={busy} onClick={() => void restart()}>{busy ? t("restart.busy") : t("restart.title")}</Button>
      <ErrorText error={error} />
    </Section>
  );
}

function System() {
  const t = useT();
  const client = useQueryClient();
  const system = useQuery({
    queryKey: ["system"],
    queryFn: () => api<{ version: string; uptime_seconds: number; ram_used_mb: number; ram_total_mb: number; cpu_percent: number; update_available: string | null; update_command: string; profiles_command: string }>("/api/system"),
  });
  const tokens = useQuery({ queryKey: ["tokens"], queryFn: () => api<{ id: string; label: string }[]>("/api/tokens") });
  const [label, setLabel] = useState("");
  const [created, setCreated] = useState("");
  const refresh = () => client.invalidateQueries({ queryKey: ["tokens"] });
  const s = system.data;
  return (
    <>
      <Card className="space-y-2"><h2 className="text-lg font-semibold">{t("home.log")}</h2><div className="max-h-72 overflow-y-auto"><ActionLog /></div></Card>
      <Card className="space-y-2">
        <h2 className="font-semibold">{t("settings.tokens")}</h2>
        {tokens.data?.map((token) => (
          <div key={token.id} className="flex items-center gap-2 text-sm">
            <span className="flex-1">{token.label}</span>
            <Button variant="ghost" onClick={() => void api(`/api/tokens/${token.id}`, { method: "DELETE" }).then(refresh)}>{t("common.remove")}</Button>
          </div>
        ))}
        <div className="flex gap-2">
          <Input value={label} onChange={(e) => setLabel(e.target.value)} aria-label={t("settings.newToken")} />
          <Button disabled={!label} onClick={() => void api<{ token: string }>("/api/tokens", { body: { label } }).then((r) => { setCreated(r.token); setLabel(""); void refresh(); })}>{t("settings.newToken")}</Button>
        </div>
        {created && <p className="text-sm break-all">{t("settings.tokenOnce")} <code>{created}</code></p>}
      </Card>
      {s && (
        <Card className="space-y-1 text-sm">
          <h2 className="font-semibold">{t("settings.system")}</h2>
          <p>v{s.version} · RAM {s.ram_used_mb}/{s.ram_total_mb} MB · CPU {s.cpu_percent}% · uptime {Math.floor(s.uptime_seconds / 3600)}h</p>
          {s.update_available && <p className="text-brand">{t("settings.update", { v: s.update_available })} <code>{s.update_command}</code></p>}
          <p className="break-all"><code>{s.profiles_command}</code></p>
        </Card>
      )}
    </>
  );
}

export default function Settings({ onLogout }: { onLogout: () => void }) {
  const settings = useQuery({ queryKey: ["settings"], queryFn: () => api<Values>("/api/settings") });
  const t = useT();
  const [tab, setTab] = useState<Tab>("ai");
  const editable = tab !== "ai" && tab !== "system";
  return (
    <div className="mx-auto max-w-3xl space-y-3 px-4 py-3">
      <div role="tablist" className="scroll-x flex gap-2 py-1">
        {TABS.map((name) => (
          <Chip key={name} active={tab === name} role="tab" aria-selected={tab === name} onClick={() => setTab(name)}>{t(`tab.${name}`)}</Chip>
        ))}
      </div>
      {tab === "ai" && <Intelligence />}
      {tab === "system" && (
        <>
          <Restart />
          <System />
          <FactoryReset />
          <Button variant="ghost" className="w-full !bg-surface" onClick={() => void api("/api/auth/logout", { method: "POST" }).then(onLogout)}>{t("header.logout")}</Button>
        </>
      )}
      {/* Fica montado ao trocar de aba para não perder o que ainda não foi salvo. */}
      {settings.data ? <div className={editable ? "space-y-3" : "hidden"}><Preferences tab={tab} initial={settings.data} /></div> : editable && <p>{t("common.loading")}</p>}
    </div>
  );
}
