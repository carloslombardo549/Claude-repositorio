import { apiContext } from "@/lib/auth";
export async function GET(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const c = await apiContext(request); if (c instanceof Response) return c;
  const { data: a } = await c.db.from("appointments").select("*").eq("id", (await params).id).eq("organization_id", c.org.id).maybeSingle();
  if (!a) return Response.json({ error: "Cita no encontrada." }, { status: 404 });
  const t = (v: string) => new Date(v).toISOString().replace(/[-:]|\.\d{3}/g, ""), esc = (v: string | null) => (v ?? "").replace(/([\\;,])/g, "\\$1").replace(/\r?\n/g, "\\n");
  const fold = (l: string) => { const out: string[] = []; let cur = ""; for (const ch of l) { if (Buffer.byteLength(cur + ch) > 73) { out.push(cur); cur = " "; } cur += ch; } out.push(cur); return out.join("\r\n"); };
  const body = ["BEGIN:VCALENDAR", "VERSION:2.0", "PRODID:-//Gestion integral//ES", "BEGIN:VEVENT", `UID:${a.id}@gestion.local`, `DTSTAMP:${t(a.updated_at)}`, `DTSTART:${t(a.starts_at)}`, `DTEND:${t(a.ends_at)}`, `SUMMARY:${esc(a.title)}`, a.location && `LOCATION:${esc(a.location)}`, a.status === "cancelada" && "STATUS:CANCELLED", "END:VEVENT", "END:VCALENDAR", ""].filter((x) => x !== false && x !== null).map((l) => fold(l as string)).join("\r\n");
  return new Response(body, { headers: { "Content-Type": "text/calendar; charset=utf-8", "Content-Disposition": 'attachment; filename="cita.ics"', "Cache-Control": "no-store" } });
}
