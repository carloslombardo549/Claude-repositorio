import { apiContext } from "@/lib/auth";
import { MAX_BYTES, storeVersion } from "@/lib/documents";
import { dbError } from "@/lib/errors";
import { runSoon } from "@/lib/jobs";
import { rateLimit } from "@/lib/rate-limit";
import { RESOURCES } from "@/lib/resources/registry";
import { parseRecord } from "@/lib/resources/validate";

export async function POST(request: Request) {
  const c = await apiContext(request, "documents:write"); if (c instanceof Response) return c;
  const bad = (error: string, status = 400) => Response.json({ error }, { status });
  if (Number(request.headers.get("content-length") ?? 0) > MAX_BYTES + 1e6) return bad("El archivo supera 20 MB.", 413);
  if (!(await rateLimit(`upload:${c.org.id}:${c.userId}`, 200, 3600))) return bad("Demasiadas subidas. Espera un poco.", 429);
  const form = await request.formData().catch(() => null), file = form?.get("file");
  if (!form || !(file instanceof File)) return bad("Elige un archivo.");
  let id = form.get("document_id")?.toString(), created = false;
  if (id) {
    // La consulta con la sesión del usuario aplica organización y restricción.
    const { data } = await c.db.from("documents").select("id").eq("id", id).eq("organization_id", c.org.id).maybeSingle();
    if (!data) return bad("Documento no encontrado.", 404);
  } else {
    const { values, errors } = parseRecord(RESOURCES.documentos, (n) => (n === "title" ? form.get(n)?.toString().trim() || file.name : form.get(n)?.toString()), "create"), first = Object.entries(errors)[0];
    if (first) return bad(`${RESOURCES.documentos.fields.find((f) => f.name === first[0])?.label}: ${first[1]}`);
    const { data, error } = await c.db.from("documents").insert({ ...values, organization_id: c.org.id }).select("id").single();
    if (error) return bad(dbError(error));
    id = data.id as string; created = true;
  }
  const r = await storeVersion(c.org.id, id, c.userId, file);
  if (r.error) { if (created) { const { adminClient } = await import("@/lib/supabase/admin"); await adminClient().from("documents").delete().eq("id", id); } return bad(r.error); }
  runSoon();
  return Response.json({ id });
}
