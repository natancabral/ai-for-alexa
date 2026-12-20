import { useQuery } from "@tanstack/react-query";
import { BookOpen, History as Clock, MessageSquare, Settings as Gear } from "lucide-react";
import { useEffect, useState } from "react";
import { api } from "../api/client";
import { connectEvents } from "../api/ws";
import AppIcon from "../components/AppIcon";
import Chat from "../components/Chat";
import LangFlags from "../components/LangFlags";
import ConfirmDialog from "../components/ConfirmDialog";
import { useT } from "../i18n";
import { useStore } from "../store";
import type { ActionLog, Entity, Health } from "../types";
import AlexaGuide from "./AlexaGuide";
import History from "./History";
import Settings from "./Settings";

type Page = "chat" | "history" | "guide" | "settings";

function resync() {
  api<Entity[]>("/api/entities").then(useStore.getState().setEntities).catch(() => undefined);
  api<ActionLog[]>("/api/logs?limit=50").then(useStore.getState().setLogs).catch(() => undefined);
}

export default function Home({ onLogout }: { onLogout: () => void }) {
  const t = useT();
  const [page, setPage] = useState<Page>("chat");
  const health = useQuery({ queryKey: ["health"], queryFn: () => api<Health>("/api/health"), refetchInterval: 10000 });
  const status = useQuery({
    queryKey: ["status"], refetchInterval: 10000,
    queryFn: () => api<{ ha_error: string | null; llm_error: string | null; voice_error: string | null }>("/api/status"),
  });

  useEffect(() => {
    resync();
    return connectEvents((event) => {
      useStore.getState().handle(event);
      if (event.type === "ha_status" && event.payload.connected) resync();
    }, resync);
  }, []);

  const h = health.data;
  const errors = [
    h?.ha === "disconnected" && `Home Assistant: ${status.data?.ha_error ?? "…"}`,
    status.data?.llm_error && `LLM: ${status.data.llm_error}`,
    status.data?.voice_error && `${t("header.voice")}: ${status.data.voice_error}`,
  ].filter(Boolean);

  const nav = (name: Page, label: string, Icon: typeof Gear) => (
    <button type="button" onClick={() => setPage(name)} aria-current={page === name ? "page" : undefined} aria-label={label}
      className={`flex flex-1 flex-col items-center gap-1 rounded-full px-2 py-2 text-[11px] sm:px-4 font-medium whitespace-nowrap transition-colors sm:flex-none sm:flex-row sm:gap-2 sm:text-sm ${page === name ? "text-brand sm:bg-brand sm:text-white" : "text-muted hover:text-ink"}`}>
      <Icon className="size-5 sm:size-4" aria-hidden /><span>{label}</span>
    </button>
  );
  const title = { chat: t("home.chat"), history: t("history.nav"), guide: t("guide.nav"), settings: t("header.settings") }[page];
  const status_ = `AI for Alexa · ${h?.llm ?? "…"} · Home Assistant: ${h?.ha ?? "…"}`;

  return (
    <div className="flex h-dvh flex-col">
      <header className="mx-auto w-full max-w-3xl px-4 pt-4 pb-3">
        <div className="flex items-center gap-3">
          <span role="img" aria-label={status_} title={status_} className="relative shrink-0">
            <AppIcon className="size-11" />
            <span className={`absolute right-0 bottom-0 size-3 rounded-full ring-2 ring-canvas ${h?.ha === "connected" ? "bg-emerald-500" : "bg-amber-400"}`} />
          </span>
          <h1 className="min-w-0 flex-1 truncate text-2xl font-semibold tracking-tight">{title}</h1>
          <div className="rounded-full bg-surface p-0.5"><LangFlags compact /></div>
        </div>
      </header>
      <nav className="order-last border-t border-line bg-surface px-2 pt-1 sm:order-none sm:mx-auto sm:mb-1 sm:border-0 sm:bg-transparent sm:px-4">
        <div className="flex justify-around gap-1 sm:rounded-full sm:bg-surface sm:p-1.5">
          {nav("chat", t("home.chat"), MessageSquare)}
          {nav("history", t("history.nav"), Clock)}
          {nav("guide", t("guide.nav"), BookOpen)}
          {nav("settings", t("header.settings"), Gear)}
        </div>
      </nav>
      {errors.map((e) => <p key={String(e)} role="alert" className="mx-auto mt-1 w-[calc(100%-2rem)] max-w-[46rem] rounded-2xl bg-brand-soft px-4 py-2 text-center text-sm text-brand-strong">{e}</p>)}

      {page === "history" ? (
        <main className="min-h-0 flex-1 overflow-y-auto"><History /></main>
      ) : page === "guide" ? (
        <main className="min-h-0 flex-1 overflow-y-auto"><AlexaGuide onSettings={() => setPage("settings")} /></main>
      ) : page === "settings" ? (
        <main className="min-h-0 flex-1 overflow-y-auto"><Settings onLogout={onLogout} /></main>
      ) : (
        <main className="mx-auto flex min-h-0 w-full max-w-3xl flex-1 flex-col px-4 py-3"><Chat /></main>
      )}
      <footer className="bg-surface px-4 py-1 text-center text-[10px] text-muted sm:bg-transparent order-last">{t("footer.disclaimer")}</footer>
      <ConfirmDialog />
    </div>
  );
}
