import { apiContext } from "@/lib/auth";
const TABLES = ["organizations", "roles", "memberships", "pipeline_stages", "capture_zones", "scoring_rules", "customers", "leads", "lead_activities", "appointments", "message_templates", "campaigns", "communications", "communication_optouts", "services", "price_items", "quote_templates", "quote_template_lines", "quotes", "quote_versions", "quote_lines", "approval_events", "crews", "works", "work_phases", "work_phase_dependencies", "tasks", "incidents", "suppliers", "supplier_rates", "materials", "stock_movements", "material_requests", "purchase_orders", "purchase_order_lines", "project_costs", "invoices_metadata", "documents", "document_versions", "automation_rules"];
/** Portabilidad: JSON por líneas con los datos de la organización. Los archivos se obtienen de la copia de Storage. */
export async function GET(request: Request) {
  const c = await apiContext(request, "*"); if (c instanceof Response) return c;
  await c.db.rpc("log_event", { p_org: c.org.id, p_action: "exportacion.completa", p_entity: "organizations", p_entity_id: c.org.id, p_metadata: {} });
  const enc = new TextEncoder();
  return new Response(new ReadableStream({ async start(ctl) {
    try {
      for (const t of TABLES) for (let from = 0; ; from += 1000) {
        const { data, error } = await c.db.from(t).select("*").eq(t === "organizations" ? "id" : "organization_id", c.org.id).order("id").range(from, from + 999);
        if (error) throw new Error(`${t}: ${error.code}`);
        for (const row of data) ctl.enqueue(enc.encode(JSON.stringify({ tabla: t, registro: row }) + "\n"));
        if (data.length < 1000) break;
      }
      ctl.close();
    } catch (e) { console.error("export_error", (e as Error).message); ctl.error(e); } // Descarga cortada antes que incompleta sin avisar.
  } }), { headers: { "Content-Type": "application/x-ndjson; charset=utf-8", "Content-Disposition": 'attachment; filename="datos-organizacion.jsonl"', "Cache-Control": "no-store" } });
}
