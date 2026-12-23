import Link from "next/link";
import { Empty, PageHeader, Section } from "@/components/ui";
import { requireContext } from "@/lib/auth";
import { cleanSearch } from "@/lib/resources/query";
import { RESOURCES, rowTitle } from "@/lib/resources/registry";
export const metadata = { title: "Buscar" };
const IN = ["leads", "clientes", "presupuestos", "obras", "tareas", "incidencias", "proveedores", "partidas", "documentos", "facturas"];
export default async function Search({ searchParams }: { searchParams: Promise<{ q?: string }> }) {
  const q = cleanSearch((await searchParams).q ?? ""), ctx = await requireContext();
  const groups = q.length < 2 ? [] : (await Promise.all(IN.map((s) => RESOURCES[s]).filter((r) => r.read.some(ctx.can)).map(async (r) => {
    const { data } = await ctx.db.from(r.table).select("*").eq("organization_id", ctx.org.id).or(r.search.map((c) => `${c}.ilike.%${q}%`).join(",")).limit(8);
    return { r, rows: data ?? [] };
  }))).filter((g) => g.rows.length);
  return (<><PageHeader title={q ? `Resultados para «${q}»` : "Buscar"} />
    {!groups.length && <Empty>{q.length < 2 ? "Escribe al menos dos caracteres." : "Sin resultados. Prueba con otro nombre, código, email o teléfono."}</Empty>}
    <div className="grid gap-4 md:grid-cols-2">{groups.map(({ r, rows }) => <Section key={r.slug} title={r.many}><ul className="grid gap-1.5">{rows.map((x: any) => <li key={x.id}><Link className="link" href={`/${r.slug}/${x.id}`}>{rowTitle(r, x)}</Link></li>)}</ul></Section>)}</div></>);
}
