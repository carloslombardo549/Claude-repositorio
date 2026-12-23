import { formWebhookSecret, hmac, safeEqual } from "@/lib/crypto";
import { findForm, intake } from "@/lib/intake";
import { rateLimit } from "@/lib/rate-limit";
import { adminClient } from "@/lib/supabase/admin";
export async function POST(request: Request, { params }: { params: Promise<{ clave: string }> }) {
  const { clave } = await params, no = (error: string, status: number, extra = {}) => Response.json({ error, ...extra }, { status });
  if (Number(request.headers.get("content-length") ?? 0) > 1e5) return no("Cuerpo demasiado grande", 413);
  const body = await request.text(), ts = request.headers.get("x-timestamp") ?? "", key = request.headers.get("x-idempotency-key") ?? "";
  if (body.length > 1e5) return no("Cuerpo demasiado grande", 413);
  if (!/^\d{10}$/.test(ts) || Math.abs(Date.now() / 1000 - Number(ts)) > 300) return no("Marca de tiempo no válida o caducada", 401);
  if (!safeEqual((request.headers.get("x-signature") ?? "").toLowerCase(), hmac(formWebhookSecret(clave), `${ts}.${body}`))) return no("Firma no válida", 401);
  if (!key || key.length > 200) return no("Falta X-Idempotency-Key", 400);
  const form = await findForm(clave); if (!form) return no("Formulario no disponible", 404);
  if (!(await rateLimit(`webhook:${form.id}`, 300, 3600))) return no("Límite de solicitudes superado", 429);
  let data: any; try { data = JSON.parse(body); } catch { return no("JSON no válido", 400); }
  if (!data || typeof data !== "object" || Array.isArray(data)) return no("JSON no válido", 400);
  const db = adminClient(), external_id = `${form.id}:${key}`;
  const { error: dup } = await db.from("webhook_events").insert({ organization_id: form.organization_id, provider: "captacion", external_id });
  if (dup) return dup.code === "23505" ? Response.json({ repetido: true }) : no("No se pudo registrar", 500);
  const r = await intake(form.organization_id, "webhook", data, "Webhook de captación", external_id);
  // Un rechazo libera la clave para que el emisor pueda corregir y reintentar.
  if (r.error) { await db.from("webhook_events").delete().eq("provider", "captacion").eq("external_id", external_id); return no(r.error, r.errors ? 422 : 500, { campos: r.errors }); }
  await db.from("webhook_events").update({ outcome: r.created ? "creado" : "duplicado" }).eq("provider", "captacion").eq("external_id", external_id);
  return Response.json({ creado: r.created }, { status: r.created ? 201 : 200 });
}
