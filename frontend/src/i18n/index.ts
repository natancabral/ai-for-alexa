import { create } from "zustand";
import en from "./en.json";
import es from "./es.json";
import fr from "./fr.json";
import pt from "./pt-BR.json";

export const UI_LANGS = ["en", "pt-BR", "es", "fr"] as const;
/** Idioma da interface. O idioma em que a IA e a Alexa respondem é outro (`Lang`, no servidor). */
export type UiLang = (typeof UI_LANGS)[number];

const dictionaries: Record<UiLang, Record<string, string>> = { en, "pt-BR": pt, es, fr };
const STORAGE_KEY = "afa_lang";

const isUiLang = (value: unknown): value is UiLang => UI_LANGS.includes(value as UiLang);

/** Ponte do app de desktop, que mantém o mesmo idioma nos menus e telas locais. */
const desktop = () =>
  (globalThis as { desktop?: { getLang?: () => Promise<string>; setLang?: (lang: string) => unknown } }).desktop;

function stored(): UiLang {
  const value = globalThis.localStorage?.getItem(STORAGE_KEY);
  return isUiLang(value) ? value : "en";
}

export const useLang = create<{ lang: UiLang; setLang: (lang: UiLang) => void }>((set) => ({
  lang: stored(),
  setLang: (lang) => {
    globalThis.localStorage?.setItem(STORAGE_KEY, lang);
    if (globalThis.document) document.documentElement.lang = lang;
    void desktop()?.setLang?.(lang);
    set({ lang });
  },
}));

void desktop()
  ?.getLang?.()
  .then((lang) => isUiLang(lang) && useLang.getState().setLang(lang));

export function translate(lang: UiLang, key: string, vars: Record<string, string | number> = {}): string {
  const text = dictionaries[lang][key] ?? key;
  return text.replace(/\{(\w+)\}/g, (_, name: string) => String(vars[name] ?? ""));
}

export function useT() {
  const lang = useLang((s) => s.lang);
  return (key: string, vars?: Record<string, string | number>) => translate(lang, key, vars);
}
