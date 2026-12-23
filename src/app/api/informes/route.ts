import { apiContext } from "@/lib/auth";
import { csvResponse, toCsv } from "@/lib/csv";
import { pdfResponse, reportPdf } from "@/lib/pdf";
import { loadLogo } from "@/lib/quotes";
import { buildReport } from "@/lib/reports";
export async function GET(request: Request) {
  const c = await apiContext(request, "reports:export"); if (c instanceof Response) return c;
  const p = Object.fromEntries(new URL(request.url).searchParams), r = await buildReport(c, p);
  if ("error" in r) return Response.json(r, { status: 400 });
  await c.db.rpc("log_event", { p_org: c.org.id, p_action: "informe.exportado", p_entity: p.tipo ?? "comercial", p_entity_id: p.obra ?? null, p_metadata: { formato: p.formato === "csv" ? "csv" : "pdf" } });
  const name = `informe-${(p.tipo ?? "comercial").replace(/\W/g, "")}`;
  if (p.formato === "csv") {
    const width = Math.max(2, ...r.blocks.map((b) => (b.columns?.length ?? 1) + 1)), pad = (x: string[]) => [...x, ...Array(Math.max(0, width - x.length)).fill("")];
    return csvResponse(`${name}.csv`, toCsv(pad([r.title, r.subtitle]), r.blocks.flatMap((b) => [pad([b.title, ...(b.columns ?? [])]), ...(b.rows ?? []).map((x) => pad(["", ...x]))])));
  }
  return pdfResponse(`${name}.pdf`, await reportPdf(c.org, r.title, r.subtitle, r.blocks, await loadLogo(c.db, c.org)));
}
