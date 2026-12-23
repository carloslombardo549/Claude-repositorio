import { apiContext } from "@/lib/auth";
import { pdfResponse } from "@/lib/pdf";
import { buildQuotePdf } from "@/lib/quotes";
export async function GET(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const c = await apiContext(request, "quotes:read"); if (c instanceof Response) return c;
  const r = await buildQuotePdf(c.db, c.org, (await params).id, new URL(request.url).searchParams.get("version"));
  return r ? pdfResponse(r.name, r.bytes) : Response.json({ error: "Presupuesto no encontrado." }, { status: 404 });
}
