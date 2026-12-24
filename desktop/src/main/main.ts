import { app, BrowserWindow, dialog, Menu, Tray, ipcMain, nativeImage, session, shell } from "electron";
import type { IpcMainInvokeEvent } from "electron";
import fs from "node:fs";
import path from "node:path";
import { pathToFileURL } from "node:url";
import { evaluate, gather } from "./checklist";
import { isLocal, setHaPassword, setPassword } from "./docker";
import { install, installState } from "./installer";
import { isUiLang, STRINGS, translate, type UiLang } from "./strings";
import { DEFAULT_URL, isOurServer, normalizeUrl, sameOrigin } from "./url";

// Compilado em out/src/main; as telas ficam ao lado, em out/src/pages.
const page = (name: string) => path.join(__dirname, "..", "pages", `${name}.html`);
const OFFLINE = page("offline");
const INSTALL = page("install");
const PASSWORD = page("password");
const CHECKLIST = page("checklist");
const ROOT = path.join(__dirname, "..", "..", ".."); // pasta desktop/
let win: BrowserWindow | null = null;
let tray: Tray | null = null; // a referência impede o coletor de lixo de remover o ícone
let quitting = false;
let server = DEFAULT_URL;
let lang: UiLang = "en";
const t = (key: string) => translate(lang, key);

const messageOf = (error: unknown) => (error instanceof Error ? error.message : String(error));
const configFile = () => path.join(app.getPath("userData"), "config.json");

function loadConfig() {
  let saved: { url?: unknown; lang?: unknown } = {};
  try {
    saved = JSON.parse(fs.readFileSync(configFile(), "utf8"));
  } catch {
    // primeira execução
  }
  server = normalizeUrl(process.env.AFA_URL ?? saved.url) ?? DEFAULT_URL;
  if (isUiLang(saved.lang)) lang = saved.lang;
}

const saveConfig = () => fs.writeFileSync(configFile(), JSON.stringify({ url: server, lang }));

async function open() {
  const target = server;
  const ours = await isOurServer(target);
  if (!win || target !== server) return; // janela fechada ou endereço trocado no meio
  if (!ours) return showOffline();
  win.loadURL(target).catch(() => undefined); // a falha é tratada em did-fail-load
}

function showOffline() {
  void win?.loadFile(OFFLINE, { query: { url: server } });
}

function show() {
  if (!win) return createWindow();
  win.show();
  win.focus();
}

const showPassword = () => (show(), void win?.loadFile(PASSWORD));

const showInstall = () => (show(), void win?.loadFile(INSTALL));

const showChecklist = () => (show(), void win?.loadFile(CHECKLIST));

/** Os pedidos da ponte só valem vindos da tela local correspondente. */
const fromPage = (event: IpcMainInvokeEvent, file: string) => event.senderFrame?.url.startsWith(pathToFileURL(file).href) === true;

