import { useQuery } from "@tanstack/react-query";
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
  // A página fica no endereço (#guide, #settings/alexa): os links e o "voltar" do navegador funcionam.
  const [hash, setHash] = useState(() => window.location.hash.slice(1));
  useEffect(() => {
    const onHash = () => setHash(window.location.hash.slice(1));
    window.addEventListener("hashchange", onHash);
    return () => window.removeEventListener("hashchange", onHash);
  }, []);
  const [name, tab] = hash.split("/");
  const page: Page = name === "history" || name === "guide" || name === "settings" ? name : "chat";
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

  const title = { chat: t("home.chat"), history: t("history.nav"), guide: t("guide.nav"), settings: t("header.settings") };
  const status_ = `AI for Alexa · ${h?.llm ?? "…"} · Home Assistant: ${h?.ha ?? "…"}`;

  return (
    <div className="mx-auto flex min-h-dvh max-w-[880px] flex-col gap-8 px-4 pt-8 pb-6 sm:px-6">
      <header className="flex items-center justify-between gap-4">
        <div className="flex min-w-0 items-center gap-3.5">
          <span role="img" aria-label={status_} title={status_} className="relative shrink-0">
            <AppIcon />
            <span className={`absolute -right-[3px] -bottom-[3px] size-3 rounded-full border-2 border-canvas ${h?.ha === "connected" ? "bg-success" : "bg-warning"}`} />
          </span>
          <h1 className="truncate text-[22px] leading-8 sm:text-[26px] font-semibold tracking-[-0.025em]">{title[page]}</h1>
        </div>
        <LangFlags />
      </header>
      <nav aria-label={t("nav.main")} className="flex justify-center">
        <div className="inline-flex flex-wrap justify-center gap-0.5 rounded-[26px] border border-line bg-surface p-1">
          {(Object.keys(title) as Page[]).map((p) => (
            <a key={p} href={`#${p}`} aria-current={page === p ? "page" : undefined}
              className={`inline-flex h-11 items-center rounded-full px-2.5 text-[13px] font-medium sm:px-[18px] sm:text-sm ${page === p ? "bg-ink text-surface" : "text-muted-2 hover:text-ink"}`}>
              {title[p]}
            </a>
          ))}
        </div>
      </nav>
      {errors.map((e) => <p key={String(e)} role="alert" className="rounded-[14px] border border-danger px-4 py-3 text-center text-sm text-danger">{e}</p>)}

      <main className="flex min-w-0 flex-1 flex-col">
        {page === "history" ? <History />
          : page === "guide" ? <AlexaGuide />
          : page === "settings" ? <Settings initialTab={tab} onLogout={onLogout} />
          : <Chat />}
      </main>
      <footer className="pt-2 text-center text-[11px] leading-4 text-muted">{t("footer.disclaimer")}</footer>
      <ConfirmDialog />
    </div>
  );
}
