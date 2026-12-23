import { apiContext } from "@/lib/auth";
export async function GET(request: Request) {
  const c = await apiContext(request); if (c instanceof Response) return c;
  if (!c.org.logo_path) return new Response(null, { status: 404 });
  const { data, error } = await c.db.storage.from("documentos").download(c.org.logo_path);
  if (error) return new Response(null, { status: 404 });
  return new Response(data, { headers: { "Content-Type": data.type, "Cache-Control": "private, max-age=300" } });
}
