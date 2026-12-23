"use server";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";
import { requireContext } from "@/lib/auth";
import { dbError } from "@/lib/errors";
import { providerReady } from "@/lib/integrations/status";
import { runSoon } from "@/lib/jobs";
import { RESOURCES } from "@/lib/resources/registry";
import { parseField, parseRecord } from "@/lib/resources/validate";
import type { ActionResult } from "@/components/client";

const id = z.uuid();
const done = (ok: string): ActionResult => { revalidatePath("/", "layout"); return { ok }; };
/** Llama a una función de base de datos; los permisos y las reglas se comprueban allí. */
async function rpc(fn: string, args: Record<string, unknown>, ok: string): Promise<ActionResult> {
  const { db } = await requireContext();
  const { error } = await db.rpc(fn, args);
  return error ? { error: dbError(error) } : done(ok);
}

// ---- Leads ----
export async function moveLead(lead: string, stage: string, reason?: string): Promise<ActionResult> {
  const { db, org } = await requireContext();
  const { data, error } = await db.from("leads").update({ stage_id: id.parse(stage), ...(reason ? { lost_reason: reason.slice(0, 500) } : {}) }).eq("id", id.parse(lead)).eq("organization_id", org.id).select("id");
  if (error) return { error: dbError(error) };
  return data.length ? done("Fase actualizada") : { error: "No tienes permiso para mover este lead." };
}
export async function addActivity(lead: string, _p: ActionResult, form: FormData): Promise<ActionResult> {
  const { db, org } = await requireContext();
  const p = z.object({ kind: z.enum(["nota", "llamada", "email", "whatsapp", "visita"]), summary: z.string().trim().min(1).max(500), outcome: z.string().trim().max(4000) }).safeParse(Object.fromEntries(form));
  if (!p.success) return { error: "Escribe un resumen de la actividad." };
  const { error } = await db.from("lead_activities").insert({ ...p.data, outcome: p.data.outcome || null, lead_id: id.parse(lead), organization_id: org.id });
  return error ? { error: dbError(error) } : done("Actividad registrada");
}
export const anonymizeLead = async (lead: string) => rpc("anonymize_lead", { p_lead: lead }, "Datos personales eliminados");
export async function leadToCustomer(lead: string): Promise<ActionResult> {
  const { db, org } = await requireContext();
  const { data: l } = await db.from("leads").select("*").eq("id", id.parse(lead)).eq("organization_id", org.id).single();
  if (!l) return { error: "Lead no encontrado." };
  if (l.customer_id) return { error: "El lead ya está vinculado a un cliente." };
  // Reutiliza un cliente existente con el mismo email o teléfono.
  let found: any = null;
  if (l.email_norm) found = (await db.from("customers").select("id").eq("organization_id", org.id).eq("email_norm", l.email_norm).limit(1)).data?.[0];
  if (!found && l.phone_norm) found = (await db.from("customers").select("id").eq("organization_id", org.id).eq("phone_norm", l.phone_norm).limit(1)).data?.[0];
  if (!found) {
    const { data, error } = await db.from("customers").insert({ organization_id: org.id, name: l.name, email: l.email, phone: l.phone, address: l.address, city: l.city, province: l.province, postal_code: l.postal_code, comm_consent: l.comm_consent, comm_consent_at: l.comm_consent_at, consent_source: l.consent_source }).select("id").single();
    if (error) return { error: dbError(error) };
    found = data;
  }
  const { error } = await db.from("leads").update({ customer_id: found.id }).eq("id", lead);
  return error ? { error: dbError(error) } : done("Cliente vinculado");
}

