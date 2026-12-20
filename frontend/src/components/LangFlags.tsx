import { useState, type ReactNode } from "react";
import { UI_LANGS, useLang, useT, type UiLang } from "../i18n";

// SVG em vez de emoji: o Windows não desenha bandeiras emoji.
const FLAGS: Record<UiLang, { name: string; art: ReactNode }> = {
  en: {
    name: "English",
    art: (
      <>
        <path fill="#012169" d="M0 0h24v16H0z" />
        <path stroke="#fff" strokeWidth="3.2" d="M0 0l24 16M24 0L0 16" />
        <path stroke="#c8102e" strokeWidth="1.4" d="M0 0l24 16M24 0L0 16" />
        <path stroke="#fff" strokeWidth="5.4" d="M12 0v16M0 8h24" />
        <path stroke="#c8102e" strokeWidth="3.2" d="M12 0v16M0 8h24" />
      </>
    ),
  },
  "pt-BR": {
    name: "Português",
    art: (
      <>
        <path fill="#009b3a" d="M0 0h24v16H0z" />
        <path fill="#fedf00" d="M12 2l10 6-10 6L2 8z" />
        <circle cx="12" cy="8" r="3.4" fill="#002776" />
      </>
    ),
  },
  es: {
    name: "Español",
    art: (
      <>
        <path fill="#aa151b" d="M0 0h24v16H0z" />
        <path fill="#f1bf00" d="M0 4h24v8H0z" />
      </>
    ),
  },
  fr: {
    name: "Français",
    art: (
      <>
        <path fill="#fff" d="M0 0h24v16H0z" />
        <path fill="#0055a4" d="M0 0h8v16H0z" />
        <path fill="#ef4135" d="M16 0h8v16h-8z" />
      </>
    ),
  },
};

const flag = (code: UiLang) => <svg viewBox="0 0 24 16" className="h-3.5 w-5 rounded-sm" aria-hidden>{FLAGS[code].art}</svg>;

/** `compact`: só a bandeira atual; as demais abrem num menu. */
export default function LangFlags({ compact = false }: { compact?: boolean }) {
  const t = useT();
  const { lang, setLang } = useLang();
  const [open, setOpen] = useState(false);

  if (compact) {
    return (
      <div className="relative shrink-0"
        onBlur={(e) => { if (!e.currentTarget.contains(e.relatedTarget)) setOpen(false); }}
        onKeyDown={(e) => { if (e.key === "Escape") setOpen(false); }}>
        {/* preventDefault no mouseDown: o Safari não foca botões no clique, e o onBlur fecharia o menu. */}
        <button type="button" title={t("lang.label")} aria-label={`${t("lang.label")}: ${FLAGS[lang].name}`} aria-expanded={open}
          onMouseDown={(e) => { e.preventDefault(); e.currentTarget.focus(); }} onClick={() => setOpen(!open)}
          className="rounded-2xl px-2 py-2 hover:bg-soft">
          {flag(lang)}
        </button>
        {open && (
          <div className="absolute right-0 z-10 mt-1 rounded-2xl border border-line bg-surface p-1 shadow-lg ">
            {UI_LANGS.map((code) => (
              <button key={code} type="button" aria-pressed={lang === code} onMouseDown={(e) => e.preventDefault()}
                onClick={() => { setLang(code); setOpen(false); }}
                className={`flex w-full items-center gap-2 rounded-md px-2 py-1.5 text-sm whitespace-nowrap ${lang === code ? "bg-soft" : "hover:bg-soft"}`}>
                {flag(code)}{FLAGS[code].name}
              </button>
            ))}
          </div>
        )}
      </div>
    );
  }

  return (
    <div role="group" aria-label={t("lang.label")} className="flex shrink-0 gap-1">
      {UI_LANGS.map((code) => (
        <button key={code} type="button" title={FLAGS[code].name} aria-label={FLAGS[code].name} aria-pressed={lang === code}
          onClick={() => setLang(code)} className={`rounded p-0.5 ${lang === code ? "ring-2 ring-brand" : "opacity-50 hover:opacity-100"}`}>
          {flag(code)}
        </button>
      ))}
    </div>
  );
}
