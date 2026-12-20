/* Cadastro de provedores e roteamento; usado no assistente e nas Configurações. */
import { useEffect, useRef, useState } from "react";
import { api } from "../api/client";
import { useT } from "../i18n";
import type { ModelInfo, Preset, Provider, Routing, Slot } from "../types";
import { Button, ErrorText, Input, Select } from "./ui";

export interface ProviderDraft {
  preset_id: string;
  api_key?: string;
  base_url?: string;
  extra?: Record<string, string>;
  model: string;
}

export function ProviderForm({ presets, loadModels, onSubmit }: {
  presets: Preset[];
  loadModels: (draft: ProviderDraft) => Promise<ModelInfo[]>;
  onSubmit: (draft: ProviderDraft) => Promise<void>;
}) {
  const t = useT();
  const [preset, setPreset] = useState<Preset | null>(null);
  const [key, setKey] = useState("");
  const [url, setUrl] = useState("");
  const [version, setVersion] = useState("");
  const [model, setModel] = useState("");
  const [models, setModels] = useState<ModelInfo[]>([]);
  const [busy, setBusy] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<unknown>(null);

  // Lista os modelos sozinho assim que há chave (ou URL, nos provedores locais).
  const latest = useRef(0);
  useEffect(() => {
    if (!preset) return;
    const ready = preset.needs_api_key ? key.trim().length >= 8 : Boolean(url);
    if (!ready || (preset.kind === "azure_openai" && !url)) return;
    const request = ++latest.current;
    const timer = window.setTimeout(() => {
      setLoading(true);
      setError(null);
      loadModels({ preset_id: preset.id, api_key: key || undefined, base_url: url || undefined, model: "" })
        .then((list) => {
          if (request !== latest.current) return;
          setModels(list);
          setModel((current) => (list.some((m) => m.id === current) ? current : (list.find((m) => m.supports_tools !== false)?.id ?? "")));
        })
        .catch((e) => request === latest.current && setError(e))
        .finally(() => request === latest.current && setLoading(false));
    }, 700);
    return () => window.clearTimeout(timer);
    // loadModels é recriada a cada render; só os dados do formulário importam.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [preset, key, url]);

  function choose(next: Preset) {
    setPreset(next);
    setKey("");
    setUrl(next.local || next.id === "custom" ? (next.base_url ?? "") : "");
    setModel(next.suggested_model ?? "");
    setModels([]);
    setLoading(false);
    latest.current++;
    setError(null);
  }

  const draft = (): ProviderDraft => ({
    preset_id: preset!.id,
    api_key: key || undefined,
    base_url: url || undefined,
    extra: preset!.kind === "azure_openai" ? { api_version: version } : undefined,
    model,
  });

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

  const needsUrl = preset && (preset.local || preset.id === "custom" || preset.kind === "azure_openai");

  return (
    <div className="space-y-3">
      <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
        {presets.map((p) => (
          <button key={p.id} type="button" onClick={() => choose(p)}
            className={`rounded-2xl border-2 bg-soft p-3 text-left text-sm ${preset?.id === p.id ? "border-brand" : "border-transparent hover:border-line"}`}>
            <span className="block font-medium">{p.label}</span>
            <span className="text-xs text-muted">{t(p.local ? "llm.local" : "llm.cloud")}</span>
            {p.id === "anthropic" && <span className="ml-1 text-xs text-brand">★ {t("llm.recommended")}</span>}
          </button>
        ))}
      </div>
      {preset && (
        <div className="space-y-3">
          {preset.local && <p className="text-sm text-amber-600">{t("llm.localWarning")}</p>}
          {preset.key_url && <a className="text-sm text-brand underline" href={preset.key_url} target="_blank" rel="noreferrer">{t("llm.getKey")}</a>}
          {needsUrl && <Input label={t("llm.url")} value={url} onChange={(e) => setUrl(e.target.value)} />}
          {(preset.needs_api_key || preset.id === "custom") && <Input label={t("llm.key")} type="password" autoComplete="off" value={key} onChange={(e) => setKey(e.target.value)} />}
          {preset.kind === "azure_openai" && <Input label={t("llm.apiVersion")} value={version} onChange={(e) => setVersion(e.target.value)} />}
          {loading && <p className="animate-pulse text-sm text-muted">{t("llm.loadingModels")}</p>}
          {models.length > 0 ? (
            <ModelSelect models={models} value={model} onChange={setModel} />
          ) : (
            !loading && <Input label={t("llm.model")} value={model} onChange={(e) => setModel(e.target.value)} />
          )}
          <Button disabled={busy || !model} onClick={() => void run(() => onSubmit(draft()))}>
            {busy ? t("common.loading") : t("llm.testSave")}
          </Button>
          <ErrorText error={error} />
        </div>
      )}
    </div>
  );
}

export function ModelSelect({ models, value, onChange }: { models: ModelInfo[]; value: string; onChange: (id: string) => void }) {
  const t = useT();
  const [filter, setFilter] = useState("");
  const shown = models.filter((m) => m.id === value || `${m.id} ${m.label}`.toLowerCase().includes(filter.toLowerCase()));
  return (
    <div className="space-y-2">
      {models.length > 8 && <Input aria-label={t("llm.filter")} placeholder={t("llm.filter")} value={filter} onChange={(e) => setFilter(e.target.value)} />}
      <Select label={`${t("llm.model")} (${models.length})`} value={value} onChange={(e) => onChange(e.target.value)}>
        <option value="">{t("llm.none")}</option>
        {value && !models.some((m) => m.id === value) && <option value={value}>{value}</option>}
        {shown.map((m) => (
          <option key={m.id} value={m.id} disabled={m.supports_tools === false}>
            {m.label}{m.supports_tools === false ? ` — ${t("llm.noTools")}` : ""}
          </option>
        ))}
      </Select>
    </div>
  );
}

const encode = (slot: Slot | null) => (slot ? `${slot.provider_id}|${slot.model}` : "");
const decode = (value: string): Slot | null => {
  if (!value) return null;
  const [id, ...model] = value.split("|");
  return { provider_id: Number(id), model: model.join("|") };
};

export function RoutingForm({ providers, models, value, onChange }: {
  providers: Provider[];
  models: Slot[];
  value: Routing;
  onChange: (routing: Routing) => void;
}) {
  const t = useT();
  const all = [...models, value.main, value.fast, ...value.fallback].filter((s): s is Slot => Boolean(s));
  const options = [...new Set(all.map(encode))];
  const label = (option: string) => {
    const slot = decode(option)!;
    return `${providers.find((p) => p.id === slot.provider_id)?.label ?? "?"} · ${slot.model}`;
  };
  const select = (name: string, slot: Slot | null, set: (s: Slot | null) => void) => (
    <Select label={name} value={encode(slot)} onChange={(e) => set(decode(e.target.value))}>
      <option value="">{t("llm.none")}</option>
      {options.map((o) => <option key={o} value={o}>{label(o)}</option>)}
    </Select>
  );
  return (
    <div className="space-y-2">
      {select(t("llm.main"), value.main, (main) => onChange({ ...value, main }))}
      {select(t("llm.fast"), value.fast, (fast) => onChange({ ...value, fast }))}
      {select(t("llm.fallback"), value.fallback[0] ?? null, (slot) => onChange({ ...value, fallback: slot ? [slot] : [] }))}
    </div>
  );
}

export const previewModels = (path: string) => (draft: ProviderDraft) =>
  api<ModelInfo[]>(path, { body: draft });