// ---- Presupuestos ----
export const quoteTransition = async (quote: string, action: string, comment?: string) => rpc("quote_transition", { p_quote: quote, p_action: action, p_comment: comment ?? null }, "Estado actualizado");
export const quoteNewVersion = async (quote: string) => rpc("quote_new_version", { p_quote: quote }, "Revisión creada");
export async function createWork(quote: string): Promise<ActionResult> {
  const { db } = await requireContext();
  const { data, error } = await db.rpc("create_work_from_quote", { p_quote: quote, p_name: "" });
  if (error) return { error: dbError(error) };
  revalidatePath("/", "layout");
  redirect(`/obras/${data}`);
}
const LINE = [
  { name: "chapter", label: "Capítulo", type: "text" }, { name: "description", label: "Descripción", type: "text", required: true }, { name: "category", label: "Categoría", type: "select", required: true, options: { mano_obra: "", material: "", subcontrata: "", maquinaria: "", otros: "" } },
  { name: "unit", label: "Unidad", type: "text", required: true }, { name: "quantity", label: "Cantidad", type: "number" }, { name: "unit_cost", label: "Coste", type: "money" }, { name: "unit_price", label: "Precio", type: "money" }, { name: "discount_pct", label: "Descuento", type: "percent" }, { name: "tax_rate", label: "Impuesto", type: "percent" },
] as const;
export async function saveLine(version: string, line: string | null, _p: ActionResult, form: FormData): Promise<ActionResult> {
  const { db, org } = await requireContext();
  const v: Record<string, unknown> = {};
  for (const f of LINE) { try { v[f.name] = parseField(f as any, form.get(f.name)?.toString()); } catch (e) { return { error: `${f.label}: ${(e as Error).message}` }; } }
  v.discount_pct ??= "0";
  const q = line ? db.from("quote_lines").update(v).eq("id", id.parse(line)).eq("version_id", id.parse(version)).select("id")
    : db.from("quote_lines").insert({ ...v, version_id: id.parse(version), organization_id: org.id, position: Number((await db.from("quote_lines").select("position").eq("version_id", version).order("position", { ascending: false }).limit(1)).data?.[0]?.position ?? 0) + 1 }).select("id");
  const { data, error } = await q;
  if (error) return { error: dbError(error) };
  return data.length ? done(line ? "Partida guardada" : "Partida añadida") : { error: "No se pudo guardar: comprueba tus permisos." };
}
export async function addCatalogLine(version: string, _p: ActionResult, form: FormData): Promise<ActionResult> {
  const { db, org } = await requireContext();
  const item = id.safeParse(form.get("item"));
  if (!item.success) return { error: "Elige una partida del catálogo." };
  let quantity: unknown;
  try { quantity = parseField({ name: "q", label: "", type: "number" }, form.get("quantity")?.toString()); } catch (e) { return { error: (e as Error).message }; }
  const { data: i } = await db.from("price_items").select("*").eq("id", item.data).eq("organization_id", org.id).single();
  if (!i) return { error: "Partida no encontrada." };
  const { data: last } = await db.from("quote_lines").select("position").eq("version_id", id.parse(version)).order("position", { ascending: false }).limit(1);
  const { error } = await db.from("quote_lines").insert({ organization_id: org.id, version_id: version, price_item_id: i.id, position: (last?.[0]?.position ?? 0) + 1, chapter: String(form.get("chapter") ?? "").trim() || null, category: i.category, description: i.name, unit: i.unit, quantity, unit_cost: i.unit_cost, unit_price: i.unit_price, tax_rate: i.tax_rate });
  return error ? { error: dbError(error) } : done(i.approved ? "Partida añadida" : "Partida añadida. Su precio no está aprobado en el catálogo: revísalo.");
}
export async function addTemplateLines(version: string, _p: ActionResult, form: FormData): Promise<ActionResult> {
  const { db, org } = await requireContext();
  const t = id.safeParse(form.get("template"));
  if (!t.success) return { error: "Elige una plantilla." };
  const { data: lines } = await db.from("quote_template_lines").select("*, item:price_items!quote_template_lines_price_item_id_fk(*)").eq("template_id", t.data).eq("organization_id", org.id).order("position");
  if (!lines?.length) return { error: "La plantilla no tiene partidas." };
  const { data: last } = await db.from("quote_lines").select("position").eq("version_id", id.parse(version)).order("position", { ascending: false }).limit(1);
  const base = last?.[0]?.position ?? 0;
  const { error } = await db.from("quote_lines").insert(lines.map((l: any, n: number) => ({ organization_id: org.id, version_id: version, price_item_id: l.price_item_id, position: base + n + 1, chapter: l.chapter, category: l.item?.category ?? l.category, description: l.description, unit: l.item?.unit ?? l.unit, unit_cost: l.item?.unit_cost ?? null, unit_price: l.item?.unit_price ?? null, tax_rate: l.item?.tax_rate ?? null })));
  return error ? { error: dbError(error) } : done("Partidas añadidas. Completa las cantidades.");
}
export async function removeRow(table: "quote_lines" | "quote_template_lines" | "purchase_order_lines" | "work_phase_dependencies", row: string): Promise<ActionResult> {
  if (!["quote_lines", "quote_template_lines", "purchase_order_lines", "work_phase_dependencies"].includes(table)) return { error: "Operación no disponible." };
  const { db, org } = await requireContext();
  const { data, error } = await db.from(table).delete().eq("id", id.parse(row)).eq("organization_id", org.id).select("id");
  if (error) return { error: dbError(error) };
  return data.length ? done("Eliminado") : { error: "No tienes permiso para eliminarlo." };
}
export async function saveVersion(version: string, _p: ActionResult, form: FormData): Promise<ActionResult> {
  const { db, org } = await requireContext();
  try {
    const v = { discount_pct: parseField({ name: "d", label: "", type: "percent" }, form.get("discount_pct")?.toString()) ?? "0", valid_until: parseField({ name: "v", label: "", type: "date" }, form.get("valid_until")?.toString()), terms: parseField({ name: "t", label: "", type: "textarea" }, form.get("terms")?.toString()), notes: parseField({ name: "n", label: "", type: "textarea" }, form.get("notes")?.toString()) };
    const { data, error } = await db.from("quote_versions").update(v).eq("id", id.parse(version)).eq("organization_id", org.id).select("id");
    if (error) return { error: dbError(error) };
    return data.length ? done("Condiciones guardadas") : { error: "No tienes permiso." };
  } catch (e) { return { error: (e as Error).message }; }
}
export async function addTemplateLine(template: string, _p: ActionResult, form: FormData): Promise<ActionResult> {
  const { db, org } = await requireContext();
  const item = String(form.get("item") ?? ""), free = String(form.get("description") ?? "").trim().slice(0, 500);
  const { data: i } = item ? await db.from("price_items").select("id,name,unit,category").eq("id", id.parse(item)).eq("organization_id", org.id).single() : { data: null };
  if (!i && !free) return { error: "Elige una partida o escribe una descripción." };
  const { error } = await db.from("quote_template_lines").insert({ organization_id: org.id, template_id: id.parse(template), price_item_id: i?.id ?? null, description: free || i!.name, unit: i?.unit ?? "ud", category: i?.category ?? "otros", chapter: String(form.get("chapter") ?? "").trim() || null, position: Math.floor(Date.now() / 1000) % 2e9 });
  return error ? { error: dbError(error) } : done("Partida añadida");
}
export const approvePrice = async (item: string, approved: boolean) => rpc("approve_price_item", { p_id: item, p_approved: approved }, approved ? "Precio aprobado" : "Aprobación retirada");

