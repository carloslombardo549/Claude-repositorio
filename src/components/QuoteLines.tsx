"use client";
import { Fragment, useState } from "react";
import { eur, number, pct } from "@/lib/format";
import { CATEGORY } from "@/lib/resources/registry";
import { ActionButton, ActionForm, type ActionResult } from "./client";

const dec = (v: any) => (v === null ? "" : String(v).replace(".", ","));
const Missing = () => <span className="rounded bg-warn-bg px-1.5 text-warn">Falta</span>;
export function QuoteLines({ lines, editable, save, remove }: { lines: any[]; editable: boolean; save: (id: string | null, p: ActionResult, f: FormData) => Promise<ActionResult>; remove: (id: string) => Promise<ActionResult> }) {
  const [open, setOpen] = useState<string | null>(null);
  return (
    <div className="relative overflow-x-auto" role="region" aria-label="Partidas" tabIndex={0}><table className="w-full border-collapse text-sm [&_.td]:px-2 [&_.th]:px-2 [&_tbody_tr]:border-t [&_tbody_tr]:border-line">
      <thead><tr><th className="th">Descripción</th><th className="th text-right">Cantidad</th><th className="th text-right">Coste ud.</th><th className="th text-right">Precio ud.</th><th className="th text-right">Dto.</th><th className="th text-right">Imp.</th><th className="th text-right">Importe</th>{editable && <th className="th"><span className="sr-only">Acciones</span></th>}</tr></thead>
      <tbody>{lines.map((l) => <Fragment key={l.id}><tr>
        <td className="td min-w-44">{l.chapter && <span className="block text-[13px] text-muted">{l.chapter}</span>}{l.description}<span className="block text-[13px] text-muted">{CATEGORY[l.category as keyof typeof CATEGORY]}</span></td>
        <td className="td num">{l.quantity === null ? <Missing /> : `${number(l.quantity)} ${l.unit}`}</td><td className="td num">{l.unit_cost === null ? <Missing /> : eur(l.unit_cost)}</td><td className="td num">{l.unit_price === null ? <Missing /> : eur(l.unit_price)}</td><td className="td num">{Number(l.discount_pct) ? pct(l.discount_pct) : "—"}</td><td className="td num">{l.tax_rate === null ? <Missing /> : pct(l.tax_rate)}</td><td className="td num font-medium">{eur(l.net)}</td>
        {editable && <td className="td"><div className="flex justify-end gap-1.5"><button type="button" className="btn btn-sm" aria-expanded={open === l.id} onClick={() => setOpen(open === l.id ? null : l.id)}>{open === l.id ? "Cerrar" : "Editar"}</button><ActionButton className="btn btn-sm btn-danger" danger action={() => remove(l.id)} title="¿Quitar la partida?" confirm={l.description}>Quitar</ActionButton></div></td>}</tr>
        {open === l.id && <tr><td colSpan={8} className="bg-canvas p-4"><ActionForm action={save.bind(null, l.id)} className="grid gap-3 sm:grid-cols-4">
          <label className="text-sm font-medium sm:col-span-2">Descripción<input name="description" defaultValue={l.description} className="input mt-1 font-normal" /></label><label className="text-sm font-medium">Capítulo<input name="chapter" defaultValue={l.chapter ?? ""} className="input mt-1 font-normal" /></label><label className="text-sm font-medium">Categoría<select name="category" defaultValue={l.category} className="input mt-1 font-normal">{Object.entries(CATEGORY).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select></label>
          {([["unit", "Unidad", l.unit], ["quantity", "Cantidad", dec(l.quantity)], ["unit_cost", "Coste unitario", dec(l.unit_cost)], ["unit_price", "Precio unitario", dec(l.unit_price)], ["discount_pct", "Descuento (%)", dec(l.discount_pct)], ["tax_rate", "Impuesto (%)", dec(l.tax_rate)]] as const).map(([n, t, v]) => <label key={n} className="text-sm font-medium">{t}<input name={n} defaultValue={v} inputMode={n === "unit" ? undefined : "decimal"} className="input mt-1 font-normal" /></label>)}</ActionForm></td></tr>}</Fragment>)}</tbody></table></div>);
}
