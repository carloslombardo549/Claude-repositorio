import "server-only";
import { z } from "zod";
import { refreshScore } from "@/lib/leads";
import { parseRecord } from "@/lib/resources/validate";
import { RESOURCES } from "@/lib/resources/registry";
import { adminClient } from "@/lib/supabase/admin";

const FIELDS = ["name", "email", "phone", "province", "city", "postal_code", "property_type", "reform_type", "description", "budget", "urgency"];
export async function findForm(key: string) {
  if (!/^[0-9a-f]{32}$/.test(key)) return null;
  const { data } = await adminClient().from("lead_forms").select("id,organization_id,privacy_text,org:organizations(name,brand_color)").eq("public_key", key).eq("active", true).maybeSingle();
  return data as any as { id: string; organization_id: string; privacy_text: string; org: { name: string; brand_color: string } } | null;
}
/** Alta desde el exterior: solo campos permitidos; nunca responsable, fase ni notas internas. */
export async function intake(org: string, channel: string, input: Record<string, unknown>, consentSource: string, ref?: string): Promise<{ error?: string; errors?: Record<string, string>; id?: string; created?: boolean }> {
  const r = RESOURCES.leads, get = (k: string) => { const v = input[k]; return FIELDS.includes(k) && ["string", "number"].includes(typeof v) && v !== "" ? String(v) : r.fields.find((f) => f.name === k)?.default; };
  const { values, errors } = parseRecord({ ...r, fields: r.fields.filter((f) => FIELDS.includes(f.name)) }, get, "create");
  if (!values.email && !values.phone && !errors.email && !errors.phone) errors.email = "Indica un email o un teléfono";
  if (Object.keys(errors).length) return { errors, error: "Revisa los campos marcados." };
  const consent = z.boolean().catch(false).parse(input.comm_consent), db = adminClient();
  const { data, error } = await db.rpc("create_lead", { p_org: org, p_data: { ...values, channel, comm_consent: consent, consent_source: consent ? consentSource : null, source_ref: ref ?? null }, p_on_duplicate: "actividad" });
  if (error) { console.error("intake_error", error.code); return { error: "No se pudo registrar la solicitud." }; }
  if (data.created) await refreshScore(db, org, data.id);
  return { id: data.id, created: data.created };
}
