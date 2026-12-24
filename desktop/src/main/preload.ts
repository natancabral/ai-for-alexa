import { contextBridge, ipcRenderer } from "electron";

const bridge: DesktopBridge = {
  getUi: () => ipcRenderer.invoke("get-ui"),
  getLang: () => ipcRenderer.invoke("get-ui").then((ui) => ui?.lang),
  setLang: (lang) => ipcRenderer.invoke("set-lang", lang),
  setServer: (url) => ipcRenderer.invoke("set-server", url),
  setPassword: (password, haUser) => ipcRenderer.invoke("set-password", password, haUser),
  back: () => ipcRenderer.invoke("back"),
  showInstall: () => ipcRenderer.invoke("show-install"),
  installState: () => ipcRenderer.invoke("install-state"),
  install: (withHa, alexa, access) => ipcRenderer.invoke("install", withHa, alexa, access),
  showChecklist: () => ipcRenderer.invoke("show-checklist"),
  checklist: () => ipcRenderer.invoke("checklist"),
  canEnableAlexa: () => ipcRenderer.invoke("can-enable-alexa"),
  enableAlexa: (token) => ipcRenderer.invoke("enable-alexa", token),
  openPanel: () => ipcRenderer.invoke("open-panel"),
  onInstall: (step, log) => {
    ipcRenderer.on("install-step", (_event, text: string) => step(text));
    ipcRenderer.on("install-log", (_event, text: string) => log(text));
  },
};

contextBridge.exposeInMainWorld("desktop", bridge);
