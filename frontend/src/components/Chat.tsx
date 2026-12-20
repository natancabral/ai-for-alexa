import { Cpu, Lightbulb, MessageCircle, Send, Wifi } from "lucide-react";
import { useQuery } from "@tanstack/react-query";
import { useEffect, useRef, useState } from "react";
import { api } from "../api/client";
import { useT } from "../i18n";
import { useStore } from "../store";
import type { AgentResult, Health } from "../types";
import MicButton from "./MicButton";
import { Button, ErrorText } from "./ui";

function Stat({ icon: Icon, label, value }: { icon: typeof Cpu; label: string; value: string }) {
  return (
    <div className="min-w-0 rounded-3xl bg-surface p-3 sm:p-4">
      <p className="flex items-center gap-1.5 text-xs text-muted"><Icon className="size-3.5 shrink-0" aria-hidden />{label}</p>
      <p className="mt-2 truncate text-base font-semibold" title={value}>{value}</p>
    </div>
  );
}

export default function Chat() {
  const t = useT();
  const { messages, thinking, voice } = useStore();
  const devices = useStore((s) => Object.keys(s.entities).length);
  // Mesma chave da tela principal: o resultado vem do cache.
  const health = useQuery({ queryKey: ["health"], queryFn: () => api<Health>("/api/health") });
  const [text, setText] = useState("");
  const [error, setError] = useState<unknown>(null);
  const end = useRef<HTMLDivElement>(null);
  useEffect(() => {
    // Nos navegadores atuais scrollIntoView retorna uma Promise: não devolver para o React.
    if (messages.length || thinking) void end.current?.scrollIntoView({ block: "nearest" });
  }, [messages, thinking]);

  async function submit(event: React.FormEvent) {
    event.preventDefault();
    const value = text.trim();
    if (!value || thinking) return;
    const { conversationId, addMessage, addResult, setThinking } = useStore.getState();
    setText("");
    setError(null);
    addMessage({ role: "user", text: value });
    setThinking(true);
    try {
      addResult(await api<AgentResult>("/api/chat", { body: { conversation_id: conversationId, text: value } }));
    } catch (e) {
      setThinking(false);
      setError(e);
    }
  }

  return (
    <div className="flex min-h-0 flex-1 flex-col gap-3">
      <div className="flex-1 space-y-3 overflow-y-auto rounded-3xl [scrollbar-width:none]" aria-live="polite">
        {messages.length === 0 && (
          <div className="space-y-3">
            <div className="hero rounded-3xl p-6">
              <p className="text-xs tracking-[0.25em] uppercase">AI for Alexa</p>
              <p className="mt-3 text-lg leading-snug font-semibold">{t("chat.hello")}</p>
            </div>
            <div className="grid grid-cols-3 gap-3">
              <Stat icon={Lightbulb} label={t("stat.devices")} value={String(devices)} />
              <Stat icon={Cpu} label={t("stat.ai")} value={health.data?.llm ?? "…"} />
              <Stat icon={Wifi} label={t("stat.home")} value={health.data ? t(health.data.ha === "connected" ? "stat.online" : "stat.offline") : "…"} />
            </div>
            <div className="rounded-3xl bg-surface p-5">
              <p className="font-semibold">{t("chat.alexa.title")}</p>
              <ul className="mt-2 divide-y divide-line">
                {[1, 2, 3, 4].map((n) => (
                  <li key={n} className="flex items-center gap-3 py-3 text-sm">
                    <span className="grid size-10 shrink-0 place-items-center rounded-full bg-soft"><MessageCircle className="size-4" aria-hidden /></span>
                    {t(`chat.alexa.example${n}`)}
                  </li>
                ))}
              </ul>
              <p className="border-t border-line pt-3 text-xs text-muted">{t("chat.alexa.tip")}</p>
            </div>
          </div>
        )}
        {messages.map((message, index) => (
          <div key={index} className={message.role === "user" ? "text-right" : ""}>
            <p className={`inline-block max-w-[90%] rounded-3xl px-4 py-2.5 text-left text-sm whitespace-pre-wrap ${message.role === "user" ? "rounded-br-md bg-brand text-white" : "rounded-bl-md bg-surface"}`}>
              {message.text}
            </p>
            <div className="mt-1 flex flex-wrap gap-1">
              {message.actions?.map((action) => (
                <span key={action.id} className="rounded-full bg-accent-soft px-2.5 py-0.5 text-xs">
                  {action.tool} • {action.status}
                </span>
              ))}
            </div>
          </div>
        ))}
        {thinking && <p className="animate-pulse text-sm text-muted">{t("chat.thinking")}</p>}
        <div ref={end} />
      </div>
      {voice !== "idle" && <p className="text-xs text-brand">🎙 {t(`voice.${voice}`)}</p>}
      <ErrorText error={error} />
      <form onSubmit={submit} className="flex items-center gap-2 rounded-full bg-surface p-1.5">
        <input value={text} onChange={(e) => setText(e.target.value)} placeholder={t("chat.placeholder")} maxLength={2000}
          className="min-w-0 flex-1 rounded-full bg-transparent px-4 py-2 text-sm outline-none placeholder:text-muted" />
        <Button type="submit" aria-label={t("chat.send")} className="grid size-11 shrink-0 place-items-center !rounded-full !p-0" disabled={thinking || !text.trim()}><Send className="size-4" /></Button>
        <MicButton onError={setError} />
      </form>
    </div>
  );
}
