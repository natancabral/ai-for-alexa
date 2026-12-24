{
  const byId = <T extends HTMLElement = HTMLButtonElement>(id: string) => document.getElementById(id) as T;
  const say = (text: string) => (byId<HTMLElement>("step").textContent = text);

  const box = byId<HTMLInputElement>("alexa");
  const domainMode = byId<HTMLInputElement>("mode-domain");
  const token = byId<HTMLInputElement>("token");
  const toggle = () => {
    byId<HTMLElement>("tunnel").hidden = !box.checked;
    byId<HTMLElement>("domain-box").hidden = !domainMode.checked;
  };
  for (const input of [box, domainMode, byId<HTMLInputElement>("mode-quick")]) input.addEventListener("change", toggle);
  void window.desktop.installState().then((state) => {
    // Numa instalação nova o túnel já vem marcado: é o que a Alexa precisa.
    box.checked = state?.installed ? state.alexa : true;
    if (state?.mode === "domain") {
      domainMode.checked = true;
      byId<HTMLInputElement>("domain").value = state.domain;
      // O token já está salvo no servidor: vazio mantém o mesmo.
      token.setAttribute("data-label", "alexaTokenSaved");
      token.placeholder = t("alexaTokenSaved");
      token.setAttribute("aria-label", token.placeholder);
    }
    toggle();
  });
  window.desktop.onInstall(say, (line) => (byId<HTMLElement>("log").textContent = line));
  document.querySelector("form")!.addEventListener("submit", async (event) => {
    event.preventDefault();
    byId("start").disabled = true;
    const result = await window.desktop.install(byId<HTMLInputElement>("ha").checked, box.checked, {
      mode: domainMode.checked ? "domain" : "quick",
      token: token.value,
      domain: byId<HTMLInputElement>("domain").value,
    });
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
    const note = url ? `${t("alexaEndpoint")} ${url}` : tunnel === "token" ? t("alexaDomain") : t("alexaNoUrl");
    byId<HTMLElement>("endpoint").textContent = `${note} ${t("alexaNext")}`;
  });
  byId("check").addEventListener("click", () => window.desktop.showChecklist());
  byId("open").addEventListener("click", () => window.desktop.openPanel());
}
