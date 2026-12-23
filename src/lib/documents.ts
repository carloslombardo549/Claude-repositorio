import "server-only";
import { fileTypeFromBuffer } from "file-type";
import type { SupabaseClient } from "@supabase/supabase-js";
import { sha256 } from "@/lib/crypto";
import { adminClient } from "@/lib/supabase/admin";

export const MAX_BYTES = 20 * 1024 * 1024;
const OOXML = "application/vnd.openxmlformats-officedocument.";
export const ALLOWED: Record<string, string> = {
  "application/pdf": "pdf", "image/jpeg": "jpg", "image/png": "png", "image/webp": "webp", "text/plain": "txt", "text/csv": "csv",
  [`${OOXML}wordprocessingml.document`]: "docx", [`${OOXML}spreadsheetml.sheet`]: "xlsx",
};
/** El tipo se decide por el contenido, no por la extensión ni por lo que declare el navegador. */
export async function detectMime(bytes: Uint8Array, filename: string): Promise<string | null> {
  const t = await fileTypeFromBuffer(bytes);
  if (t) return ALLOWED[t.mime] ? t.mime : null;
  if (!/\.(txt|csv)$/i.test(filename) || bytes.includes(0)) return null;
  try { new TextDecoder("utf-8", { fatal: true }).decode(bytes); } catch { return null; }
  return /\.csv$/i.test(filename) ? "text/csv" : "text/plain";
}
export const safeName = (n: string) => n.normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/[^\w.-]+/g, "_").replace(/^\.+/, "").slice(-100) || "archivo";

/** Requiere haber comprobado antes documents:write y la visibilidad del documento con la sesión del usuario. */
export async function storeVersion(org: string, documentId: string, userId: string, file: File): Promise<{ error?: string; versionId?: string }> {
  if (!file.size) return { error: "El archivo está vacío." };
  if (file.size > MAX_BYTES) return { error: "El archivo supera 20 MB." };
  const bytes = new Uint8Array(await file.arrayBuffer()), mime = await detectMime(bytes, file.name);
  if (!mime) return { error: "Tipo de archivo no admitido. Usa PDF, JPG, PNG, WebP, DOCX, XLSX, TXT o CSV." };
  const db = adminClient(), path = `${org}/${documentId}/${crypto.randomUUID()}.${ALLOWED[mime]}`;
  const up = await db.storage.from("documentos").upload(path, bytes, { contentType: mime });
  if (up.error) { console.error("upload_error", up.error.name); return { error: "No se pudo guardar el archivo." }; }
  const { data, error } = await db.rpc("register_document_version", { p_document: documentId, p_path: path, p_filename: safeName(file.name), p_mime: mime, p_size: file.size, p_sha: sha256(bytes), p_user: userId });
  if (error) { await db.storage.from("documentos").remove([path]); return { error: "No se pudo registrar el archivo." }; }
  return { versionId: data };
}
export function chunk(text: string, size = 1200): string[] {
  const out: string[] = [];
  let cur = "";
  for (const p of text.replace(/\u0000/g, "").split(/\n{2,}|(?<=[.;:])\s+(?=[A-ZÁÉÍÓÚÑ¿¡\d])/)) {
    for (let s = p.trim(); s; s = s.slice(size)) { const part = s.slice(0, size); if (cur && cur.length + part.length > size) { out.push(cur); cur = ""; } cur = cur ? `${cur} ${part}` : part; }
  }
  if (cur) out.push(cur);
  return out;
}
/** Vectores opcionales (Voyage AI). Sin clave se usa solo la búsqueda textual. */
export async function embed(texts: string[], type: "document" | "query"): Promise<number[][] | null> {
  if (!process.env.VOYAGE_API_KEY || !texts.length) return null;
  try {
    const out: number[][] = [];
    for (let i = 0; i < texts.length; i += 100) {
      const r = await fetch("https://api.voyageai.com/v1/embeddings", { method: "POST", signal: AbortSignal.timeout(30000), headers: { Authorization: `Bearer ${process.env.VOYAGE_API_KEY}`, "Content-Type": "application/json" }, body: JSON.stringify({ model: "voyage-3.5", input: texts.slice(i, i + 100), input_type: type, output_dimension: 1024 }) });
      if (!r.ok) throw new Error(String(r.status));
      out.push(...(await r.json()).data.map((d: any) => d.embedding));
    }
    return out;
  } catch (e) { console.error("embed_error", (e as Error).message); return null; }
}
export async function extractVersion(db: SupabaseClient, versionId: string) {
  const { data: v } = await db.from("document_versions").select("*").eq("id", versionId).maybeSingle();
  if (!v) return { omitido: true };
  const { data: blob, error } = await db.storage.from("documentos").download(v.storage_path);
  if (error) throw new Error("Archivo no disponible");
  const bytes = new Uint8Array(await blob.arrayBuffer());
  let pages: { page: number | null; text: string }[] = [], count: number | null = null;
  try {
    if (v.mime === "application/pdf") {
      const { extractText, getDocumentProxy } = await import("unpdf");
      const r = await extractText(await getDocumentProxy(bytes), { mergePages: false });
      count = r.totalPages; pages = (r.text as string[]).map((text, i) => ({ page: i + 1, text }));
    } else if (v.mime.startsWith("text/")) pages = [{ page: null, text: new TextDecoder().decode(bytes) }];
  } catch {
    await db.from("document_versions").update({ extraction_status: "fallida", extraction_error: "El archivo está dañado o protegido" }).eq("id", v.id);
    return { texto: false };
  }
  return storeText(db, v, pages, count);
}
export async function storeText(db: SupabaseClient, v: any, pages: { page: number | null; text: string }[], count: number | null) {
  const chunks = pages.flatMap((p) => chunk(p.text).map((content) => ({ page: p.page, content }))).slice(0, 3000);
  await db.from("document_chunks").delete().eq("version_id", v.id);
  if (chunks.length) {
    const vec = await embed(chunks.map((c) => c.content), "document");
    const rows = chunks.map((c, i) => ({ organization_id: v.organization_id, document_id: v.document_id, version_id: v.id, position: i, ...c, embedding: vec ? JSON.stringify(vec[i]) : null }));
    for (let i = 0; i < rows.length; i += 500) { const { error } = await db.from("document_chunks").insert(rows.slice(i, i + 500)); if (error) throw new Error(`Fragmentos: ${error.code}`); }
  }
  await db.from("document_versions").update({ extraction_status: chunks.length ? "completada" : "sin_texto", extraction_error: null, ...(count ? { page_count: count } : {}) }).eq("id", v.id);
  return { fragmentos: chunks.length };
}
