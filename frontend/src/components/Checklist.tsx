import { useQuery } from "@tanstack/react-query";
import { api } from "../api/client";
import { useT } from "../i18n";
import { Button, ErrorText, Section } from "./ui";

interface Item { id: string; status: "ok" | "fail" | "warn"; note: string; extra: string }

const MARK = { ok: ["✓", "text-success"], fail: ["✕", "text-danger"], warn: ["!", "text-warning"] } as const;

export default function Checklist() {
  const t = useT();
  const items = useQuery({ queryKey: ["checklist"], queryFn: () => api<Item[]>("/api/checklist"), staleTime: 0 });
  return (
    <Section title={t("check.title")} hint={t("check.hint")}>
      <ul className="space-y-3">
        {items.data?.map((item) => {
          const [mark, color] = MARK[item.status];
          return (
            <li key={item.id} className="flex gap-3 text-sm">
              <span aria-label={item.status} className={`font-semibold ${color}`}>{mark}</span>
              <div className="min-w-0 flex-1">
                <p className="font-medium">{t(`check.${item.id}`)}</p>
                {item.note !== "ok" && <p className="text-muted">{t(`check.fix.${item.note}`)}</p>}
                {item.extra && <code className="block break-all text-xs text-muted">{item.extra}</code>}
              </div>
            </li>
          );
        })}
      </ul>
      <ErrorText error={items.error} />
      <Button variant="ghost" disabled={items.isFetching} onClick={() => void items.refetch()}>
        {t(items.isFetching ? "common.loading" : "check.again")}
      </Button>
    </Section>
  );
}
