{
  const input = document.querySelector<HTMLInputElement>("#url")!;
  input.value = new URLSearchParams(location.search).get("url") ?? "";
  document.querySelector("form")!.addEventListener("submit", async (event) => {
    event.preventDefault();
    const ok = await window.desktop.setServer(input.value);
    document.querySelector("#error")!.textContent = ok ? "" : t("invalidAddress");
  });
  document.querySelector("#install")!.addEventListener("click", () => window.desktop.showInstall());
}
