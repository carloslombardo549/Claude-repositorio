import "server-only";
import type { Options } from "@/components/RecordForm";
import { loadMembers, type Ctx } from "@/lib/auth";
import { toLocalInput } from "@/lib/format";
import { loadOptions } from "./query";
import { RESOURCES, type Field, type Resource } from "./registry";

export function toInput(f: Field, v: unknown): string {
  if (v === null || v === undefined) return "";
  if (f.type === "datetime") return toLocalInput(String(v));
  if (f.type === "tags") return (v as string[]).join(", ");
  if (["money", "number", "percent"].includes(f.type)) return String(v).replace(".", ",");
  return String(v);
}
export async function formData(ctx: Ctx, r: Resource, mode: "create" | "update", initial: Record<string, string>) {
  const fields = r.fields.filter((f) => !f.computed && !(mode === "update" && f.createOnly))
    // «Restringido» solo lo ofrece quien puede ver restringidos.
    .filter((f) => !(r.slug === "documentos" && f.name === "restricted" && !ctx.can("documents:restricted")))
    .filter((f) => f.type !== "relation" || RESOURCES[f.resource!].read.some(ctx.can) || initial[f.name])
    .map((f) => (r.slug === "comunicaciones" && f.name === "status" ? { ...f, options: { borrador: "Borrador", registrado: "Registrado (ya realizada)", cancelado: "Cancelado" } } : f));
  const options: Options = {};
  const members = await loadMembers();
  await Promise.all(fields.map(async (f) => {
    if (f.type === "relation") options[f.name] = await loadOptions(ctx, f.resource!, "", initial[f.name]);
    if (f.type === "user") options[f.name] = { options: members.filter((m) => m.active || m.id === initial[f.name]).map((m) => ({ id: m.id, label: m.name })), more: false };
  }));
  return { fields, options };
}