/** Links para fora abrem no navegador, nunca dentro do app. */
function openOutside(url: string) {
  if (!/^https?:\/\//.test(url)) return;
  // O registro no terminal mostra se o clique chegou aqui; a falha não pode ficar muda.
  console.log("abrindo no navegador:", url);
  shell.openExternal(url).catch((error) => {
    console.error("não abriu:", messageOf(error));
    dialog.showErrorBox("AI for Alexa", `${url}\n\n${messageOf(error)}`);
  });
}

function createWindow() {
  win = new BrowserWindow({
    width: 980,
    height: 760,
    minWidth: 420,
    minHeight: 520,
    title: "AI for Alexa",
    icon: path.join(ROOT, "build", "icon.png"),
    webPreferences: {
      preload: path.join(__dirname, "preload.js"),
      contextIsolation: true,
      sandbox: true,
      nodeIntegration: false,
    },
  });
  win.webContents.setWindowOpenHandler(({ url }) => {
    openOutside(url);
    return { action: "deny" };
  });
  win.webContents.on("will-navigate", (event, url) => {
    if (sameOrigin(url, server)) return;
    event.preventDefault();
    openOutside(url);
  });
  win.webContents.on("did-fail-load", (_event, code, _text, _url, isMainFrame) => {
    if (isMainFrame && code !== -3) showOffline(); // -3: carregamento cancelado
  });
  // Fechar a janela só esconde: o app continua na bandeja.
  win.on("close", (event) => {
    if (quitting) return;
    event.preventDefault();
    win?.hide();
  });
  win.on("closed", () => (win = null));
  open();
}

function createTray() {
  const icon = nativeImage.createFromPath(path.join(ROOT, "build", "icon.png"));
  tray ??= new Tray(icon.resize({ width: 18, height: 18 }));
  tray.setToolTip("AI for Alexa");
  const atLogin = app.getLoginItemSettings().openAtLogin;
  tray.setContextMenu(
    Menu.buildFromTemplate([
      { label: t("open"), click: show },
      { label: t("reload"), click: () => (show(), open()) },
      { label: t("setPassword"), click: showPassword },
      { label: t("installMenu"), click: showInstall },
      { label: t("checkMenu"), click: showChecklist },
      { label: t("address"), click: () => (show(), showOffline()) },
      {
        label: t("atLogin"),
        type: "checkbox",
        checked: atLogin,
        // Não disponível no Linux.
        visible: process.platform !== "linux",
        click: (item) => app.setLoginItemSettings({ openAtLogin: item.checked }),
      },
      { type: "separator" },
      { label: t("quit"), click: () => app.quit() },
    ]),
  );
}

// Idioma: vale para as telas locais, os menus e o painel.
const fromOurs = (event: IpcMainInvokeEvent) =>
  [OFFLINE, INSTALL, PASSWORD, CHECKLIST].some((file) => fromPage(event, file)) ||
  sameOrigin(event.senderFrame?.url ?? "", server);
ipcMain.handle("get-ui", (event) => (fromOurs(event) ? { lang, strings: STRINGS[lang] } : null));
ipcMain.handle("set-lang", (event, value: unknown) => {
  if (!fromOurs(event) || !isUiLang(value) || value === lang) return;
  lang = value;
  saveConfig();
  createMenu();
  createTray();
});

// A página local de "sem conexão" é a única que pode mudar o endereço.
ipcMain.handle("set-server", (event, text: unknown) => {
  if (!fromPage(event, OFFLINE)) return false;
  const url = normalizeUrl(text);
  if (!url) return false;
  server = url;
  saveConfig();
  open();
  return true;
});

ipcMain.handle("set-password", async (event, password: unknown, haUser: unknown) => {
  if (!fromPage(event, PASSWORD)) return { ok: false, message: t("refused") };
  try {
    // Sem `haUser` é a senha do painel; com texto (mesmo vazio) é a do Home Assistant.
    const message = typeof haUser === "string"
      ? await setHaPassword(haUser, String(password))
      : await setPassword(server, String(password));
    return { ok: true, message };
  } catch (error) {
    return { ok: false, message: t(messageOf(error)) };
  }
});
ipcMain.handle("back", (event) => fromPage(event, PASSWORD) && open());

// Código do servidor: empacotado com o app, ou o próprio repositório em desenvolvimento.
const sourceDir = () =>
  app.isPackaged ? path.join(process.resourcesPath, "server") : path.join(ROOT, "..");

let installing = false;
/** O que a tela de instalação manda sobre o túnel; qualquer outra forma vira endereço temporário. */
function alexaAccess(value: unknown): { mode: "quick" | "domain"; token: string; domain: string } {
  const v = (value ?? {}) as Record<string, unknown>;
  const text = (key: string) => (typeof v[key] === "string" ? (v[key] as string).slice(0, 4096) : "");
  return { mode: v.mode === "domain" ? "domain" : "quick", token: text("token"), domain: text("domain") };
}
const serverDir = () => path.join(app.getPath("userData"), "server");
ipcMain.handle("install-state", (event) => (fromPage(event, INSTALL) ? installState(serverDir()) : null));
ipcMain.handle("install", async (event, withHa: unknown, alexa: unknown, choice: unknown) => {
  if (!fromPage(event, INSTALL)) return { ok: false, message: t("refused") };
  if (installing) return { ok: false, message: t("busy") };
  installing = true;
  const send = (channel: string) => (text: string) => event.sender.isDestroyed() || event.sender.send(channel, text);
  try {
    const { url, haPort, alexa: access } = await install({
      dir: serverDir(),
      source: sourceDir(),
      withHa: withHa === true,
      alexa: alexa === true,
      ...alexaAccess(choice),
      say: (key) => send("install-step")(t(key)),
      log: send("install-log"),
    });
    server = url;
    saveConfig();
    // Endereço que o assistente deve usar para o Home Assistant instalado junto.
    const ha = haPort && (process.platform === "linux" ? "http://localhost:8123" : "http://homeassistant:8123");
    return { ok: true, url, ha: ha || null, alexa: access };
  } catch (error) {
    return { ok: false, message: t(messageOf(error)) };
  } finally {
    installing = false;
  }
});
// O painel pede o túnel; só vale para o servidor que este app instalou, e com um "sim" numa janela do sistema.
const canEnableAlexa = (event: IpcMainInvokeEvent) =>
  sameOrigin(event.senderFrame?.url ?? "", server) && isLocal(server) && installState(serverDir()).installed;
ipcMain.handle("can-enable-alexa", canEnableAlexa);
ipcMain.handle("enable-alexa", async (event, token: unknown) => {
  if (!win || !canEnableAlexa(event)) return { ok: false, message: t("refused") };
  if (installing) return { ok: false, message: t("busy") };
  installing = true;
  try {
    const { response } = await dialog.showMessageBox(win, {
      type: "question",
      message: t("confirmTunnel"),
      detail: t("alexaHint"),
      buttons: [t("allow"), t("cancel")],
      defaultId: 0,
      cancelId: 1,
    });
    if (response !== 0) return { ok: false, message: "" };
    const { alexa } = await install({
      dir: serverDir(),
      source: sourceDir(),
      withHa: installState(serverDir()).withHa,
      alexa: true,
      token: typeof token === "string" ? token : "",
      say: () => undefined,
      log: (line) => console.log(line),
    });
    return { ok: true, url: alexa?.url ?? null, tunnel: alexa?.tunnel ?? "quick" };
  } catch (error) {
    return { ok: false, message: t(messageOf(error)) };
  } finally {
    installing = false;
  }
});
ipcMain.handle("open-panel", (event) => (fromPage(event, INSTALL) || fromPage(event, CHECKLIST)) && open());
ipcMain.handle("show-checklist", (event) => fromPage(event, INSTALL) && showChecklist());
ipcMain.handle("checklist", async (event) => (fromPage(event, CHECKLIST) ? evaluate(await gather(serverDir())) : null));
ipcMain.handle("show-install", (event) => (fromPage(event, OFFLINE) || fromPage(event, CHECKLIST)) && showInstall());

function createMenu() {
  const items: Electron.MenuItemConstructorOptions[] = [
    { label: t("installMenu"), click: showInstall },
    { label: t("checkMenu"), click: showChecklist },
    { label: t("setPassword"), click: showPassword },
    { label: t("backToPanel"), click: () => (show(), open()) },
  ];
  Menu.setApplicationMenu(
    Menu.buildFromTemplate([
      ...(process.platform === "darwin" ? [{ role: "appMenu" as const }] : []),
      { label: t("account"), submenu: items },
      { role: "editMenu" }, // copiar e colar
      { role: "viewMenu" },
      { role: "windowMenu" },
    ]),
  );
}

if (!app.requestSingleInstanceLock()) {
  app.quit();
} else {
  app.on("second-instance", show);
  app.on("activate", show);
  app.on("before-quit", () => (quitting = true));
  app.on("window-all-closed", () => undefined);
  void app.whenReady().then(() => {
    loadConfig();
    session.defaultSession.setPermissionRequestHandler((contents, permission, done, details) => {
      const audioOnly = !("mediaTypes" in details && details.mediaTypes?.includes("video"));
      // Microfone (chat por voz) e escrita na área de transferência (botões "Copiar").
      const allowed = (permission === "media" && audioOnly) || permission === "clipboard-sanitized-write";
      done(allowed && sameOrigin(contents.getURL(), server));
    });
    createMenu();
    createWindow();
    createTray();
  });
}
