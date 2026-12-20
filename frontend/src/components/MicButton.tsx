import { Mic } from "lucide-react";
import { useRef, useState } from "react";
import { api } from "../api/client";
import { useT } from "../i18n";
import { useStore } from "../store";
import type { AgentResult } from "../types";

export default function MicButton({ onError }: { onError: (e: unknown) => void }) {
  const t = useT();
  const recorder = useRef<MediaRecorder | null>(null);
  const holding = useRef(false);
  const [recording, setRecording] = useState(false);
  const supported = Boolean(navigator.mediaDevices?.getUserMedia);

  async function send(chunks: Blob[]) {
    const { conversationId, addMessage, addResult, setThinking } = useStore.getState();
    const form = new FormData();
    form.append("audio", new Blob(chunks, { type: "audio/webm" }), "voz.webm");
    form.append("conversation_id", conversationId);
    setThinking(true);
    try {
      const result = await api<AgentResult>("/api/voice", { body: form });
      addMessage({ role: "user", text: result.transcript ?? "" });
      addResult(result);
      if (result.audio_url) await new Audio(result.audio_url).play().catch(() => undefined);
    } catch (error) {
      setThinking(false);
      onError(error);
    }
  }

  async function start() {
    holding.current = true;
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      if (!holding.current) return stream.getTracks().forEach((track) => track.stop());
      const media = new MediaRecorder(stream);
      const chunks: Blob[] = [];
      media.ondataavailable = (e) => chunks.push(e.data);
      media.onstop = () => {
        stream.getTracks().forEach((track) => track.stop());
        void send(chunks);
      };
      media.start();
      recorder.current = media;
      setRecording(true);
    } catch (error) {
      onError(error);
    }
  }

  function stop() {
    holding.current = false;
    if (recorder.current?.state === "recording") recorder.current.stop();
    setRecording(false);
  }

  return (
    <button type="button" disabled={!supported} title={t(supported ? "mic.hold" : "mic.unsupported")}
      aria-label={t("mic.hold")} onPointerDown={() => void start()} onPointerUp={stop} onPointerLeave={stop}
      className={`grid size-11 shrink-0 place-items-center rounded-full disabled:opacity-40 ${recording ? "animate-pulse bg-brand text-white" : "bg-soft text-ink"}`}>
      <Mic className="size-[18px]" aria-hidden />
    </button>
  );
}
