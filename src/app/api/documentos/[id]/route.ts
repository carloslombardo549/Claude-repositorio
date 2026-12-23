import { apiContext } from "@/lib/auth";
import { env } from "@/lib/env";
/** Redirige a una URL firmada de 60 s, creada con la sesión del usuario: Storage vuelve a aplicar RLS. */
export async function GET(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const c = await apiContext(request, "documents:read"); if (c instanceof Response) return c;
  const { data: v } = await c.db.from("document_versions").select("id,storage_path,filename,mime").eq("id", (await params).id).eq("organization_id", c.org.id).maybeSingle();
  if (!v) return Response.json({ error: "Documento no encontrado." }, { status: 404 });
  const inline = v.mime === "application/pdf" || v.mime.startsWith("image/");
  const { data, error } = await c.db.storage.from("documentos").createSignedUrl(v.storage_path, 60, inline ? {} : { download: v.filename });
  if (error) return Response.json({ error: "Archivo no disponible." }, { status: 404 });
  await c.db.rpc("log_event", { p_org: c.org.id, p_action: "documento.abierto", p_entity: "document_versions", p_entity_id: v.id, p_metadata: {} });
  return new Response(null, { status: 302, headers: { Location: data.signedUrl.replace(env.supabaseUrl, env.supabasePublicUrl), "Cache-Control": "no-store", "Referrer-Policy": "no-referrer" } });
}
