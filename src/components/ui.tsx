import Link from "next/link";
import type { ReactNode } from "react";

const TONES: Record<string, string> = { ok: "bg-ok-bg text-ok", warn: "bg-warn-bg text-warn", bad: "bg-bad-bg text-bad", neutral: "bg-canvas text-muted" };
const OK = ["aceptado", "validado", "finalizada", "hecha", "resuelta", "enviado", "completado", "recibido", "entregado", "ganado", "ejecutada", "realizada", "prioritario", "lanzada", "activa"];
const WARN = ["pendiente_validacion", "pausada", "bloqueada", "revisar", "en_cola", "enviando", "ejecutando", "alta", "propuesta", "caducado", "pedido"];
const BAD = ["rechazado", "fallido", "critica", "fallida", "perdido"];
export const toneOf = (v: string) => (OK.includes(v) ? "ok" : WARN.includes(v) ? "warn" : BAD.includes(v) ? "bad" : "neutral");
export const Badge = ({ children, tone = "neutral" }: { children: ReactNode; tone?: string }) =>
  <span className={`inline-block first-letter:uppercase rounded px-2 py-0.5 text-[13px] font-medium whitespace-nowrap ${TONES[tone]}`}>{children}</span>;

export function PageHeader({ title, children, intro, back }: { title: ReactNode; children?: ReactNode; intro?: ReactNode; back?: { href: string; label: string } }) {
  return (
    <header className="mb-5">
      {back && <Link href={back.href} className="link text-sm">{back.label}</Link>}
      <div className="flex flex-wrap items-start justify-between gap-3">
        <h1 className="text-2xl font-semibold tracking-tight">{title}</h1>
        {children && <div className="flex flex-wrap gap-2">{children}</div>}
      </div>
      {intro && <p className="mt-1.5 max-w-[70ch] text-muted">{intro}</p>}
    </header>
  );
}
export function Section({ title, action, children, id }: { title: string; action?: ReactNode; children: ReactNode; id?: string }) {
  return (
    <section id={id} className="panel min-w-0" aria-label={title}>
      <div className="flex min-h-12 flex-wrap items-center justify-between gap-2 border-b border-line px-4 py-2"><h2 className="font-semibold">{title}</h2>{action}</div>
      <div className="p-4">{children}</div>
    </section>
  );
}
export const Empty = ({ children }: { children: ReactNode }) => <p className="max-w-[60ch] text-muted">{children}</p>;
export function Notice({ tone = "neutral", children, role }: { tone?: "ok" | "warn" | "bad" | "neutral"; children: ReactNode; role?: "alert" | "status" }) {
  return <div role={role} className={`rounded-md px-3.5 py-2.5 text-sm ${TONES[tone]} ${tone === "neutral" ? "border border-line" : ""}`}>{children}</div>;
}
export function Progress({ value, label }: { value: number; label: string }) {
  const v = Math.max(0, Math.min(100, Number(value) || 0));
  return (
    <div className="flex items-center gap-2">
      <div role="progressbar" aria-valuenow={v} aria-valuemin={0} aria-valuemax={100} aria-label={label} className="h-2 min-w-16 flex-1 overflow-hidden rounded-full bg-line"><div className="h-full rounded-full bg-brand" style={{ width: `${v}%` }} /></div>
      <span className="min-w-12 text-right text-sm whitespace-nowrap tabular-nums">{v.toLocaleString("es-ES", { maximumFractionDigits: 1 })} %</span>
    </div>
  );
}
export const Table = ({ children, label }: { children: ReactNode; label: string }) =>
  <div className="relative overflow-x-auto" role="region" aria-label={label} tabIndex={0}><table className="w-full border-collapse text-sm [&_tbody_tr]:border-t [&_tbody_tr]:border-line">{children}</table></div>;
