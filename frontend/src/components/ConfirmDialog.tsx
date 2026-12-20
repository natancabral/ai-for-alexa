import { useEffect, useState } from "react";
import { api } from "../api/client";
import { useT } from "../i18n";
import { useStore } from "../store";
import type { AgentResult } from "../types";
import { Button, Card, ErrorText } from "./ui";

export default function ConfirmDialog() {
  const t = useT();
  const pending = useStore((s) => s.pending);
  const [now, setNow] = useState(Date.now());
  const [error, setError] = useState<unknown>(null);

  useEffect(() => {
    if (!pending) return;
    setNow(Date.now());
    const timer = window.setInterval(() => setNow(Date.now()), 500);
    return () => window.clearInterval(timer);
  }, [pending]);

  const seconds = pending ? Math.ceil((Date.parse(pending.expires_at) - now) / 1000) : 0;
  useEffect(() => {
    if (pending && seconds <= 0) useStore.getState().setPending(null);
  }, [pending, seconds]);

  if (!pending || seconds <= 0) return null;

  async function answer(approved: boolean) {
    const { setPending, addResult } = useStore.getState();
    setError(null);
    try {
      const result = await api<AgentResult>("/api/confirm", { body: { pending_id: pending!.id, approved } });
      setPending(null);
      addResult(result);
    } catch (e) {
      setError(e);
    }
  }

  return (
    <div className="fixed inset-0 z-20 grid place-items-center bg-black/50 p-4">
      <Card className="w-full max-w-sm space-y-3">
        <div role="alertdialog" aria-labelledby="confirm-title" className="space-y-3">
          <h2 id="confirm-title" className="font-semibold">{t("confirm.title")}</h2>
          <p className="text-sm break-words">{pending.description}</p>
          <p className="text-xs text-muted">{t("confirm.expires", { s: seconds })}</p>
          <ErrorText error={error} />
          <div className="flex justify-end gap-2">
            <Button variant="ghost" onClick={() => void answer(false)}>{t("common.cancel")}</Button>
            <Button onClick={() => void answer(true)}>{t("common.confirm")}</Button>
          </div>
        </div>
      </Card>
    </div>
  );
}
