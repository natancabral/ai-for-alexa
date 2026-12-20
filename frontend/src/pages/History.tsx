import { useQuery } from "@tanstack/react-query";
import { useState } from "react";
import { api } from "../api/client";
import { ErrorText, Tabs } from "../components/ui";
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
    <div className="space-y-6">
      <Tabs label={t("history.source")} value={source} onChange={setSource}
        tabs={[["", t("history.all")], ["alexa", "Alexa"], ["web", "Chat"], ["voice", t("header.voice")]]} />
      <h2 className="label">{t("history.title")}</h2>
      <ErrorText error={history.error} />
      {history.data?.length === 0 && <p className="py-8 text-center text-sm text-muted">{t("history.empty")}</p>}
      <ul>
        {history.data?.map((e) => (
          <li key={e.id} className="border-t border-divider py-4 last:border-b">
            <p className="mb-1 text-xs text-muted">
              {e.role === "user" ? t("history.question") : t("history.answer")} · {e.source} · {new Date(e.created_at).toLocaleString(lang)}
              {e.model ? <> · <span className="font-mono">{e.model}</span></> : ""}
            </p>
            <p className={`text-[15px] leading-[23px] break-words whitespace-pre-wrap ${e.role === "user" ? "font-medium" : "text-ink-2"}`}>{e.content}</p>
          </li>
        ))}
      </ul>
    </div>
  );
}
