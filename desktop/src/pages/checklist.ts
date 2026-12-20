{
  const byId = <T extends HTMLElement = HTMLButtonElement>(id: string) => document.getElementById(id) as T;
  const MARK = { ok: "✅", fail: "❌", warn: "⚠️" };

  function add(list: HTMLElement, title: string, note?: string, extra?: string) {
    const row = list.appendChild(document.createElement("li"));
    row.appendChild(document.createElement("strong")).textContent = title;
    if (note) row.appendChild(document.createElement("p")).textContent = note;
    if (extra) row.appendChild(document.createElement("code")).textContent = extra;
  }

  async function check() {
    const list = byId<HTMLElement>("list");
    byId("again").disabled = true;
    await applyLang();
    list.replaceChildren();
    add(list, t("checking"));
    const items = (await window.desktop.checklist()) ?? [];
    list.replaceChildren();
    for (const { id, status, note, extra } of items)
      add(list, `${MARK[status]} ${t(`check_${id}`)}`, status === "ok" ? undefined : t(note), extra);
    byId("again").disabled = false;
  }

  byId("again").addEventListener("click", () => void check());
  byId("install").addEventListener("click", () => window.desktop.showInstall());
  byId("open").addEventListener("click", () => window.desktop.openPanel());
  void check();
}
