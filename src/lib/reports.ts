import "server-only";
import { loadMembers, type Ctx } from "@/lib/auth";
import { date, eur, number, pct, ratio, today } from "@/lib/format";
import type { ReportBlock } from "@/lib/pdf";
import { CHANNEL, QUOTE_STATUS, WORK_STATUS } from "@/lib/resources/registry";

export const REPORTS: Record<string, string> = { comercial: "Informe comercial", presupuestos: "Presupuestos y márgenes", economico: "Resumen económico", operaciones: "Estado de obras", obra: "Informe de obra" };
export type ReportParams = { tipo?: string; desde?: string; hasta?: string; obra?: string; responsable?: string; provincia?: string };
export type Report = { title: string; subtitle: string; blocks: ReportBlock[] };
const day = /^\d{4}-\d{2}-\d{2}$/, uuid = /^[0-9a-f-]{36}$/i;
const CAT: Record<string, string> = { mano_obra: "Mano de obra", material: "Material", subcontrata: "Subcontrata", maquinaria: "Maquinaria", otros: "Otros" };
export const range = (p: ReportParams) => { const d = p.desde && day.test(p.desde) ? p.desde : `${today().slice(0, 4)}-01-01`, h = p.hasta && day.test(p.hasta) ? p.hasta : today(); return d <= h ? { desde: d, hasta: h } : { desde: h, hasta: d }; };
export async function metrics(ctx: Ctx, p: ReportParams & { estado?: string }) {
  const { desde, hasta } = range(p);
  const { data, error } = await ctx.db.rpc("dashboard_metrics", { p_org: ctx.org.id, p_from: desde, p_to: hasta, p_owner: p.responsable && uuid.test(p.responsable) ? p.responsable : null, p_province: p.provincia || null, p_work: p.obra && uuid.test(p.obra) ? p.obra : null, p_work_status: p.estado || null });
  if (error) throw new Error(`Métricas: ${error.code}`);
  return data as any;
}
/** Todas las cifras salen de la base de datos; aquí solo se les da formato. */
export async function buildReport(ctx: Ctx, p: ReportParams): Promise<Report | { error: string }> {
  const type = p.tipo && Object.hasOwn(REPORTS, p.tipo) ? p.tipo : "comercial", { desde, hasta } = range(p);
  const names = new Map((await loadMembers()).map((m) => [m.id, m.name])), title = REPORTS[type];
  const subtitle = [`${date(desde)} – ${date(hasta)}`, p.provincia, p.responsable && names.get(p.responsable)].filter(Boolean).join(" · ");
  const blocks: ReportBlock[] = [];
  if (type === "obra") {
    if (!p.obra || !uuid.test(p.obra)) return { error: "Elige una obra." };
    const { data: s } = await ctx.db.rpc("work_status", { p_work: p.obra });
    if (!s) return { error: "Obra no encontrada." };
    const [ph, inc] = await Promise.all([ctx.db.from("work_phases").select("name,planned_start,planned_end,progress").eq("work_id", p.obra).order("planned_start"), ctx.db.from("incidents").select("title,severity,status,created_at").eq("work_id", p.obra).order("created_at", { ascending: false }).limit(50)]);
    const c = s.costes;
    blocks.push({ title: "Situación", text: s.regla_retraso, columns: ["Dato", "Valor"], rows: [["Estado", WORK_STATUS[s.obra.estado as keyof typeof WORK_STATUS]], ["Plazo previsto", `${date(s.obra.inicio_previsto)} – ${date(s.obra.fin_previsto)}`], ["Avance registrado", pct(s.avance_real)], ["Avance esperado", s.avance_esperado === null ? "Sin fechas" : pct(s.avance_esperado)], ["Retrasada", s.retrasada === null ? "No calculable" : s.retrasada ? "Sí" : "No"], ["Incidencias abiertas", String(s.incidencias_abiertas)]] });
    if (c) blocks.push({ title: "Costes y margen provisional", text: `${c.regla_desviacion} El margen es provisional; no es un resultado contable.`, columns: ["Concepto", "Importe"], rows: [["Contratado (base imponible)", eur(c.contratado)], ["Coste estimado", eur(c.estimado)], ["Coste comprometido", eur(c.comprometido)], ["Comprometido pendiente", eur(c.comprometido_pendiente)], ["Coste real registrado", eur(c.real)], ["Desviación", c.desviacion_pct === null ? "Sin estimación" : pct(c.desviacion_pct)], ["Margen provisional", eur(c.margen_provisional)]] },
      { title: "Costes por categoría", columns: ["Categoría", "Estimado", "Comprometido", "Real"], rows: s.costes_por_categoria.map((x: any) => [CAT[x.categoria] ?? x.categoria, eur(x.estimado), eur(x.comprometido), eur(x.real)]) });
    blocks.push({ title: "Fases", columns: ["Fase", "Inicio", "Fin", "Avance"], rows: (ph.data ?? []).map((x) => [x.name, date(x.planned_start), date(x.planned_end), pct(x.progress)]) },
      { title: "Bloqueos", columns: ["Incidencia", "Gravedad"], rows: s.bloqueos.map((x: any) => [x.titulo, x.gravedad]) },
      { title: "Tareas atrasadas", columns: ["Tarea", "Vencía"], rows: s.tareas_atrasadas.map((x: any) => [x.titulo, date(x.vence)]) },
      { title: "Próximos hitos", columns: ["Hito", "Fecha"], rows: s.proximos_hitos.map((x: any) => [x.titulo, date(x.vence)]) },
      { title: "Incidencias", columns: ["Incidencia", "Gravedad", "Estado", "Fecha"], rows: (inc.data ?? []).map((x) => [x.title, x.severity, x.status.replace("_", " "), date(x.created_at)]) });
    return { title: `${title} ${s.obra.codigo}`, subtitle: `${s.obra.nombre} · a ${date(today())}`, blocks };
  }
  if (type === "operaciones") {
    if (!ctx.can("works:read")) return { error: "No tienes permiso para ver obras." };
    let q = ctx.db.from("works").select("id,code,name,status,progress,planned_end").eq("organization_id", ctx.org.id).neq("status", "finalizada");
    if (p.responsable && uuid.test(p.responsable)) q = q.eq("manager_id", p.responsable);
    if (p.provincia) q = q.ilike("province", p.provincia.replace(/[%_\\]/g, ""));
    const { data } = await q.order("planned_end").limit(100), st = await Promise.all((data ?? []).map((w) => ctx.db.rpc("work_status", { p_work: w.id })));
    const each = (k: string, f: (x: any) => string[]) => (data ?? []).flatMap((w, i) => (st[i].data?.[k] ?? []).map((x: any) => [f(x)[0], w.code, ...f(x).slice(1)]));
    blocks.push({ title: "Obras no finalizadas", text: st[0]?.data?.regla_retraso, columns: ["Obra", "Estado", "Avance", "Esperado", "Fin previsto", "Retraso"], rows: (data ?? []).map((w, i) => [`${w.code} ${w.name}`, w.status, pct(w.progress), st[i].data?.avance_esperado === null ? "—" : pct(st[i].data?.avance_esperado), date(w.planned_end), st[i].data?.retrasada === null ? "—" : st[i].data?.retrasada ? "Sí" : "No"]) },
      { title: "Bloqueos", columns: ["Incidencia", "Obra", "Gravedad"], rows: each("bloqueos", (x) => [x.titulo, x.gravedad]) }, { title: "Tareas atrasadas", columns: ["Tarea", "Obra", "Vencía"], rows: each("tareas_atrasadas", (x) => [x.titulo, date(x.vence)]) }, { title: "Próximos hitos", columns: ["Hito", "Obra", "Fecha"], rows: each("proximos_hitos", (x) => [x.titulo, date(x.vence)]) });
    return { title, subtitle: `Situación a ${date(today())}`, blocks };
  }
  if (type === "presupuestos") {
    if (!ctx.can("quotes:read")) return { error: "No tienes permiso para ver presupuestos." };
    let q = ctx.db.from("quotes").select("code,title,status,v:quote_versions!quotes_current_version_id_fk(tax_base,cost_total,margin_amount,margin_pct,valid_until)").eq("organization_id", ctx.org.id).gte("created_at", `${desde}T00:00:00+02:00`).lte("created_at", `${hasta}T23:59:59+01:00`);
    if (p.responsable && uuid.test(p.responsable)) q = q.eq("owner_id", p.responsable);
    const { data } = await q.order("created_at", { ascending: false }).limit(500);
    blocks.push({ title: "Presupuestos creados en el periodo", text: "Margen previsto = (precio neto − coste) / precio neto, con los costes introducidos en cada partida.", columns: ["Presupuesto", "Estado", "Base", "Coste", "Margen", "Margen %"], rows: (data ?? []).map((x: any) => [`${x.code} ${x.title}`, QUOTE_STATUS[x.status as keyof typeof QUOTE_STATUS], eur(x.v?.tax_base), eur(x.v?.cost_total), eur(x.v?.margin_amount), pct(x.v?.margin_pct)]) });
    return { title, subtitle, blocks };
  }
  const m = await metrics(ctx, p);
  if (type === "comercial") {
    if (!m.leads) return { error: "No tienes permiso para ver datos comerciales." };
    const l = m.leads, row = (n: string, x: any) => [n, String(x.entradas), ratio(x.ganados, x.entradas), ratio(x.respondidos, x.entradas), x.horas_respuesta === null ? "—" : `${number(x.horas_respuesta)} h`, eur(x.potencial)], cols = ["Entradas", "Conversión", "Respondidos", "Respuesta media", "Potencial abierto"];
    blocks.push({ title: "Leads recibidos en el periodo", text: "La conversión divide los ganados entre todas las entradas del periodo. El valor potencial no es un ingreso.", columns: ["Indicador", "Valor"], rows: [["Entradas", String(l.entradas)], ["Conversión", ratio(l.ganados, l.entradas)], ["Perdidos", ratio(l.perdidos, l.entradas)], ["Con respuesta", ratio(l.respondidos, l.entradas)], ["Tiempo medio de respuesta", l.horas_respuesta_media === null ? "Sin datos" : `${number(l.horas_respuesta_media)} h (sobre ${l.respondidos})`], ["Valor potencial de abiertos", `${eur(l.valor_potencial)} (${l.sin_importe} sin importe)`]] },
      { title: "Por canal", columns: ["Canal", ...cols], rows: m.por_canal.map((x: any) => row(CHANNEL[x.canal as keyof typeof CHANNEL] ?? x.canal, x)) }, { title: "Por responsable", columns: ["Responsable", ...cols], rows: m.por_responsable.map((x: any) => row(names.get(x.responsable) ?? "Sin asignar", x)) }, { title: "Por fase", columns: ["Fase", "Leads"], rows: m.por_fase.map((x: any) => [x.nombre, String(x.n)]) });
    return { title, subtitle, blocks };
  }
  if (m.presupuestos) blocks.push({ title: "Ingresos según su grado de certeza", text: "Importes sin impuestos. Previsto y contratado no son ingresos cobrados.", columns: ["Concepto", "Importe"], rows: [["Previsto (validado o enviado)", eur(m.presupuestos.previsto)], ["Contratado (aceptado)", eur(m.presupuestos.contratado)], ...(m.facturas ? [["Facturado (sin impuestos)", eur(m.facturas.facturado)], ["Cobrado (con impuestos)", eur(m.facturas.cobrado)], ["Pendiente de cobro (con impuestos)", eur(m.facturas.pendiente_cobro)]] : [])] });
  if (m.costes) blocks.push({ title: "Costes de obra en el periodo", columns: ["Concepto", "Importe"], rows: [["Estimado", eur(m.costes.estimado)], ["Comprometido", eur(m.costes.comprometido)], ["Real registrado", eur(m.costes.real)]] });
  return blocks.length ? { title, subtitle, blocks } : { error: "No tienes permiso para ver datos económicos." };
}