// ---- Compras y obras ----
export const orderTransition = async (order: string, action: string) => rpc("purchase_order_transition", { p_id: order, p_action: action }, "Pedido actualizado");
export async function addOrderLine(order: string, _p: ActionResult, form: FormData): Promise<ActionResult> {
  const { db, org } = await requireContext();
  try {
    const v = { description: parseField({ name: "", label: "", type: "text", required: true }, form.get("description")?.toString()), unit: form.get("unit")?.toString().trim() || "ud", quantity: parseField({ name: "", label: "", type: "number", required: true }, form.get("quantity")?.toString()), unit_cost: parseField({ name: "", label: "", type: "money", required: true }, form.get("unit_cost")?.toString()), material_id: form.get("material_id")?.toString() || null };
    const { error } = await db.from("purchase_order_lines").insert({ ...v, organization_id: org.id, purchase_order_id: id.parse(order) });
    return error ? { error: dbError(error) } : done("Línea añadida");
  } catch (e) { return { error: (e as Error).message }; }
}
export async function addDependency(_p: ActionResult, form: FormData): Promise<ActionResult> {
  const { db, org } = await requireContext();
  const p = z.object({ phase_id: id, depends_on_id: id }).safeParse(Object.fromEntries(form));
  if (!p.success) return { error: "Elige las dos fases." };
  const { error } = await db.from("work_phase_dependencies").insert({ ...p.data, organization_id: org.id });
  return error ? { error: dbError(error) } : done("Dependencia añadida");
}
export async function setTaskStatus(task: string, status: "hecha" | "pendiente"): Promise<ActionResult> {
  const { db, org } = await requireContext();
  const { data, error } = await db.from("tasks").update({ status }).eq("id", id.parse(task)).eq("organization_id", org.id).select("id");
  if (error) return { error: dbError(error) };
  return data.length ? done("Tarea actualizada") : { error: "No tienes permiso." };
}

