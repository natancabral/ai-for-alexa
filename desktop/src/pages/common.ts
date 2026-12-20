// Carregado antes do script de cada tela: textos no idioma atual e as bandeiras.
let strings: Record<string, string> = {};
const t = (key: string) => strings[key] ?? key;

const FLAGS: [lang: string, name: string, art: string][] = [
  ["en", "English", '<path fill="#012169" d="M0 0h24v16H0z"/><path stroke="#fff" stroke-width="3.2" d="M0 0l24 16M24 0L0 16"/><path stroke="#c8102e" stroke-width="1.4" d="M0 0l24 16M24 0L0 16"/><path stroke="#fff" stroke-width="5.4" d="M12 0v16M0 8h24"/><path stroke="#c8102e" stroke-width="3.2" d="M12 0v16M0 8h24"/>'],
  ["pt-BR", "Português", '<path fill="#009b3a" d="M0 0h24v16H0z"/><path fill="#fedf00" d="M12 2l10 6-10 6L2 8z"/><circle cx="12" cy="8" r="3.4" fill="#002776"/>'],
  ["es", "Español", '<path fill="#aa151b" d="M0 0h24v16H0z"/><path fill="#f1bf00" d="M0 4h24v8H0z"/>'],
  ["fr", "Français", '<path fill="#fff" d="M0 0h24v16H0z"/><path fill="#0055a4" d="M0 0h8v16H0z"/><path fill="#ef4135" d="M16 0h8v16h-8z"/>'],
];

async function applyLang() {
  const ui = await window.desktop.getUi();
  if (!ui) return;
  strings = ui.strings;
  document.documentElement.lang = ui.lang;
  for (const el of document.querySelectorAll<HTMLElement>("[data-t]")) el.textContent = t(el.dataset.t!);
  for (const el of document.querySelectorAll<HTMLInputElement>("[data-label]")) {
    el.setAttribute("aria-label", t(el.dataset.label!));
    el.placeholder = t(el.dataset.label!);
  }
  const flags = document.querySelector("#flags")!;
  flags.replaceChildren(
    ...FLAGS.map(([lang, name, art]) => {
      const button = document.createElement("button");
      button.type = "button";
      button.className = "flag";
      button.title = name;
      button.setAttribute("aria-label", name);
      button.setAttribute("aria-pressed", String(lang === ui.lang));
      button.innerHTML = `<svg viewBox="0 0 24 16" width="24" height="16" aria-hidden="true">${art}</svg>`;
      button.addEventListener("click", async () => {
        await window.desktop.setLang(lang);
        await applyLang();
      });
      return button;
    }),
  );
}

void applyLang();
