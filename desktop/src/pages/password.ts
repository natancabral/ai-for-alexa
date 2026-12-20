{
  const byId = <T extends HTMLElement = HTMLInputElement>(id: string) => document.getElementById(id) as T;
  const say = (text: string) => (byId<HTMLElement>("status").textContent = text);
  const form = document.querySelector("form")!;

  const target = byId<HTMLSelectElement>("target");
  target.addEventListener("change", () => {
    const ha = target.value === "ha";
    byId("user").hidden = !ha;
    const hint = byId<HTMLElement>("hint");
    hint.dataset.t = ha ? "haPasswordHint" : "passwordHint";
    hint.textContent = t(hint.dataset.t);
    say("");
  });

  form.addEventListener("submit", async (event) => {
    event.preventDefault();
    if (byId("password").value !== byId("again").value) return say(t("mismatch"));
    byId<HTMLButtonElement>("save").disabled = true;
    say(t("saving"));
    const ha = target.value === "ha";
    const result = await window.desktop.setPassword(byId("password").value, ha ? byId("user").value : undefined);
    byId<HTMLButtonElement>("save").disabled = false;
    if (!result.ok) return say(result.message);
    byId("password").value = byId("again").value = "";
    say(`${t(ha ? "haPasswordChanged" : "passwordChanged")} “${result.message}”.`);
  });
  byId<HTMLButtonElement>("back").addEventListener("click", () => window.desktop.back());
}
