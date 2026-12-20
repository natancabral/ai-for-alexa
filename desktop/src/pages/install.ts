{
  const byId = <T extends HTMLElement = HTMLButtonElement>(id: string) => document.getElementById(id) as T;
  const say = (text: string) => (byId<HTMLElement>("step").textContent = text);

  const box = byId<HTMLInputElement>("alexa");
  const toggle = () => (byId<HTMLElement>("tunnel").hidden = !box.checked);
  box.addEventListener("change", toggle);
  void window.desktop.installState().then((state) => {
    // Numa instalação nova o túnel já vem marcado: é o que a Alexa precisa.
    box.checked = state?.installed ? state.alexa : true;
    toggle();
  });
  window.desktop.onInstall(say, (line) => (byId<HTMLElement>("log").textContent = line));
  document.querySelector("form")!.addEventListener("submit", async (event) => {
    event.preventDefault();
    byId("start").disabled = true;
    const token = byId<HTMLInputElement>("token").value;
    const result = await window.desktop.install(byId<HTMLInputElement>("ha").checked, box.checked, token);
    byId<HTMLElement>("log").textContent = "";
    if (!result.ok) {
      byId("start").disabled = false;
      return say(result.message);
    }
    byId("start").hidden = true;
    byId("open").hidden = false;
    byId("check").hidden = false;
    say(result.ha ? `${t("doneHa")} ${result.ha}` : t("done"));
    if (!result.alexa) return;
    const { tunnel, url } = result.alexa;
    const note = tunnel === "token" ? t("alexaDomain") : url ? `${t("alexaEndpoint")} ${url}` : t("alexaNoUrl");
    byId<HTMLElement>("endpoint").textContent = `${note} ${t("alexaNext")}`;
  });
  byId("check").addEventListener("click", () => window.desktop.showChecklist());
  byId("open").addEventListener("click", () => window.desktop.openPanel());
}
