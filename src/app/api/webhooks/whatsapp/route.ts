import { hmac, safeEqual } from "@/lib/crypto";
import { providerReady } from "@/lib/integrations/status";
import { adminClient } from "@/lib/supabase/admin";
const org = () => process.env.INTEGRATIONS_ORG_ID ?? "";
export async function GET(request: Request) {
  const p = new URL(request.url).searchParams, t = process.env.WHATSAPP_VERIFY_TOKEN;
  return t && p.get("hub.mode") === "subscribe" && safeEqual(p.get("hub.verify_token") ?? "", t) ? new Response(p.get("hub.challenge") ?? "") : new Response("No autorizado", { status: 403 });
}
export async function POST(request: Request) {
  if (!providerReady(org(), "whatsapp")) return new Response("No conectado", { status: 503 });
  const body = await request.text();
  if (!safeEqual(request.headers.get("x-hub-signature-256") ?? "", `sha256=${hmac(process.env.WHATSAPP_APP_SECRET!, body)}`)) return new Response("Firma no válida", { status: 401 });
  let data: any; try { data = JSON.parse(body); } catch { return new Response("JSON no válido", { status: 400 }); }
  const db = adminClient(), o = org();
  for (const v of (data.entry ?? []).flatMap((e: any) => e.changes ?? []).map((c: any) => c.value ?? {})) {
    if (v.metadata?.phone_number_id !== process.env.WHATSAPP_PHONE_NUMBER_ID) continue;
    for (const s of v.statuses ?? []) if (s.status === "failed") await db.from("communications").update({ status: "fallido", error: `WhatsApp: no entregado (${s.errors?.[0]?.code ?? "sin código"})` }).eq("organization_id", o).eq("channel", "whatsapp").eq("provider_message_id", s.id);
    for (const m of v.messages ?? []) {
      const phone = String(m.from ?? "").replace(/\D/g, "").replace(/^34(?=\d{9}$)/, ""), text = m.text?.body ? String(m.text.body).slice(0, 8000) : `[${m.type ?? "mensaje"} sin texto]`;
      if (!phone || !m.id) continue;
      const { data: l } = await db.from("leads").select("id,customer_id").eq("organization_id", o).eq("phone_norm", phone).order("created_at", { ascending: false }).limit(1);
      const { data: c } = l?.length ? { data: null } : await db.from("customers").select("id").eq("organization_id", o).eq("phone_norm", phone).limit(1);
      // El índice único por identificador del proveedor hace idempotentes los reenvíos de Meta.
      const { error } = await db.from("communications").insert({ organization_id: o, lead_id: l?.[0]?.id ?? null, customer_id: l?.[0]?.customer_id ?? c?.[0]?.id ?? null, channel: "whatsapp", direction: "entrante", purpose: "respuesta", address: `+${String(m.from).replace(/\D/g, "")}`, body: text, status: "registrado", provider_message_id: m.id });
      if (error && error.code !== "23505") { console.error("wa_inbound_error", error.code); return new Response("Error", { status: 500 }); }
      if (/^\s*(baja|stop)\s*[.!]?\s*$/i.test(text)) await db.from("communication_optouts").upsert({ organization_id: o, channel: "whatsapp", address_norm: phone, reason: "Solicitada por WhatsApp" }, { onConflict: "organization_id,channel,address_norm", ignoreDuplicates: true });
    }
  }
  return new Response("OK");
}