// ---- Comunicaciones, campañas y automatizaciones ----
export async function sendCommunication(comm: string): Promise<ActionResult> {
  const { db, org } = await requireContext();
  const { data: c } = await db.from("communications").select("channel").eq("id", id.parse(comm)).eq("organization_id", org.id).maybeSingle();
  if (!c) return { error: "Comunicación no encontrada." };
  if (!providerReady(org.id, c.channel)) return { error: `Canal «${c.channel}» no conectado. El mensaje sigue en borrador; no se ha enviado nada.` };
  const { error } = await db.rpc("queue_communication", { p_id: comm });
  if (error) return { error: dbError(error) };
  runSoon();
  return done("En cola de envío. El estado cambiará a «Enviado» cuando el servidor de correo o WhatsApp lo acepte.");
}
export const approveCampaign = async (c: string) => rpc("approve_campaign", { p_id: c }, "Campaña aprobada");
export async function launchCampaign(c: string): Promise<ActionResult> {
  const { db, org } = await requireContext();
  const { data: row } = await db.from("campaigns").select("channel").eq("id", id.parse(c)).eq("organization_id", org.id).maybeSingle();
  if (!row || !providerReady(org.id, row.channel)) return { error: "Canal no conectado. No se ha enviado nada." };
  const { data, error } = await db.rpc("launch_campaign", { p_id: c });
  if (error) return { error: dbError(error) };
  runSoon();
  return done(`${data.encolados} mensajes en cola${data.errores.length ? `; ${data.errores.length} excluidos: ${data.errores[0].error}` : ""}.`);
}
export async function addOptOut(channel: string, address: string): Promise<ActionResult> {
  const { db, org } = await requireContext();
  const norm = channel === "email" ? address.trim().toLowerCase() : address.replace(/\D/g, "").replace(/^(00)?34(?=\d{9}$)/, "");
  if (!norm) return { error: "Falta la dirección." };
  const { error } = await db.from("communication_optouts").insert({ organization_id: org.id, channel, address_norm: norm, reason: "Registrada por el equipo" });
  return error ? { error: error.code === "23505" ? "Ya constaba la baja." : dbError(error) } : done("Baja registrada");
}
export const setRule = async (rule: string, on: boolean) => rpc("set_rule_enabled", { p_id: rule, p_enabled: on }, on ? "Regla aprobada y activa" : "Regla desactivada");
export async function runRule(rule: string): Promise<ActionResult> { const r = await rpc("run_rule_now", { p_id: rule }, "Ejecución en cola. Consulta el resultado en Ejecuciones."); runSoon(); return r; }
export async function retryJob(job: string): Promise<ActionResult> { const r = await rpc("retry_job", { p_id: job }, "Trabajo en cola"); runSoon(); return r; }

