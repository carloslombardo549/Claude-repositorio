import { textValue } from "@/components/values";
import { apiContext, loadMembers } from "@/lib/auth";
import { csvResponse, toCsv } from "@/lib/csv";
import { buildQuery } from "@/lib/resources/query";
import { RESOURCES } from "@/lib/resources/registry";
const MAX = 20000;
export async function GET(request: Request, { params }: { params: Promise<{ recurso: string }> }) {
  const c = await apiContext(request, "reports:export"); if (c instanceof Response) return c;
  const slug = (await params).recurso, r = Object.hasOwn(RESOURCES, slug) ? RESOURCES[slug] : undefined;
  if (!r || !r.read.some(c.can)) return Response.json({ error: "No tienes permiso." }, { status: 403 });
  const sp = Object.fromEntries(new URL(request.url).searchParams);
  if (sp.plantilla) return csvResponse(`plantilla-${slug}.csv`, toCsv(r.fields.filter((f) => !f.computed && !["relation", "user"].includes(f.type)).map((f) => f.name), []));
  const names = new Map((await loadMembers()).map((m) => [m.id, m.name])), rows: any[] = [];
  for (let from = 0; from < MAX; from += 1000) {
    const { data, error } = await buildQuery(c, r, sp).range(from, from + 999);
    if (error) return Response.json({ error: "No se pudo exportar." }, { status: 500 });
    rows.push(...data); if (data.length < 1000) break;
  }
  await c.db.rpc("log_event", { p_org: c.org.id, p_action: "exportacion", p_entity: r.table, p_entity_id: null, p_metadata: { filas: rows.length } });
  return csvResponse(`${slug}.csv`, toCsv(r.fields.map((f) => f.label), rows.map((row) => r.fields.map((f) => textValue(f, row, names)))));
}
