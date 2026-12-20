// Contrato entre o preload e as telas locais.
type Result = { ok: true; message: string } | { ok: false; message: string };
type AlexaAccess = { tunnel: "quick" | "token"; url: string | null } | null;
type InstallResult = { ok: true; url: string; ha: string | null; alexa: AlexaAccess } | { ok: false; message: string };

interface Ui {
  lang: string;
  strings: Record<string, string>;
}

interface DesktopBridge {
  getUi(): Promise<Ui | null>;
  getLang(): Promise<string | undefined>;
  setLang(lang: string): Promise<unknown>;
  setServer(url: string): Promise<boolean>;
  setPassword(password: string, haUser?: string): Promise<Result>;
  back(): Promise<unknown>;
  showInstall(): Promise<unknown>;
  installState(): Promise<{ alexa: boolean } | null>;
  install(withHa: boolean, alexa: boolean, token: string): Promise<InstallResult>;
  openPanel(): Promise<unknown>;
  showChecklist(): Promise<unknown>;
  checklist(): Promise<{ id: string; status: "ok" | "fail" | "warn"; note: string; extra?: string }[] | null>;
  onInstall(step: (text: string) => void, log: (text: string) => void): void;
}

interface Window {
  desktop: DesktopBridge;
}