// ---- Importación ----
export type ImportState = { error?: string; preview?: { total: number; valid: number; errors: { row: number; message: string }[]; sample: Record<string, string>[]; csv: string }; done?: { created: number; duplicates: number; errors: { row: number; message: string }[] } } | null;
export async function importCsv(slug: string, _p: ImportState, form: FormData): Promise<ImportState> {
  const { parseCsv } = await import("@/lib/csv");
  const { refreshScore } = await import("@/lib/leads");
  const ctx = await requireContext(), r = Object.hasOwn(RESOURCES, slug) ? RESOURCES[slug] : undefined;
  if (!r?.import || !ctx.can(r.write)) return { error: "No tienes permiso para importar." };
  const file = form.get("file"), confirm = form.get("confirm") === "1";
  const text = confirm ? String(form.get("csv") ?? "") : file instanceof File && file.size ? file.size > 2e6 ? null : await file.text() : "";
  if (text === null) return { error: "El archivo supera 2 MB. Divídelo en partes." };
  if (!text.trim()) return { error: "Elige un archivo CSV." };
  const { headers, rows, errors: syntax } = parseCsv(text);
  const fields = r.fields.filter((f) => !f.computed && !["relation", "user"].includes(f.type));
  const missing = fields.filter((f) => f.required && !f.default && !headers.includes(f.name));
  if (missing.length) return { error: `Faltan columnas obligatorias: ${missing.map((f) => f.name).join(", ")}.` };
  const unknown = headers.filter((h) => !fields.some((f) => f.name === h));
  if (unknown.length) return { error: `Columnas no reconocidas: ${unknown.join(", ")}. Usa la plantilla.` };
  if (!rows.length) return { error: "El archivo no tiene filas." };
  if (rows.length > 2000) return { error: "Máximo 2.000 filas por archivo." };
  if (syntax.length) return { error: `El CSV tiene errores de formato. ${syntax.slice(0, 5).join("; ")}` };
  const parsed = rows.map((row, i) => {
    // Las opciones admiten la clave o la etiqueta visible.
    const p = parseRecord({ ...r, fields }, (n) => { const f = fields.find((x) => x.name === n)!, v = row[n]?.trim(); return (f.options && v && Object.entries(f.options).find(([, l]) => l.toLowerCase() === v.toLowerCase())?.[0]) || v || f.default; }, "create");
    return { row: i + 2, ...p };
  });
  const bad = parsed.filter((p) => Object.keys(p.errors).length).map((p) => ({ row: p.row, message: Object.entries(p.errors).map(([k, m]) => `${k}: ${m}`).join("; ") }));
  const good = parsed.filter((p) => !Object.keys(p.errors).length);
  if (!confirm) return { preview: { total: rows.length, valid: good.length, errors: bad.slice(0, 50), sample: rows.slice(0, 5), csv: text } };
  let created = 0, duplicates = 0;
  const errors = [...bad];
  for (const p of good) {
    if (slug === "leads") {
      const { data, error } = await ctx.db.rpc("create_lead", { p_org: ctx.org.id, p_data: { ...p.values, channel: headers.includes("channel") ? p.values.channel : "importacion" } });
      if (error) errors.push({ row: p.row, message: dbError(error) });
      else if (data.created) { created++; await refreshScore(ctx.db, ctx.org.id, data.id); } else duplicates++;
    } else {
      const { error } = await ctx.db.from(r.table).insert({ ...p.values, organization_id: ctx.org.id });
      if (!error) created++; else if (error.code === "23505") duplicates++; else errors.push({ row: p.row, message: dbError(error) });
    }
  }
  await ctx.db.rpc("log_event", { p_org: ctx.org.id, p_action: "importacion", p_entity: r.table, p_entity_id: null, p_metadata: { creados: created, duplicados: duplicates, errores: errors.length } });
  revalidatePath("/", "layout");
  return { done: { created, duplicates, errors: errors.slice(0, 50) } };
}
