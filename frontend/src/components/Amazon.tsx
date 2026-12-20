import type { ReactNode } from "react";
import { useT } from "../i18n";

export const CONSOLE = "https://developer.amazon.com/alexa/console/ask";

/** Link para o site e o caminho até a tela, para quem já está com ele aberto. */
export function Go({ path }: { path: string[] }) {
  const t = useT();
  return (
    <div className="space-y-2 rounded-[14px] border border-line p-3">
      <a className="link block text-base font-semibold" href={CONSOLE} target="_blank" rel="noreferrer">{t("al.openAmazon")} ↗</a>
      <p className="flex flex-wrap items-center gap-1.5 text-sm">
        <span className="text-muted">{t("al.path")}</span>
        {path.map((part, i) => (
          <span key={part} className="flex items-center gap-1.5">
            {i > 0 && <span aria-hidden>→</span>}
            <code className="rounded-md bg-soft px-2 py-0.5 text-[13px]">{part}</code>
          </span>
        ))}
      </p>
    </div>
  );
}

// Os textos dos desenhos ficam em inglês, como no site da Amazon.
function Hot({ on, children, className = "" }: { on?: boolean; children: ReactNode; className?: string }) {
  return (
    <span className={`inline-block rounded-md border px-2 py-1 ${on ? "border-brand font-semibold text-ink ring-2 ring-brand" : "border-line text-muted"} ${className}`}>
      {on && <span aria-hidden>👉 </span>}{children}
    </span>
  );
}

const MENU = ["Invocations", "Interaction Model", "JSON Editor", "Endpoint"];
const TABS = ["Build", "Code", "Test"];

function Window({ tab, menu, children }: { tab?: string; menu?: string; children: ReactNode }) {
  const t = useT();
  return (
    <figure className="space-y-1">
      <div aria-hidden className="overflow-hidden rounded-[14px] border border-line-input bg-surface font-mono text-xs">
        <div className="flex items-center gap-1.5 border-b border-line bg-soft px-3 py-1.5 text-muted">
          <span className="size-2 rounded-full bg-line-input" /><span className="size-2 rounded-full bg-line-input" />
          <span className="ml-1 truncate">developer.amazon.com</span>
        </div>
        {tab && (
          <div className="flex gap-2 border-b border-line px-3 py-2">
            {TABS.map((name) => <span key={name} className={name === tab ? "border-b-2 border-ink font-semibold" : "text-muted"}>{name}</span>)}
          </div>
        )}
        <div className="flex">
          {menu && (
            <div className="flex w-36 shrink-0 flex-col items-start gap-1.5 border-r border-line p-2">
              {MENU.map((name) => <Hot key={name} on={name === menu}>{name}</Hot>)}
            </div>
          )}
          <div className="flex min-w-0 flex-1 flex-col items-start gap-2 p-3">{children}</div>
        </div>
      </div>
      <figcaption className="text-xs text-faint">{t("al.drawing")}</figcaption>
    </figure>
  );
}

export type Shot = "create" | "options" | "json" | "endpoint" | "skillId" | "test";

export function Screen({ shot, address = "https://…/alexa" }: { shot: Shot; address?: string }) {
  if (shot === "create") return (
    <Window>
      <div className="flex w-full items-center justify-between gap-2"><b>Alexa Skills</b><Hot on>Create Skill</Hot></div>
    </Window>
  );
  if (shot === "options") return (
    <Window>
      {[["Name", "Jarvis Casa"], ["Locale", "Portuguese (BR)"], ["Experience", "Other"], ["Model", "Custom"], ["Hosting", "Provision your own"], ["Template", "Start from Scratch"]].map(([label, value]) => (
        <div key={label} className="flex flex-wrap items-center gap-2"><span className="w-20 text-muted">{label}</span><Hot on>{value}</Hot></div>
      ))}
    </Window>
  );
  if (shot === "json") return (
    <Window tab="Build" menu="JSON Editor">
      <div className="flex gap-2"><Hot on>Save</Hot><Hot on>Build Skill</Hot></div>
      <Hot on className="w-full py-4 text-center">{"{ Ctrl+A → Ctrl+V }"}</Hot>
    </Window>
  );
  if (shot === "endpoint") return (
    <Window tab="Build" menu="Endpoint">
      <span className="text-muted">○ AWS Lambda ARN</span>
      <Hot on>● HTTPS</Hot>
      <span className="text-muted">Default Region</span>
      <Hot on className="w-full break-all">{address}</Hot>
      <Hot on className="w-full">…sub-domain of a domain that has a wildcard certificate… ▾</Hot>
      <Hot on>Save Endpoints</Hot>
    </Window>
  );
  if (shot === "skillId") return (
    <Window>
      <b>Alexa Skills</b>
      <div className="flex w-full flex-wrap items-center gap-2 border-t border-line pt-2"><span>Jarvis Casa</span><Hot on>Copy Skill ID</Hot></div>
    </Window>
  );
  return (
    <Window tab="Test">
      <div className="flex flex-wrap items-center gap-2"><span className="text-muted">Skill testing is enabled in:</span><Hot on>Development ▾</Hot></div>
      <Hot on className="w-full">abrir jarvis ⏎</Hot>
    </Window>
  );
}
