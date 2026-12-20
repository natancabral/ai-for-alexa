/* Componentes básicos no estilo shadcn/ui. */
import type { ButtonHTMLAttributes, InputHTMLAttributes, ReactNode, SelectHTMLAttributes } from "react";

const field =
  "w-full rounded-2xl border border-transparent bg-soft px-4 py-3 text-sm outline-none placeholder:text-muted focus:border-brand";

export function Button({ variant = "primary", className = "", ...props }:
  ButtonHTMLAttributes<HTMLButtonElement> & { variant?: "primary" | "ghost" }) {
  const look = variant === "primary" ? "bg-brand text-white hover:bg-brand-strong" : "bg-soft text-ink hover:bg-line";
  return <button type="button" className={`rounded-2xl px-5 py-3 text-sm font-medium transition-colors disabled:opacity-40 ${look} ${className}`} {...props} />;
}

export function Card({ children, className = "" }: { children: ReactNode; className?: string }) {
  return <div className={`rounded-3xl bg-surface p-5 ${className}`}>{children}</div>;
}

/** Filtro ou aba em formato de pílula. */
export function Chip({ active, className = "", ...props }: ButtonHTMLAttributes<HTMLButtonElement> & { active: boolean }) {
  const look = active ? "border-brand bg-brand text-white" : "border-line bg-surface hover:bg-soft";
  return <button type="button" className={`shrink-0 rounded-full border px-4 py-2 text-sm font-medium whitespace-nowrap transition-colors ${look} ${className}`} {...props} />;
}

export function Input({ label, className = "", ...props }: InputHTMLAttributes<HTMLInputElement> & { label?: string }) {
  return (
    <label className="block w-full">
      {label && <span className="mb-1.5 block text-sm font-medium">{label}</span>}
      <input className={`${field} ${className}`} {...props} />
    </label>
  );
}

export function Select({ label, children, ...props }: SelectHTMLAttributes<HTMLSelectElement> & { label?: string }) {
  return (
    <label className="block">
      {label && <span className="mb-1.5 block text-sm font-medium">{label}</span>}
      <select className={field} {...props}>{children}</select>
    </label>
  );
}

export function Check({ label, checked, onChange }: { label: string; checked: boolean; onChange: (v: boolean) => void }) {
  return (
    <label className="flex items-center gap-3 rounded-2xl bg-soft px-3.5 py-3 text-sm">
      <input type="checkbox" className="size-4 shrink-0 accent-brand" checked={checked} onChange={(e) => onChange(e.target.checked)} />
      <span className="min-w-0 break-words">{label}</span>
    </label>
  );
}

export function ErrorText({ error }: { error: unknown }) {
  if (!error) return null;
  return <p role="alert" className="text-sm text-red-600">{error instanceof Error ? error.message : String(error)}</p>;
}
