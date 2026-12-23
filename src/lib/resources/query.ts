import "server-only";
import type { Ctx } from "@/lib/auth";
import { fromLocalInput, today } from "@/lib/format";
import { RESOURCES, rowTitle, type Field, type Resource } from "./registry";

export const PAGE = 25;
/** Columnas + relaciones embebidas (alias `<campo>__r`) usando el nombre de la FK compuesta. */
export function selectFor(r: Resource, fields: Field[]) {
  const rel = fields.filter((f) => f.type === "relation").map((f) => {
    const t = RESOURCES[f.resource!];
    return `${f.name}__r:${t.table}!${r.table}_${f.name}_fk(${[...new Set(["id", t.code, t.title].filter(Boolean))].join(",")})`;
  });
  return ["*", ...rel].join(",");
}
/** Elimina los caracteres con significado en la sintaxis de filtros de PostgREST y en LIKE. */
export const cleanSearch = (q: string) => q.replace(/[,()"'\\%*:_]/g, " ").replace(/\s+/g, " ").trim().slice(0, 80);
export type ListParams = Record<string, string | undefined>;

export function buildQuery(ctx: Ctx, r: Resource, p: ListParams, count = false) {
  let q: any = ctx.db.from(r.table).select(selectFor(r, r.fields), count ? { count: "exact" } : undefined).eq("organization_id", ctx.org.id);
  const s = cleanSearch(p.q ?? "");
  if (s) q = q.or(r.search.map((c) => `${c}.ilike.%${s}%`).join(","));
  for (const f of r.fields.filter((x) => x.filter)) {
    const v = p[f.name];
    if (!v) continue;
    if (f.type === "bool") q = q.eq(f.name, v === "true");
    else if (f.type === "text") q = q.ilike(f.name, cleanSearch(v));
    else if (f.type === "select") { if (Object.hasOwn(f.options!, v)) q = q.eq(f.name, v); }
    else if (v === "ninguno") q = q.is(f.name, null);
    else if (/^[0-9a-f-]{36}$/i.test(v)) q = q.eq(f.name, v);
  }
  const day = /^\d{4}-\d{2}-\d{2}$/;
  const dateCol = r.fields.find((f) => f.name === r.sort.col && (f.type === "date" || f.type === "datetime"));
  const col = dateCol?.name ?? "created_at", ts = !dateCol || dateCol.type === "datetime";
  const from = p.desde && day.test(p.desde) ? (ts ? fromLocalInput(`${p.desde}T00:00`) : p.desde) : null;
  const to = p.hasta && day.test(p.hasta) ? (ts ? new Date(Date.parse(fromLocalInput(`${p.hasta}T23:59`)) + 59999).toISOString() : p.hasta) : null;
  if (r.table === "quotes" && (from || to)) {
    // Igual que el panel: cuenta la fecha de decisión del cliente y, si no la hay, la de creación.
    const lim = (c: string) => [from && `${c}.gte."${from}"`, to && `${c}.lte."${to}"`].filter(Boolean).join(",");
    q = q.or(`and(${lim("decided_at")}),and(decided_at.is.null,${lim("created_at")})`);
  } else { if (from) q = q.gte(col, from); if (to) q = q.lte(col, to); }
  // Vistas a las que enlaza el panel.
  if (p.vista === "abiertos" && r.table === "leads") q = q.is("closed_at", null);
  if (p.vista === "seguimiento" && r.table === "leads") q = q.is("closed_at", null).lt("next_action_at", new Date(Date.now() + 7 * 864e5).toISOString());
  if (p.vista === "atrasadas" && r.table === "tasks") q = q.not("status", "in", "(hecha,cancelada)").lt("due_date", today());
  if (p.vista === "abiertas" && r.table === "tasks") q = q.not("status", "in", "(hecha,cancelada)");
  if (p.vista === "abiertas" && r.table === "incidents") q = q.in("status", ["abierta", "en_curso"]);
  if (p.vista === "graves" && r.table === "incidents") q = q.in("status", ["abierta", "en_curso"]).in("severity", ["alta", "critica"]);
  if (p.vista === "vencidas" && r.table === "invoices_metadata") q = q.gt("pending_amount", 0).lt("due_date", today());
  if (p.vista === "previstos" && r.table === "quotes") q = q.in("status", ["validado", "enviado"]);
  const sort = r.fields.find((f) => f.name === p.orden && f.list && f.type !== "relation" && f.type !== "user");
  return q.order(sort?.name ?? r.sort.col, { ascending: sort ? p.dir === "asc" : !!r.sort.asc, nullsFirst: false }).order("id");
}
export async function loadOptions(ctx: Ctx, slug: string, q = "", include?: string | null, limit = 100): Promise<{ options: { id: string; label: string }[]; more: boolean }> {
  const r = RESOURCES[slug];
  if (!r || !r.read.some(ctx.can)) return { options: [], more: false };
  const cols = [...new Set(["id", r.code, r.title].filter(Boolean))].join(",");
  let query: any = ctx.db.from(r.table).select(cols).eq("organization_id", ctx.org.id);
  const s = cleanSearch(q);
  if (s) query = query.or([...new Set([r.code, r.title].filter(Boolean))].map((c) => `${c}.ilike.%${s}%`).join(","));
  const { data } = await query.order(r.sort.col, { ascending: !!r.sort.asc }).limit(limit + 1);
  const rows: any[] = (data ?? []).slice(0, limit);
  if (include && /^[0-9a-f-]{36}$/i.test(include) && !rows.some((x) => x.id === include)) {
    const { data: one } = await ctx.db.from(r.table).select(cols).eq("id", include).eq("organization_id", ctx.org.id).maybeSingle();
    if (one) rows.unshift(one);
  }
  return { options: rows.map((x) => ({ id: x.id, label: rowTitle(r, x) })), more: (data?.length ?? 0) > limit };
}
