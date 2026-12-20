import { useQuery } from "@tanstack/react-query";
import { useState } from "react";
import { api } from "../api/client";
import { Chip, ErrorText } from "../components/ui";
import { useLang, useT } from "../i18n";

type Entry = { id: number; role: "user" | "assistant"; content: string; source: string; model: string | null; created_at: string };

export default function History() {
  const t = useT();
  const lang = useLang((s) => s.lang);
  const [source, setSource] = useState("");
  const history = useQuery({
    queryKey: ["history", source],
    queryFn: () => api<Entry[]>(`/api/history?limit=200${source ? `&source=${source}` : ""}`),
    refetchInterval: 3000,
  });
  return (
    <div className="mx-auto max-w-3xl space-y-3 px-4 py-3">
      <div role="group" aria-label={t("history.source")} className="scroll-x flex gap-2">
        {([["", t("history.all")], ["alexa", "Alexa"], ["web", "Chat"], ["voice", t("header.voice")]] as const).map(([value, label]) => (
          <Chip key={value} active={source === value} aria-pressed={source === value} onClick={() => setSource(value)} className="first-letter:uppercase">{label}</Chip>
        ))}
      </div>
      <h2 className="pt-2 text-lg font-semibold">{t("history.title")}</h2>
      <ErrorText error={history.error} />
      {history.data?.length === 0 && <p className="rounded-3xl bg-surface p-8 text-center text-sm text-muted">{t("history.empty")}</p>}
      <ul className="space-y-2">
        {history.data?.map((e) => (
          <li key={e.id} className={`rounded-3xl p-4 text-sm ${e.role === "user" ? "bg-accent-soft" : "bg-surface"}`}>
            <p className="mb-1.5 text-xs text-muted">
              {e.role === "user" ? t("history.question") : t("history.answer")} · {e.source} · {new Date(e.created_at).toLocaleString(lang)}
              {e.model ? ` · ${e.model}` : ""}
            </p>
            <p className="whitespace-pre-wrap">{e.content}</p>
          </li>
        ))}
      </ul>
    </div>
  );
}
