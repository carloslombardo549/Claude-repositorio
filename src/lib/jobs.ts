import "server-only";
import { after } from "next/server";
import type { SupabaseClient } from "@supabase/supabase-js";
import { unsubscribeToken } from "@/lib/crypto";
import { extractVersion } from "@/lib/documents";
import { env } from "@/lib/env";
import { SendError, sendEmail, sendWhatsApp, type Attachment } from "@/lib/integrations/send";
import { providerReady } from "@/lib/integrations/status";
import { buildQuotePdf } from "@/lib/quotes";
import { adminClient } from "@/lib/supabase/admin";

class Permanent extends Error {}
/** Procesa la cola justo después de responder; si falla o se corta, el worker la recoge. */
export function runSoon() { after(async () => { try { await runJobs(5, false); } catch { console.error("run_soon_error"); } }); }

async function send(db: SupabaseClient, job: any) {
  const id = job.payload.communication_id;
  // Paso atómico en_cola → enviando: garantiza como máximo un intento de entrega simultáneo.
  const { data: c } = await db.from("communications").update({ status: "enviando" }).eq("id", id).eq("organization_id", job.organization_id).eq("status", "en_cola").select("*").maybeSingle();
  if (!c) {
    const { data: x } = await db.from("communications").update({ status: "fallido", error: "Interrumpido durante el envío: comprueba si llegó antes de repetirlo" }).eq("id", id).eq("status", "enviando").select("id").maybeSingle();
    if (x) throw new Permanent("Envío interrumpido, resultado desconocido");
    return { omitido: true };
  }
  const fail = async (message: string, retry: boolean): Promise<never> => {
    const again = retry && job.attempts < job.max_attempts;
    await db.from("communications").update({ status: again ? "en_cola" : "fallido", error: message }).eq("id", id);
    throw again ? new Error(message) : new Permanent(message);
  };
  if (!providerReady(c.organization_id, c.channel)) return fail("Canal no conectado", false);
  const norm = c.channel === "email" ? c.address.trim().toLowerCase() : c.address.replace(/\D/g, "").replace(/^(00)?34(?=\d{9}$)/, "");
  const { data: out } = await db.from("communication_optouts").select("id").eq("organization_id", c.organization_id).eq("channel", c.channel).eq("address_norm", norm).maybeSingle();
  if (out) return fail("El destinatario se dio de baja antes del envío", false);
  try {
    const attachments: Attachment[] = [];
    let quote: any = null;
    if (c.quote_id) {
      const { data: org } = await db.from("organizations").select("*").eq("id", c.organization_id).single();
      const { data: q } = await db.from("quotes").select("id,status,approved_version_id,current_version_id").eq("id", c.quote_id).single();
      quote = q;
      // Solo sale la versión aprobada, y solo si sigue siendo la vigente.
      if (!q || !["validado", "enviado", "aceptado"].includes(q.status) || q.approved_version_id !== q.current_version_id) return await fail("El presupuesto ya no está validado", false);
      const pdf = c.channel === "email" ? await buildQuotePdf(db, org, c.quote_id, q.approved_version_id) : null;
      if (pdf) attachments.push({ filename: pdf.name, content: pdf.bytes, contentType: "application/pdf" });
    }
    const unsubscribe = c.purpose === "comercial" ? `${env.appUrl}/baja/${unsubscribeToken(c.organization_id, c.channel, norm)}` : undefined;
    const text = unsubscribe ? `${c.body}\n\n—\nPara no recibir más comunicaciones comerciales: ${unsubscribe}` : c.body;
    const providerId = c.channel === "email" ? await sendEmail({ id: `${c.id}-${job.id}`, to: c.address, subject: c.subject || "(sin asunto)", text, unsubscribe, attachments }) : await sendWhatsApp(c.address, text);
    await db.from("communications").update({ status: "enviado", sent_at: new Date().toISOString(), provider_message_id: providerId, error: null }).eq("id", id);
    if (quote?.status === "validado" && c.channel === "email") await db.rpc("quote_transition", { p_quote: quote.id, p_action: "enviar", p_comment: "Enviado por email" });
    return { enviado: true };
  } catch (e) {
    if (e instanceof Permanent || (e instanceof Error && e.constructor === Error)) throw e;
    if (e instanceof SendError) return fail(e.message, e.retry);
    return fail("Error interno al preparar el envío", false);
  }
}
const fill = (t: string | null, v: Record<string, string>) => (t ?? "").replace(/\{\{(\w+)\}\}/g, (_, k) => v[k] ?? "");
async function evaluate(db: SupabaseClient, job: any) {
  const { data: rule } = await db.from("automation_rules").select("*, template:message_templates!automation_rules_template_id_fk(*), org:organizations(name)").eq("id", job.rule_id).maybeSingle();
  if (!rule?.enabled) return { omitido: "Regla desactivada" };
  const { data: targets, error } = await db.rpc("rule_targets", { p_rule: rule.id });
  if (error) throw new Error(error.message);
  let applied = 0;
  for (const t of targets) {
    const vars = { nombre: t.contact_name ?? "", referencia: t.label, empresa: rule.org.name };
    const { data, error: e } = await db.rpc("apply_rule", { p_rule: rule.id, p_target: t, p_subject: fill(rule.template?.subject, vars), p_body: fill(rule.template?.body, vars) });
    if (e) throw new Error(e.message);
    if (data) applied++;
  }
  await db.from("automation_rules").update({ last_run_at: new Date().toISOString() }).eq("id", rule.id);
  return { candidatos: targets.length, aplicados: applied };
}
export async function runJobs(limit = 20, schedule = true) {
  const db = adminClient();
  if (schedule) { const { error } = await db.rpc("schedule_due_jobs"); if (error) throw new Error(error.message); }
  const { data: jobs, error } = await db.rpc("claim_jobs", { p_limit: limit });
  if (error) throw new Error(error.message);
  let ok = 0, failed = 0;
  for (const job of jobs as any[]) {
    let result: unknown = null, err: string | null = null, retry = true;
    try {
      if (job.kind === "enviar_comunicacion") result = await send(db, job);
      else if (job.kind === "evaluar_regla") result = await evaluate(db, job);
      else if (job.kind === "extraer_documento") result = await extractVersion(db, job.payload.version_id);
      else {
        const { data, error: e } = await db.rpc(job.kind === "caducar_presupuestos" ? "expire_quotes" : "apply_retention", { p_org: job.organization_id });
        if (e) throw new Error(e.message);
        result = { registros: data };
      }
    } catch (e) { err = (e as Error).message; retry = !(e instanceof Permanent); }
    await db.rpc("finish_job", { p_id: job.id, p_ok: !err, p_error: err, p_result: result, p_retry: retry });
    if (err) { failed++; console.error("job_failed", { id: job.id, kind: job.kind }); } else ok++;
  }
  return { procesados: ok, fallidos: failed };
}
