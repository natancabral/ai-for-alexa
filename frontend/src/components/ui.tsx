/* Componentes básicos do painel. */
import type { ButtonHTMLAttributes, InputHTMLAttributes, ReactNode, SelectHTMLAttributes } from "react";

const field =
  "w-full min-w-0 h-12 rounded-xl border border-line-input bg-surface px-3.5 text-sm font-medium outline-none placeholder:font-normal placeholder:text-muted focus:border-ink";

const BUTTON = {
  primary: "border-ink bg-ink text-surface hover:opacity-85",
  ghost: "border-line-input bg-surface text-ink hover:border-ink",
  danger: "border-danger bg-danger text-surface hover:opacity-85",
};

export function Button({ variant = "primary", className = "", ...props }:
  ButtonHTMLAttributes<HTMLButtonElement> & { variant?: keyof typeof BUTTON }) {
  return <button type="button" className={`inline-flex min-h-11 items-center justify-center gap-2 rounded-full border px-[18px] text-sm font-medium whitespace-nowrap transition disabled:opacity-40 ${BUTTON[variant]} ${className}`} {...props} />;
}

export function Card({ children, className = "" }: { children: ReactNode; className?: string }) {
  return <div className={`rounded-[14px] border border-line bg-surface p-5 ${className}`}>{children}</div>;
}

/** Linha de configuração: título à esquerda e controles à direita. */
export function Section({ title, hint, children }: { title: string; hint?: string; children: ReactNode }) {
  return (
    <section className="grid grid-cols-[minmax(0,1fr)] gap-x-12 gap-y-4 py-8 sm:grid-cols-[minmax(0,240px)_minmax(0,1fr)]">
      <div>
        <h2 className="text-base font-semibold">{title}</h2>
        {hint && <p className="mt-1.5 text-sm leading-[21px] text-muted">{hint}</p>}
      </div>
      <div className="min-w-0 space-y-3">{children}</div>
    </section>
  );
}

/** Abas com sublinhado. */
export function Tabs<T extends string>({ label, tabs, value, onChange }: {
  label: string;
  tabs: readonly (readonly [T, string])[];
  value: T;
  onChange: (value: T) => void;
}) {
  return (
    <div role="tablist" aria-label={label} className="flex flex-wrap gap-x-5 border-b border-line">
      {tabs.map(([name, text]) => (
        <button key={name} type="button" role="tab" aria-selected={value === name} onClick={() => onChange(name)}
          className={`-mb-px h-11 border-b-2 px-0.5 text-sm font-medium first-letter:uppercase ${value === name ? "border-ink text-ink" : "border-transparent text-muted hover:text-ink"}`}>
          {text}
        </button>
      ))}
    </div>
  );
}

export function Switch({ label, checked, onChange }: { label: string; checked: boolean; onChange: (v: boolean) => void }) {
  return (
    <div className="flex min-h-11 items-center justify-between gap-4">
      <span className="text-[15px] font-medium">{label}</span>
      <button type="button" role="switch" aria-checked={checked} aria-label={label} onClick={() => onChange(!checked)}
        className={`flex h-7 w-12 shrink-0 rounded-full p-[3px] ${checked ? "justify-end bg-ink" : "justify-start bg-toggle-off"}`}>
        <span className="size-[22px] rounded-full bg-surface" />
      </button>
    </div>
  );
}

export function Input({ label, className = "", ...props }: InputHTMLAttributes<HTMLInputElement> & { label?: string }) {
  return (
    <label className="block w-full">
      {label && <span className="mb-2 block text-[13px] font-medium text-ink-2">{label}</span>}
      <input className={`${field} ${className}`} {...props} />
    </label>
  );
}

export function Select({ label, children, ...props }: SelectHTMLAttributes<HTMLSelectElement> & { label?: string }) {
  return (
    <label className="block min-w-0">
      {label && <span className="mb-2 block text-[13px] font-medium text-ink-2">{label}</span>}
      <select className={field} {...props}>{children}</select>
    </label>
  );
}

export function Check({ label, checked, onChange }: { label: string; checked: boolean; onChange: (v: boolean) => void }) {
  return (
    <label className="flex min-h-11 items-center gap-3 text-sm">
      <input type="checkbox" className="size-4 shrink-0 accent-ink" checked={checked} onChange={(e) => onChange(e.target.checked)} />
      <span className="min-w-0 break-words">{label}</span>
    </label>
  );
}

export function ErrorText({ error }: { error: unknown }) {
  if (!error) return null;
  return <p role="alert" className="text-sm text-danger">{error instanceof Error ? error.message : String(error)}</p>;
}
