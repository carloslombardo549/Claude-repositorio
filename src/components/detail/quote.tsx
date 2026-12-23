import Link from "next/link";
import { ActionButton, ActionForm } from "@/components/client";
import { QuoteLines } from "@/components/QuoteLines";
import { Badge, Empty, Notice, Section, Table, toneOf } from "@/components/ui";
import { addCatalogLine, addTemplateLine, addTemplateLines, approvePrice, createWork, quoteNewVersion, quoteTransition, removeRow, saveLine, saveVersion } from "@/lib/actions/domain";
import { date, datetime, eur, pct } from "@/lib/format";
import { loadOptions } from "@/lib/resources/query";
import { CATEGORY, QUOTE_STATUS } from "@/lib/resources/registry";
import type { DetailProps } from ".";

export async function QuoteDetail({ ctx, row, members, sp }: DetailProps) {
  const { data: versions } = await ctx.db.from("quote_versions").select("*").eq("quote_id", row.id).order("version", { ascending: false });
  const v = versions?.find((x) => x.id === sp.version) ?? versions?.find((x) => x.id === row.current_version_id);
  if (!v) return <Notice tone="bad">El presupuesto no tiene versiones.</Notice>;
  const [{ data: lines }, { data: events }, { data: work }, items, templates] = await Promise.all([
    ctx.db.from("quote_lines").select("*").eq("version_id", v.id).order("position"), ctx.db.from("approval_events").select("*").eq("quote_id", row.id).order("created_at", { ascending: false }),
    ctx.db.from("works").select("id,code").eq("quote_id", row.id).maybeSingle(), loadOptions(ctx, "partidas", "", null, 300), loadOptions(ctx, "plantillas-presupuesto"),
  ]);
  const current = v.id === row.current_version_id, editable = current && row.status === "borrador" && !v.locked_at && ctx.can("quotes:write"), s = row.status;
  const T = (action: string) => quoteTransition.bind(null, row.id, action);
  return (<>
    <Section title={`Versión ${v.version}`} action={<div className="flex flex-wrap items-center gap-2">{current && <Badge tone={toneOf(s)}>{QUOTE_STATUS[s as keyof typeof QUOTE_STATUS]}</Badge>}{v.id === row.approved_version_id && <Badge tone="ok">Versión aprobada</Badge>}<a className="btn btn-sm" href={`/api/presupuestos/${row.id}/pdf?version=${v.id}`} target="_blank">Ver PDF</a></div>}>
      {!current && <div className="mb-3"><Notice>Consultas una versión anterior. <Link className="link" href={`/presupuestos/${row.id}`}>Ver la actual</Link></Notice></div>}
      {v.missing.length > 0 && <div className="mb-3"><Notice tone="warn"><p className="font-medium">Datos ausentes: no se puede validar hasta completarlos.</p><ul className="mt-1 list-disc pl-5">{v.missing.slice(0, 8).map((m: any) => <li key={m.linea}>Línea {m.linea}, {m.descripcion}: falta {m.faltan.join(", ")}</li>)}</ul></Notice></div>}
      {current && <div className="flex flex-wrap gap-2">
        {s === "borrador" && ctx.can("quotes:write") && <ActionButton className="btn btn-primary" action={T("solicitar_validacion")} title="¿Pedir validación?" confirm="La versión quedará bloqueada hasta que se valide o se devuelva.">Pedir validación</ActionButton>}
        {s === "pendiente_validacion" && ctx.can("quotes:approve") && <><ActionButton className="btn btn-primary" action={T("validar")} title="¿Validar esta versión?" confirm={<>Quedará aprobada la versión {v.version} por <strong>{eur(v.total)}</strong> (margen {pct(v.margin_pct)}) y se podrá enviar al cliente.</>}>Validar</ActionButton><ActionButton action={T("devolver")} title="Devolver a borrador" reason="Motivo">Devolver</ActionButton></>}
        {s === "pendiente_validacion" && !ctx.can("quotes:approve") && <p className="text-muted">A la espera de una persona autorizada.</p>}
        {s === "validado" && ctx.can("quotes:send") && <><Link className="btn btn-primary" href={`/comunicaciones/nuevo?quote_id=${row.id}${row.customer_id ? `&customer_id=${row.customer_id}` : ""}${row.lead_id ? `&lead_id=${row.lead_id}` : ""}&channel=email&subject=${encodeURIComponent(`Presupuesto ${row.code}`)}`}>Preparar email</Link><ActionButton action={T("enviar")} title="¿Registrar el envío?" confirm="Úsalo si ya lo has entregado por otro medio. La aplicación no enviará nada.">Registrar envío manual</ActionButton></>}
        {s === "enviado" && ctx.can("quotes:write") && <><ActionButton className="btn btn-primary" action={T("aceptar")} title="¿El cliente ha aceptado?" confirm="Se registrará la aceptación y el lead vinculado pasará a ganado.">Registrar aceptación</ActionButton><ActionButton action={T("rechazar")} title="Registrar rechazo" reason="Motivo del rechazo">Registrar rechazo</ActionButton></>}
        {!["borrador", "aceptado"].includes(s) && ctx.can("quotes:write") && <ActionButton action={quoteNewVersion.bind(null, row.id)} title="¿Crear una revisión?" confirm="Se copia esta versión a un borrador nuevo. La versión anterior se conserva y habrá que volver a validar.">Crear revisión</ActionButton>}
        {s === "aceptado" && (work ? <Link className="btn" href={`/obras/${work.id}`}>Ver obra {work.code}</Link> : ctx.can("works:write") && <ActionButton className="btn btn-primary" action={createWork.bind(null, row.id)}>Crear obra</ActionButton>)}
      </div>}
    </Section>
    <Section title="Partidas">
      {!lines?.length ? <Empty>Sin partidas. Añádelas del catálogo, de una plantilla o a mano.</Empty> : <QuoteLines key={v.updated_at} lines={lines} editable={editable} save={saveLine.bind(null, v.id)} remove={removeRow.bind(null, "quote_lines")} />}
      <dl className="mt-4 ml-auto grid max-w-sm grid-cols-[1fr_auto] gap-x-6 gap-y-1 text-right">
        {Number(v.discount_amount) !== 0 && <><dt className="text-muted">Suma de partidas</dt><dd className="tabular-nums">{eur(v.subtotal)}</dd><dt className="text-muted">Descuento ({pct(v.discount_pct)})</dt><dd className="tabular-nums">−{eur(v.discount_amount)}</dd></>}
        <dt>Base imponible</dt><dd className="tabular-nums">{eur(v.tax_base)}</dd>
        {v.tax_breakdown.map((t: any, i: number) => <div key={i} className="contents"><dt className="text-muted">{t.tipo === null ? "Impuesto sin definir" : `Impuesto ${pct(t.tipo)}`}</dt><dd className="tabular-nums">{t.tipo === null ? "—" : eur(t.cuota)}</dd></div>)}
        <dt className="border-t border-line pt-1 font-semibold">Total</dt><dd className="border-t border-line pt-1 font-semibold tabular-nums" data-testid="total">{eur(v.total)}</dd>
        <dt className="mt-3 text-muted">Coste previsto (interno)</dt><dd className="mt-3 tabular-nums">{eur(v.cost_total)}</dd><dt className="text-muted">Margen previsto (interno)</dt><dd className="tabular-nums" data-testid="margen">{eur(v.margin_amount)} · {pct(v.margin_pct)}</dd></dl>
      <p className="mt-2 text-right text-[13px] text-muted">Margen = (base imponible − coste) ÷ base imponible{v.missing.length ? ". Incompleto mientras falten datos." : "."}</p>
      {editable && <div className="mt-5 grid gap-4 border-t border-line pt-5 lg:grid-cols-2">
        <ActionForm action={addCatalogLine.bind(null, v.id)} submit="Añadir partida" className="grid content-start gap-3"><h3 className="font-medium">Del catálogo</h3>
          <label className="text-sm font-medium">Partida<select name="item" className="input mt-1 font-normal"><option value="">{items.options.length ? "Selecciona…" : "El catálogo está vacío"}</option>{items.options.map((o) => <option key={o.id} value={o.id}>{o.label}</option>)}</select></label>
          <div className="grid grid-cols-2 gap-3"><label className="text-sm font-medium">Medición<input name="quantity" inputMode="decimal" className="input mt-1 font-normal" /></label><label className="text-sm font-medium">Capítulo<input name="chapter" className="input mt-1 font-normal" /></label></div></ActionForm>
        <ActionForm action={saveLine.bind(null, v.id, null)} submit="Añadir a mano" className="grid content-start gap-3"><h3 className="font-medium">Partida libre</h3>
          <label className="text-sm font-medium">Descripción<input name="description" className="input mt-1 font-normal" /></label>
          <div className="grid grid-cols-3 gap-3">
            <label className="text-sm font-medium">Categoría<select name="category" className="input mt-1 font-normal">{Object.entries(CATEGORY).map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select></label>
            {[["unit", "Unidad"], ["quantity", "Cantidad"], ["unit_cost", "Coste ud."], ["unit_price", "Precio ud."], ["tax_rate", "Impuesto %"]].map(([n, l]) => <label key={n} className="text-sm font-medium">{l}<input name={n} defaultValue={n === "unit" ? "ud" : ""} inputMode={n === "unit" ? undefined : "decimal"} className="input mt-1 font-normal" /></label>)}</div></ActionForm>
        {templates.options.length > 0 && <ActionForm action={addTemplateLines.bind(null, v.id)} submit="Añadir plantilla" className="grid content-start gap-3"><h3 className="font-medium">De una plantilla</h3><label className="text-sm font-medium">Plantilla<select name="template" className="input mt-1 font-normal">{templates.options.map((o) => <option key={o.id} value={o.id}>{o.label}</option>)}</select></label></ActionForm>}
      </div>}
    </Section>
    <Section title="Condiciones y vigencia">{editable ? <ActionForm key={v.updated_at} action={saveVersion.bind(null, v.id)} className="grid gap-4 sm:grid-cols-2">
      <label className="text-sm font-medium">Válido hasta<input type="date" name="valid_until" defaultValue={v.valid_until ?? ""} className="input mt-1 font-normal" /></label><label className="text-sm font-medium">Descuento global (%)<input name="discount_pct" inputMode="decimal" defaultValue={String(v.discount_pct).replace(".", ",")} className="input mt-1 font-normal" /></label>
      <label className="text-sm font-medium sm:col-span-2">Condiciones (aparecen en el PDF)<textarea name="terms" rows={5} defaultValue={v.terms ?? ""} className="input mt-1 font-normal" /></label><label className="text-sm font-medium sm:col-span-2">Notas internas<textarea name="notes" rows={2} defaultValue={v.notes ?? ""} className="input mt-1 font-normal" /></label></ActionForm>
      : <><p>Válido hasta el {date(v.valid_until)}.</p><p className="mt-2 whitespace-pre-wrap">{v.terms || "Sin condiciones."}</p>{v.notes && <p className="mt-2 text-muted">Notas internas: {v.notes}</p>}</>}</Section>
    <Section title="Versiones e historial"><ul className="mb-4 flex flex-wrap gap-2">{versions!.map((x) => <li key={x.id}><Link className={`btn btn-sm ${x.id === v.id ? "border-ink" : ""}`} href={`/presupuestos/${row.id}?version=${x.id}`}>v{x.version} · {eur(x.total)}</Link></li>)}</ul>
      <ol className="grid gap-2">{events?.map((e) => <li key={e.id}>{QUOTE_STATUS[e.from_status as keyof typeof QUOTE_STATUS]} → {QUOTE_STATUS[e.to_status as keyof typeof QUOTE_STATUS]}{e.comment && `: ${e.comment}`} <span className="text-sm text-muted">{datetime(e.created_at)} · {members.get(e.created_by) ?? "Sistema"}</span></li>)}</ol></Section>
  </>);
}
export function PriceItemDetail({ ctx, row }: DetailProps) {
  const m = row.unit_price > 0 && row.unit_cost !== null ? ((row.unit_price - row.unit_cost) / row.unit_price) * 100 : null;
  return (<Section title="Precio" action={<Badge tone={row.approved ? "ok" : "warn"}>{row.approved ? "Aprobado" : "Sin aprobar"}</Badge>}><p>{eur(row.unit_price)} por {row.unit}. {m !== null ? `Margen unitario ${pct(m.toFixed(1))}.` : "Falta precio o coste para calcular el margen."}</p>
    {ctx.can("catalog:approve") && <div className="mt-4">{row.approved ? <ActionButton action={approvePrice.bind(null, row.id, false)}>Retirar aprobación</ActionButton> : <ActionButton className="btn btn-primary" action={approvePrice.bind(null, row.id, true)}>Aprobar precio</ActionButton>}</div>}<p className="mt-3 text-sm text-muted">Cambiar nombre, unidad, coste, precio o impuesto retira la aprobación.</p></Section>);
}
export async function TemplateDetail({ ctx, row }: DetailProps) {
  const [{ data: lines }, items] = await Promise.all([ctx.db.from("quote_template_lines").select("*, item:price_items!quote_template_lines_price_item_id_fk(code,unit_price)").eq("template_id", row.id).order("position"), loadOptions(ctx, "partidas", "", null, 300)]);
  return (<Section title="Partidas de la plantilla">{!lines?.length ? <Empty>Sin partidas. La plantilla no guarda precios: se toman del catálogo al usarla.</Empty> : <Table label="Partidas"><thead><tr><th className="th">Capítulo</th><th className="th">Descripción</th><th className="th text-right">Precio actual</th><th /></tr></thead><tbody>{lines.map((l: any) => <tr key={l.id}><td className="td">{l.chapter ?? "—"}</td><td className="td">{l.description}</td><td className="td num">{l.item ? eur(l.item.unit_price) : "—"} / {l.unit}</td><td className="td text-right">{ctx.can("catalog:write") && <ActionButton className="btn btn-sm" action={removeRow.bind(null, "quote_template_lines", l.id)}>Quitar</ActionButton>}</td></tr>)}</tbody></Table>}
    {ctx.can("catalog:write") && <ActionForm action={addTemplateLine.bind(null, row.id)} submit="Añadir" reset className="mt-5 grid gap-3 border-t border-line pt-5 sm:grid-cols-3"><label className="text-sm font-medium">Partida del catálogo<select name="item" className="input mt-1 font-normal"><option value="">Ninguna</option>{items.options.map((o) => <option key={o.id} value={o.id}>{o.label}</option>)}</select></label><label className="text-sm font-medium">Descripción (si no es del catálogo)<input name="description" className="input mt-1 font-normal" /></label><label className="text-sm font-medium">Capítulo<input name="chapter" className="input mt-1 font-normal" /></label></ActionForm>}</Section>);
}
