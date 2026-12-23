import { apiContext } from "@/lib/auth";
import { loadOptions } from "@/lib/resources/query";
export async function GET(request: Request) {
  const c = await apiContext(request); if (c instanceof Response) return c;
  const p = new URL(request.url).searchParams, slug = p.get("recurso") ?? "";
  return Response.json(await loadOptions(c, slug, p.get("q") ?? "", p.get("incluye")));
}
