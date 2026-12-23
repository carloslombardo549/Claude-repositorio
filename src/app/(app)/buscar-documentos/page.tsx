import Link from "next/link";
import { notFound } from "next/navigation";
import { Empty, PageHeader } from "@/components/ui";
import { requireContext } from "@/lib/auth";
import { embed } from "@/lib/documents";
import { rateLimit } from "@/lib/rate-limit";
import { DOC_KIND } from "@/lib/resources/registry";
export const metadata = { title: "Buscar en documentos" };
export default async function Page({ searchParams }: { searchParams: Promise<{ q?: string }> }) {
  const q = ((await searchParams).q ?? "").trim().slice(0, 300), ctx = await requireContext(); if (!ctx.can("documents:read")) notFound();
  const vec = q && process.env.VOYAGE_API_KEY && (await rateLimit(`embed:${ctx.org.id}:${ctx.userId}`, 200, 3600)) ? await embed([q], "query") : null;
  const { data, error } = q ? await ctx.db.rpc("search_documents", { p_org: ctx.org.id, p_query: q, p_embedding: vec ? JSON.stringify(vec[0]) : null, p_limit: 20 }) : { data: [], error: null };
  if (error) throw new Error(`Búsqueda: ${error.code}`);
  return (<><PageHeader title="Buscar en documentos" back={{ href: "/documentos", label: "Documentos" }} intro={process.env.VOYAGE_API_KEY ? "Busca por palabras y por significado." : "Busca por palabras. La búsqueda por significado no está conectada."} />
    <form className="mb-5 flex max-w-2xl gap-2"><input type="search" name="q" defaultValue={q} required minLength={2} aria-label="Texto que buscar" className="input" /><button className="btn btn-primary">Buscar</button></form>
    {q && !data?.length && <Empty>Sin resultados. Los escaneos necesitan la extracción con IA para poder buscarse.</Empty>}
    <ol className="grid max-w-4xl gap-3">{data?.map((h: any, i: number) => <li key={i} className="panel p-4"><Link className="link font-medium" href={`/documentos/${h.document_id}${h.chunk_id ? `?fragmento=${h.chunk_id}#f-${h.chunk_id}` : ""}`}>{h.title}</Link><span className="ml-2 text-sm text-muted">{[DOC_KIND[h.kind as keyof typeof DOC_KIND], h.page && `página ${h.page}`, `coincidencia por ${h.method}`].filter(Boolean).join(" · ")}</span><p className="mt-1.5 line-clamp-4 text-sm">{h.fragment}</p></li>)}</ol></>);
}
