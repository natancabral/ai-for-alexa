import { useT } from "../i18n";
import { useStore } from "../store";

const COLORS: Record<string, string> = {
  ok: "text-emerald-600", confirmed: "text-emerald-600", pending: "text-amber-500",
  error: "text-red-600", denied: "text-red-600", cancelled: "text-muted",
};

export default function ActionLog() {
  const t = useT();
  const logs = useStore((s) => s.logs);
  return (
    <div className="overflow-y-auto text-xs">
      {logs.length === 0 && <p className="text-muted">{t("log.empty")}</p>}
      <ul className="space-y-1">
        {logs.map((log) => (
          <li key={log.id} className="flex gap-2 border-b border-line py-1 ">
            <span className="text-muted">{log.source}</span>
            <span className="font-medium">{log.tool}</span>
            <span className="min-w-0 flex-1 truncate text-muted">{JSON.stringify(log.args)}</span>
            <span className={COLORS[log.status]}>{log.status}</span>
            <span className="text-muted">{log.latency_ms}ms</span>
          </li>
        ))}
      </ul>
    </div>
  );
}
