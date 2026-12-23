"use client";
import { useActionState, useEffect, useRef } from "react";
import { submitRequest, type RequestState } from "@/lib/actions/settings";
import { PROPERTY, REFORM } from "@/lib/resources/registry";
import { SubmitButton } from "./client";
export function RequestForm({ formKey, privacy }: { formKey: string; privacy: string }) {
  const [s, act] = useActionState<RequestState, FormData>(submitRequest.bind(null, formKey), null), alert = useRef<HTMLParagraphElement>(null);
  useEffect(() => { if (s?.error) alert.current?.focus(); }, [s]);
  if (s?.ok) return <p role="status" className="rounded-md bg-ok-bg p-4 text-ok">Hemos recibido tu solicitud. Nos pondremos en contacto contigo.</p>;
  const F = ({ n, label, req, full, children, ...p }: any) => { const e = s?.errors?.[n]; return <label className={`text-sm font-medium ${full ? "sm:col-span-2" : ""}`}>{label}{req && " *"}{children ?? <input name={n} defaultValue={s?.values?.[n]} required={req} maxLength={300} aria-invalid={!!e} className="input mt-1 font-normal" {...p} />}{e && <span className="mt-1 block font-normal text-bad">{e}</span>}</label>; };
  const Sel = (n: string, o: Record<string, string>) => <select name={n} defaultValue={s?.values?.[n] ?? ""} className="input mt-1 font-normal"><option value="">Sin indicar</option>{Object.entries(o).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select>;
  return (<form action={act} key={JSON.stringify(s?.values ?? {})} className="grid gap-4 sm:grid-cols-2">
    {s?.error && <p ref={alert} role="alert" tabIndex={-1} className="rounded-md bg-bad-bg p-3 text-bad sm:col-span-2">{s.error}</p>}
    {F({ n: "name", label: "Nombre", req: true, autoComplete: "name", full: true })}{F({ n: "email", label: "Email", type: "email", autoComplete: "email" })}{F({ n: "phone", label: "Teléfono", type: "tel", autoComplete: "tel" })}<p className="-mt-2 text-[13px] text-muted sm:col-span-2">Indica al menos uno de los dos.</p>
    {F({ n: "city", label: "Localidad" })}{F({ n: "province", label: "Provincia" })}{F({ n: "property_type", label: "Inmueble", children: Sel("property_type", PROPERTY) })}{F({ n: "reform_type", label: "Tipo de reforma", children: Sel("reform_type", REFORM) })}
    {F({ n: "budget", label: "Presupuesto aproximado (€)", inputMode: "decimal" })}{F({ n: "description", label: "¿Qué necesitas?", full: true, children: <textarea name="description" rows={4} maxLength={4000} defaultValue={s?.values?.description} className="input mt-1 font-normal" /> })}
    <div aria-hidden className="absolute -left-[9999px]"><label>No rellenar<input name="empresa_web" tabIndex={-1} autoComplete="off" /></label></div>
    <details className="text-sm sm:col-span-2"><summary className="font-medium">Información de privacidad</summary><p className="mt-2 whitespace-pre-wrap text-muted">{privacy}</p></details>
    <label className="flex gap-2 text-sm sm:col-span-2"><input type="checkbox" name="privacidad" required className="mt-0.5 size-4 shrink-0" />He leído la información de privacidad *</label><label className="flex gap-2 text-sm sm:col-span-2"><input type="checkbox" name="comm_consent" className="mt-0.5 size-4 shrink-0" />Autorizo que me enviéis comunicaciones comerciales (opcional)</label>
    <div className="sm:col-span-2"><SubmitButton pending="Enviando…">Enviar solicitud</SubmitButton></div></form>);
}
