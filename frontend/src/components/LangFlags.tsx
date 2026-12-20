import { Globe } from "lucide-react";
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

/** Botão com o idioma atual; os demais abrem num menu. */
export default function LangFlags() {
  const t = useT();
  const { lang, setLang } = useLang();
  const [open, setOpen] = useState(false);

  return (
    <div className="relative shrink-0"
      onBlur={(e) => { if (!e.currentTarget.contains(e.relatedTarget)) setOpen(false); }}
      onKeyDown={(e) => { if (e.key === "Escape") setOpen(false); }}>
      {/* preventDefault no mouseDown: o Safari não foca botões no clique, e o onBlur fecharia o menu. */}
      <button type="button" title={t("lang.label")} aria-label={`${t("lang.label")}: ${FLAGS[lang].name}`} aria-expanded={open}
        onMouseDown={(e) => { e.preventDefault(); e.currentTarget.focus(); }} onClick={() => setOpen(!open)}
        className="flex h-11 items-center gap-2 rounded-full border border-line bg-surface px-4 text-[13px] font-medium">
        <Globe className="size-4" strokeWidth={1.8} aria-hidden />{lang.toUpperCase()}
      </button>
      {open && (
        <div className="absolute right-0 z-10 mt-1 rounded-[14px] border border-line bg-surface p-1 shadow-lg">
          {UI_LANGS.map((code) => (
            <button key={code} type="button" aria-pressed={lang === code} onMouseDown={(e) => e.preventDefault()}
              onClick={() => { setLang(code); setOpen(false); }}
              className={`flex min-h-11 w-full items-center gap-2 rounded-[10px] px-3 text-sm whitespace-nowrap ${lang === code ? "bg-soft" : "hover:bg-soft"}`}>
              {flag(code)}{FLAGS[code].name}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}
