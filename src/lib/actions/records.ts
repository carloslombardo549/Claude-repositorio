"use server";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { requireContext } from "@/lib/auth";
import { dbError } from "@/lib/errors";
import { refreshScore } from "@/lib/leads";
import { RESOURCES } from "@/lib/resources/registry";
import { parseRecord } from "@/lib/resources/validate";
import { adminClient } from "@/lib/supabase/admin";

export type FormState = { error?: string; errors?: Record<string, string>; values?: Record<string, string>; duplicate?: { id: string; label: string }; ok?: string } | null;

export async function saveRecord(slug: string, id: string | null, _prev: FormState, form: FormData): Promise<FormState> {
  const ctx = await requireContext();
  const r = Object.hasOwn(RESOURCES, slug) ? RESOURCES[slug] : undefined;
  if (!r || (id ? r.noEdit : r.noCreate)) return { error: "Operación no disponible." };
  if (!ctx.can(r.write)) return { error: "No tienes permiso para esta operación." };
  const { values, errors } = parseRecord(r, (n) => form.get(n)?.toString(), id ? "update" : "create");
  const raw = Object.fromEntries([...form.entries()].filter(([k, v]) => typeof v === "string" && !k.startsWith("$")) as [string, string][]);
  if (Object.keys(errors).length) return { errors, error: "Revisa los campos marcados.", values: raw };

  let savedId = id;
  if (id) {
    // Bloqueo optimista: si otra persona guardó antes, no se pisan sus cambios.
    let q = ctx.db.from(r.table).update(values).eq("id", id).eq("organization_id", ctx.org.id);
    const seen = form.get("__version")?.toString();
    if (seen) q = q.eq("updated_at", seen);
    const { data, error } = await q.select("id");
    if (error) return { error: dbError(error), values: raw };
    if (!data.length) return { error: "El registro ha cambiado o ya no existe. Recarga la página para ver la última versión.", values: raw };
  } else if (r.slug === "leads") {
    const { data, error } = await ctx.db.rpc("create_lead", { p_org: ctx.org.id, p_data: values, p_on_duplicate: form.get("__duplicado") === "crear" ? "crear" : "avisar" });
    if (error) return { error: dbError(error), values: raw };
    if (!data.created) return { duplicate: { id: data.id, label: `${data.code} · ${data.name ?? ""}` }, values: raw };
    savedId = data.id;
  } else {
    const { data, error } = await ctx.db.from(r.table).insert({ ...values, organization_id: ctx.org.id }).select("id").single();
    if (error) return { error: dbError(error), values: raw };
    savedId = data.id;
  }
  if (r.slug === "leads" && savedId) await refreshScore(ctx.db, ctx.org.id, savedId);
  revalidatePath("/", "layout");
  const back = form.get("__volver")?.toString();
  redirect(back && /^\/[a-z]/.test(back) ? back : `/${r.slug}/${savedId}`);
}

export async function deleteRecord(slug: string, id: string): Promise<FormState> {
  const ctx = await requireContext();
  const r = Object.hasOwn(RESOURCES, slug) ? RESOURCES[slug] : undefined;
  if (!r?.delete || !ctx.can(r.delete)) return { error: "No tienes permiso para eliminar." };
  let paths: string[] = [];
  if (r.slug === "documentos") {
    const { data } = await ctx.db.from("document_versions").select("storage_path").eq("document_id", id).eq("organization_id", ctx.org.id);
    paths = (data ?? []).map((v) => v.storage_path);
  }
  const { data, error } = await ctx.db.from(r.table).delete().eq("id", id).eq("organization_id", ctx.org.id).select("id");
  if (error) return { error: dbError(error) };
  if (!data.length) return { error: "El registro no existe o no puedes eliminarlo." };
  if (paths.length) {
    const { error: e } = await adminClient().storage.from("documentos").remove(paths);
    if (e) console.error("storage_remove_error", { count: paths.length });
  }
  revalidatePath("/", "layout");
  redirect(`/${r.slug}`);
}
