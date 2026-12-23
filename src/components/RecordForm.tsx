"use client";
import Link from "next/link";
import { useActionState, useEffect, useRef, useState } from "react";
import type { Field } from "@/lib/resources/registry";
import type { FormState } from "@/lib/actions/records";
import { SubmitButton } from "./client";

type Opt = { id: string; label: string };
export type Options = Record<string, { options: Opt[]; more: boolean }>;

function Relation({ f, opts, value, invalid, describedBy }: { f: Field; opts: { options: Opt[]; more: boolean }; value: string; invalid: boolean; describedBy?: string }) {
  const [list, setList] = useState(opts.options);
  const [sel, setSel] = useState(value);
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);
  const find = (q: string) => {
    clearTimeout(timer.current);
    timer.current = setTimeout(async () => {
      const r = await fetch(`/api/opciones?recurso=${f.resource}&q=${encodeURIComponent(q)}&incluye=${sel}`);
      if (r.ok) setList((await r.json()).options);
    }, 250);
  };
  return (
    <>
      {opts.more && <input type="search" className="input mb-1" placeholder="Buscar para acotar la lista" aria-label={`Buscar ${f.label}`} onChange={(e) => find(e.target.value)} />}
      <select id={f.name} name={f.name} className="input" value={sel} onChange={(e) => setSel(e.target.value)} aria-invalid={invalid} aria-describedby={describedBy} aria-required={f.required}>
        <option value="">{f.required ? "Selecciona…" : "Sin asignar"}</option>
        {list.map((o) => <option key={o.id} value={o.id}>{o.label}</option>)}
      </select>
    </>
  );
}

export function RecordForm({ fields, options, initial, version, action, cancel, back }: {
  fields: Field[]; options: Options; initial: Record<string, string>; version?: string; cancel: string; back?: string; action: (prev: FormState, form: FormData) => Promise<FormState>;
}) {
  const [state, act] = useActionState(action, null);
  const alert = useRef<HTMLDivElement>(null);
  useEffect(() => { if (state) alert.current?.focus(); }, [state]);
  const val = (f: Field) => state?.values?.[f.name] ?? (state?.values && f.type === "bool" ? "" : initial[f.name] ?? "");
  const sections = [...new Set(fields.map((f) => f.section ?? ""))];
  return (
    <form action={act} noValidate className="panel max-w-4xl p-5" key={state ? JSON.stringify(state.values) : "inicial"}>
      {version && <input type="hidden" name="__version" value={version} />}
      {back && <input type="hidden" name="__volver" value={back} />}
      {state?.error && <div ref={alert} tabIndex={-1} role="alert" className="mb-4 rounded-md bg-bad-bg px-3.5 py-2.5 text-sm text-bad">{state.error}</div>}
      {state?.duplicate && (
        <div ref={alert} tabIndex={-1} role="alert" className="mb-4 rounded-md bg-warn-bg px-3.5 py-3 text-sm text-warn">
          <p>Ya hay un lead abierto con ese email o teléfono: <Link className="font-medium underline" href={`/leads/${state.duplicate.id}`}>{state.duplicate.label}</Link>.</p>
          <SubmitButton className="btn btn-sm mt-2" name="__duplicado" value="crear">Es otra reforma: crear igualmente</SubmitButton>
        </div>
      )}
      {sections.map((s) => (
        <fieldset key={s} className="mb-6 grid gap-x-5 gap-y-4 sm:grid-cols-2">
          {s && <legend className="mb-3 text-base font-semibold">{s}</legend>}
          {fields.filter((f) => (f.section ?? "") === s).map((f) => {
            const err = state?.errors?.[f.name];
            const described = [err && `${f.name}-e`, f.help && `${f.name}-h`].filter(Boolean).join(" ") || undefined;
            const common = { id: f.name, name: f.name, className: "input", "aria-invalid": !!err, "aria-describedby": described, "aria-required": f.required, defaultValue: val(f) };
            return (
              <div key={f.name} className={f.type === "textarea" ? "sm:col-span-2" : ""}>
                {f.type === "bool" ? (
                  <label className="flex min-h-10 items-center gap-2.5 font-medium sm:mt-6"><input type="checkbox" id={f.name} name={f.name} value="true" defaultChecked={["true", "on"].includes(val(f))} className="size-4.5 accent-[var(--brand)]" aria-describedby={described} />{f.label}</label>
                ) : (
                  <>
                    <label htmlFor={f.name} className="mb-1 block text-sm font-medium">{f.label}{!f.required && <span className="font-normal text-muted"> (opcional)</span>}</label>
                    {f.type === "textarea" ? <textarea {...common} rows={f.name === "body" ? 9 : 4} />
                      : f.type === "select" ? <select {...common}>{!(f.required && f.default) && <option value="">{f.required ? "Selecciona…" : "Sin indicar"}</option>}{Object.entries(f.options!).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select>
                      : f.type === "relation" || f.type === "user" ? <Relation f={f} opts={options[f.name] ?? { options: [], more: false }} value={val(f)} invalid={!!err} describedBy={described} />
                      : <input {...common} type={{ email: "email", tel: "tel", date: "date", datetime: "datetime-local" }[f.type as string] ?? "text"} inputMode={["money", "number", "percent"].includes(f.type) ? "decimal" : f.type === "int" ? "numeric" : undefined} placeholder={f.type === "tags" ? "Separa con comas" : undefined} />}
                  </>
                )}
                {f.help && <p id={`${f.name}-h`} className="mt-1 text-[13px] text-muted">{f.help}</p>}
                {err && <p id={`${f.name}-e`} className="mt-1 text-[13px] text-bad">{err}</p>}
              </div>
            );
          })}
        </fieldset>
      ))}
      <div className="flex gap-2"><SubmitButton>Guardar</SubmitButton><Link href={cancel} className="btn">Cancelar</Link></div>
    </form>
  );
}
