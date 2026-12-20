import { ArrowUp } from "lucide-react";
import { useQuery } from "@tanstack/react-query";
import { useEffect, useRef, useState } from "react";
import { api } from "../api/client";
import { useT } from "../i18n";
import { useStore } from "../store";
import type { AgentResult, Health } from "../types";
import MicButton from "./MicButton";
import { ErrorText } from "./ui";

const SUGGESTIONS = [1, 2, 3];

/** "Alexa," fica em cinza para destacar o que vem depois. */
function Phrase({ text }: { text: string }) {
  return <>{text.split(/(Alexa,|→)/).map((part, i) =>
    part === "Alexa," ? <span key={i} className="text-muted">{part}</span>
      : part === "→" ? <span key={i} className="text-faint">{part}</span> : part)}</>;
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

  async function send(input: string) {
    const value = input.trim();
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

  const [ai, ...model] = (health.data?.llm ?? "…").split(" · ");
  const online = health.data?.ha === "connected";

  return (
    <div className="flex flex-1 flex-col gap-8">
      <div className="flex flex-1 flex-col gap-8" aria-live="polite">
        {messages.length === 0 && (
          <>
            <div className="flex flex-col items-center gap-6 pt-8 pb-2 text-center">
              <p className="label">AI for Alexa</p>
              <h2 className="text-4xl leading-[42px] font-semibold tracking-[-0.035em] sm:text-[44px] sm:leading-[50px]">{t("chat.title")}</h2>
              <div className="flex flex-wrap justify-center gap-2">
                {SUGGESTIONS.map((n) => (
                  <button key={n} type="button" disabled={thinking} onClick={() => void send(t(`chat.suggest${n}`))}
                    className="h-11 rounded-full border border-line bg-surface px-[18px] text-sm font-medium hover:border-ink">
                    {t(`chat.suggest${n}`)}
                  </button>
                ))}
              </div>
            </div>
            <dl className="grid divide-y divide-divider rounded-[20px] border border-line bg-surface sm:grid-cols-3 sm:divide-x sm:divide-y-0">
              <div className="min-w-0 px-6 py-5">
                <dt className="label">{t("stat.devices")}</dt>
                <dd className="mt-2 text-[22px] leading-7 font-semibold">{devices}</dd>
              </div>
              <div className="min-w-0 px-6 py-5">
                <dt className="label">{t("stat.ai")}</dt>
                <dd className="mt-2 leading-7 font-semibold break-words">
                  {ai}{model.length > 0 && <><span className="text-muted"> · </span><span className="font-mono text-sm font-medium">{model.join(" · ")}</span></>}
                </dd>
              </div>
              <div className="min-w-0 px-6 py-5">
                <dt className="label">{t("stat.home")}</dt>
                <dd className="mt-2 flex items-center gap-2 leading-7 font-semibold">
                  <span className={`size-2 rounded-full ${online ? "bg-success" : "bg-warning"}`} aria-hidden />
                  {health.data ? t(online ? "stat.online" : "stat.offline") : "…"}
                </dd>
              </div>
            </dl>
            <section>
              <div className="flex items-center justify-between gap-4 pb-1">
                <h3 className="label">{t("chat.alexa.title")}</h3>
                <a href="#guide" className="flex min-h-11 shrink-0 items-center text-[13px] text-muted-2 hover:text-brand">{t("chat.howto")} →</a>
              </div>
              <ol>
                {[1, 2, 3, 4].map((n) => (
                  <li key={n} className="flex gap-4 border-t border-divider py-4 text-[15px] leading-[22px]">
                    <span className="font-mono text-sm text-faint" aria-hidden>{String(n).padStart(2, "0")}</span>
                    <span className="min-w-0"><Phrase text={t(`chat.alexa.example${n}`)} /></span>
                  </li>
                ))}
              </ol>
              <p className="border-t border-divider pt-4 text-[13px] text-muted">{t("chat.alexa.tip")}</p>
            </section>
          </>
        )}
        {messages.length > 0 && (
          <div className="space-y-3">
            {messages.map((message, index) => (
              <div key={index} className={message.role === "user" ? "text-right" : ""}>
                <p className={`inline-block max-w-[90%] rounded-[20px] px-4 py-2.5 text-left text-[15px] leading-[23px] break-words whitespace-pre-wrap ${message.role === "user" ? "bg-ink text-surface" : "border border-line bg-surface"}`}>
                  {message.text}
                </p>
                <div className="mt-1 flex flex-wrap gap-1">
                  {message.actions?.map((action) => (
                    <span key={action.id} className="rounded-full border border-line bg-surface px-2.5 py-0.5 font-mono text-xs">
                      {action.tool} • {action.status}
                    </span>
                  ))}
                </div>
              </div>
            ))}
          </div>
        )}
        {thinking && <p className="animate-pulse text-sm text-muted">{t("chat.thinking")}</p>}
        <div ref={end} className="scroll-mb-32" />
      </div>
      <div className="sticky bottom-4 space-y-2">
        {voice !== "idle" && <p className="text-center text-xs text-muted">🎙 {t(`voice.${voice}`)}</p>}
        <ErrorText error={error} />
        <form onSubmit={(e) => { e.preventDefault(); void send(text); }}
          className="flex items-center gap-2 rounded-full border border-line-input bg-surface py-2 pr-2 pl-6 shadow-[0_8px_24px_rgba(0,0,0,0.05)] focus-within:border-ink">
          <input value={text} onChange={(e) => setText(e.target.value)} aria-label={t("chat.placeholder")} placeholder={t("chat.placeholder")} maxLength={2000}
            className="h-11 min-w-0 flex-1 bg-transparent text-[15px] outline-none placeholder:text-muted" />
          <MicButton onError={setError} />
          <button type="submit" aria-label={t("chat.send")} disabled={thinking || !text.trim()}
            className="grid size-11 shrink-0 place-items-center rounded-full bg-ink text-surface">
            <ArrowUp className="size-[18px]" aria-hidden />
          </button>
        </form>
      </div>
    </div>
  );
}
