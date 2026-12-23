"use server";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { requireContext } from "@/lib/auth";
import { newToken, readUnsubscribeToken, sha256 } from "@/lib/crypto";
import { MAX_BYTES, detectMime } from "@/lib/documents";
import { env } from "@/lib/env";
import { dbError } from "@/lib/errors";
import { mailer } from "@/lib/integrations/send";
import { providerReady } from "@/lib/integrations/status";
import { findForm, intake } from "@/lib/intake";
import { PERMISSIONS } from "@/lib/permissions";
import { clientKey, rateLimit } from "@/lib/rate-limit";
import { parseField } from "@/lib/resources/validate";
import type { Field } from "@/lib/resources/registry";
import { adminClient } from "@/lib/supabase/admin";
import type { ActionResult } from "@/components/client";
import { ORG_FIELDS } from "@/lib/org-fields";

const done = (ok: string): ActionResult => { revalidatePath("/", "layout"); return { ok }; };
export async function saveOrganization(_p: ActionResult, form: FormData): Promise<ActionResult> {
  const { db, org } = await requireContext(), v: Record<string, unknown> = {};
  for (const f of ORG_FIELDS as Field[]) { try { v[f.name] = parseField(f, form.get(f.name)?.toString()); } catch (e) { return { error: `${f.label}: ${(e as Error).message}` }; } }
  if (!/^#[0-9a-f]{6}$/i.test(String(v.brand_color))) return { error: "El color debe tener el formato #rrggbb." };
  if (v.website && !/^https?:\/\/[^\s]+$/.test(String(v.website))) return { error: "La web debe empezar por https://" };
  const { data, error } = await db.from("organizations").update(v).eq("id", org.id).select("id");
  return error ? { error: dbError(error) } : data.length ? done("Datos guardados") : { error: "No tienes permiso." };
}
export async function saveLogo(_p: ActionResult, form: FormData): Promise<ActionResult> {
  const { db, org, can } = await requireContext(), file = form.get("logo");
  if (!can("settings:write")) return { error: "No tienes permiso." };
  if (!(file instanceof File) || !file.size) return { error: "Elige una imagen." };
  if (file.size > Math.min(MAX_BYTES, 2e6)) return { error: "El logo supera 2 MB." };
  const bytes = new Uint8Array(await file.arrayBuffer()), mime = await detectMime(bytes, file.name);
  if (mime !== "image/png" && mime !== "image/jpeg") return { error: "Usa un archivo PNG o JPG." };
  const storage = adminClient().storage.from("documentos"), path = `${org.id}/marca/${crypto.randomUUID()}.${mime === "image/png" ? "png" : "jpg"}`;
  const up = await storage.upload(path, bytes, { contentType: mime }); if (up.error) return { error: "No se pudo guardar el logo." };
  const { data, error } = await db.from("organizations").update({ logo_path: path }).eq("id", org.id).select("id");
  if (error || !data.length) { await storage.remove([path]); return { error: "No se pudo guardar el logo." }; }
  if (org.logo_path) await storage.remove([org.logo_path]);
  return done("Logo actualizado");
}
export async function invite(_p: (ActionResult & { link?: string }) | null, form: FormData): Promise<(ActionResult & { link?: string }) | null> {
  const { db, org } = await requireContext(), email = z.email().safeParse(String(form.get("email") ?? "").trim()), role = z.uuid().safeParse(form.get("role"));
  if (!email.success) return { error: "Escribe un email válido." };
  if (!role.success) return { error: "Elige un rol." };
  const token = newToken(), { error } = await db.rpc("create_invitation", { p_org: org.id, p_email: email.data, p_role: role.data, p_token_hash: sha256(token) });
  if (error) return { error: dbError(error) };
  revalidatePath("/configuracion");
  return { ok: "Invitación creada. Envía este enlace a la persona; caduca en 7 días y no se volverá a mostrar.", link: `${env.appUrl}/invitacion/${token}` };
}
export async function revokeInvitation(id: string): Promise<ActionResult> { const { db } = await requireContext(), { error } = await db.rpc("revoke_invitation", { p_id: id }); return error ? { error: dbError(error) } : done("Invitación revocada"); }
export async function setMember(id: string, role: string | null, status: string | null): Promise<ActionResult> { const { db } = await requireContext(), { error } = await db.rpc("set_member", { p_membership: id, p_role: role, p_status: status }); return error ? { error: dbError(error) } : done("Acceso actualizado"); }
export async function setMemberRole(id: string, _p: ActionResult, form: FormData): Promise<ActionResult> { const r = z.uuid().safeParse(form.get("role")); return r.success ? setMember(id, r.data, null) : { error: "Elige un rol." }; }
const ALL = Object.entries(PERMISSIONS).flatMap(([k, g]) => Object.keys(g.actions).map((a) => `${k}:${a}`));
export async function saveRole(id: string | null, _p: ActionResult, form: FormData): Promise<ActionResult> {
  const { db, org } = await requireContext(), permissions = form.getAll("p").map(String).filter((p) => ALL.includes(p)), name = String(form.get("name") ?? "").trim().slice(0, 60);
  if (id) {
    const { data, error } = await db.from("roles").update({ permissions }).eq("id", z.uuid().parse(id)).eq("organization_id", org.id).neq("key", "administrador").select("id");
    return error ? { error: dbError(error) } : data.length ? done("Permisos guardados") : { error: "Solo un administrador puede cambiar permisos." };
  }
  if (!name) return { error: "Escribe un nombre." };
  const key = name.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/[^a-z0-9]+/g, "_").replace(/^_|_$/g, "").slice(0, 40).padEnd(2, "_");
  const { error } = await db.from("roles").insert({ organization_id: org.id, key, name, permissions });
  return error ? { error: dbError(error) } : done("Rol creado");
}
export async function setIntegration(provider: string, enabled: boolean): Promise<ActionResult> {
  const { db, org } = await requireContext();
  if (enabled && !providerReady(org.id, provider)) return { error: "Faltan credenciales: no se puede activar." };
  const { data, error } = await db.from("integration_connections").update({ enabled }).eq("organization_id", org.id).eq("provider", provider).select("id");
  return error ? { error: dbError(error) } : data.length ? done(enabled ? "Canal activado" : "Canal desactivado") : { error: "No tienes permiso." };
}
/** Comprueba credenciales sin enviar ningún mensaje. */
export async function testIntegration(provider: string): Promise<ActionResult> {
  const { org, can } = await requireContext();
  if (!can("settings:write")) return { error: "No tienes permiso." };
  if (!["email", "whatsapp"].includes(provider) || !providerReady(org.id, provider)) return { error: "Faltan credenciales." };
  let err: string | null = null;
  try {
    if (provider === "email") await mailer().verify();
    else { const r = await fetch(`https://graph.facebook.com/${process.env.WHATSAPP_API_VERSION}/${process.env.WHATSAPP_PHONE_NUMBER_ID}?fields=id`, { headers: { Authorization: `Bearer ${process.env.WHATSAPP_ACCESS_TOKEN}` }, signal: AbortSignal.timeout(15000) }); if (!r.ok) throw Object.assign(new Error(), { code: `HTTP ${r.status}` }); }
  } catch (e: any) { err = `Conexión rechazada (${e.code ?? "error"})`; }
  await adminClient().from("integration_connections").update({ last_checked_at: new Date().toISOString(), last_ok: !err, last_error: err }).eq("organization_id", org.id).eq("provider", provider);
  revalidatePath("/configuracion");
  return err ? { error: err } : { ok: "Conexión correcta. No se ha enviado ningún mensaje." };
}
// ---- Público ----
export type RequestState = { ok?: true; error?: string; errors?: Record<string, string>; values?: Record<string, string> } | null;
export async function submitRequest(key: string, _p: RequestState, form: FormData): Promise<RequestState> {
  const values = Object.fromEntries([...form.entries()].filter(([k, v]) => typeof v === "string" && !k.startsWith("$"))) as Record<string, string>;
  if (values.empresa_web) return { ok: true }; // Campo trampa: solo lo rellenan los bots.
  const f = await findForm(key); if (!f) return { error: "Este formulario ya no está disponible." };
  if (!(await rateLimit(`form-ip:${f.id}:${await clientKey()}`, process.env.TRUST_PROXY ? 8 : 60, 3600)) || !(await rateLimit(`form:${f.id}`, 200, 3600))) return { error: "Hemos recibido demasiadas solicitudes. Inténtalo más tarde.", values };
  if (!values.privacidad) return { error: "Confirma que has leído la información de privacidad.", values };
  const r = await intake(f.organization_id, "formulario_web", { ...values, comm_consent: values.comm_consent === "on" }, `Formulario web, ${new Date().toISOString().slice(0, 10)}`);
  return r.error ? { error: r.error, errors: r.errors, values } : { ok: true };
}
export async function unsubscribe(token: string, _p: ActionResult): Promise<ActionResult> {
  const t = readUnsubscribeToken(token); if (!t) return { error: "El enlace no es válido." };
  const { error } = await adminClient().from("communication_optouts").upsert({ organization_id: t.org, channel: t.channel, address_norm: t.address, reason: "Enlace de baja" }, { onConflict: "organization_id,channel,address_norm", ignoreDuplicates: true });
  return error ? { error: "No se pudo registrar la baja. Inténtalo de nuevo." } : { ok: "Baja registrada. No recibirás más comunicaciones comerciales por este canal." };
}
