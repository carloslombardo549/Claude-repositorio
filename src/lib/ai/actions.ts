"use server";
import { revalidatePath } from "next/cache";
import { requireContext } from "@/lib/auth";
import { dbError } from "@/lib/errors";
import { providerReady } from "@/lib/integrations/status";
import { runSoon } from "@/lib/jobs";
import { adminClient } from "@/lib/supabase/admin";

/** Ejecuta una propuesta confirmada con la sesión del usuario: RLS y funciones vuelven a comprobar los permisos. */
export async function confirmAction(id: string): Promise<{ error?: string; href?: string }> {
  const { db, org, can } = await requireContext();
  if (!can("assistant:use")) return { error: "No tienes permiso." };
  const { data: a, error: claim } = await db.rpc("claim_action", { p_id: id });
  if (claim) return { error: dbError(claim) };
  const p = a.payload, finish = async (r: { error?: string; href?: string }) => {
    await adminClient().from("action_requests").update(r.error ? { status: "fallida", error: r.error } : { status: "ejecutada", result: { enlace: r.href } }).eq("id", id);
    revalidatePath("/", "layout");
    return r;
  };
  try {
    if (a.organization_id !== org.id) return finish({ error: "La propuesta es de otra organización. Cambia de organización y vuelve a pedirla." });
    if (a.kind === "crear_tarea") {
      const { data, error } = await db.from("tasks").insert({ ...p, source: "asistente", organization_id: org.id }).select("id").single();
      return finish(error ? { error: dbError(error) } : { href: `/tareas/${data.id}` });
    }
    if (a.kind === "crear_automatizacion") {
      const { data, error } = await db.from("automation_rules").insert({ ...p, organization_id: org.id }).select("id").single();
      return finish(error ? { error: dbError(error) } : { href: `/automatizaciones/${data.id}` });
    }
    if (a.kind === "crear_presupuesto") {
      const { data, error } = await db.rpc("create_quote_with_lines", { p_org: org.id, p_title: p.title, p_customer: p.customer_id, p_lead: p.lead_id, p_lines: p.lines });
      return finish(error ? { error: dbError(error) } : { href: `/presupuestos/${data.id}` });
    }
    const { data, error } = await db.from("communications").insert({ ...p, organization_id: org.id }).select("id").single();
    if (error) return finish({ error: dbError(error) });
    if (a.kind === "enviar_mensaje") {
      if (!providerReady(org.id, p.channel)) return finish({ error: "Canal no conectado. El mensaje queda como borrador; no se ha enviado." });
      const { error: e } = await db.rpc("queue_communication", { p_id: data.id });
      if (e) return finish({ error: `${dbError(e)} El mensaje queda como borrador; no se ha enviado.` });
      runSoon();
    }
    return finish({ href: `/comunicaciones/${data.id}` });
  } catch { return finish({ error: "No se pudo ejecutar la propuesta." }); }
}
export async function rejectAction(id: string): Promise<{ error?: string }> {
  const { db } = await requireContext(), { error } = await db.rpc("reject_action", { p_id: id });
  return error ? { error: dbError(error) } : {};
}
