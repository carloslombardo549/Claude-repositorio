import Link from "next/link";
import { notFound } from "next/navigation";
import { Value } from "@/components/values";
import { Empty, PageHeader, Table } from "@/components/ui";
import { loadMembers, requireContext } from "@/lib/auth";
import { RESOURCES } from "@/lib/resources/registry";
import { PAGE, buildQuery, loadOptions, type ListParams } from "@/lib/resources/query";

type P = { params: Promise<{ recurso: string }>; searchParams: Promise<ListParams> };
export async function generateMetadata({ params }: P) { return { title: RESOURCES[(await params).recurso]?.many }; }

const VIEWS: Record<string, string> = { abiertos: "Solo abiertos", seguimiento: "Seguimientos hasta 7 días", atrasadas: "Solo atrasadas", abiertas: "Solo abiertas", graves: "Abiertas de gravedad alta o crítica", vencidas: "Vencidas sin saldar", previstos: "Validados y enviados" };

export default async function List({ params, searchParams }: P) {
  const { recurso } = await params, sp = await searchParams, ctx = await requireContext();
  const r = Object.hasOwn(RESOURCES, recurso) ? RESOURCES[recurso] : undefined;
  if (!r || !r.read.some(ctx.can)) notFound();
  const page = Math.max(1, Math.min(10000, Number(sp.pagina) || 1));
  const filters = r.fields.filter((f) => f.filter);
  const [res, members, ...opts] = await Promise.all([
    buildQuery(ctx, r, sp, true).range((page - 1) * PAGE, page * PAGE - 1), loadMembers(),
    ...filters.filter((f) => f.type === "relation").map((f) => loadOptions(ctx, f.resource!, "", sp[f.name])),
  ]);
  if (res.error && res.error.code !== "PGRST103") throw new Error(`Listado ${r.slug}: ${res.error.code}`);
  const rows: any[] = res.data ?? [], total = res.count ?? 0, pages = Math.max(1, Math.ceil(total / PAGE));
  const names = new Map(members.map((m) => [m.id, m.name]));
  const relOpts = Object.fromEntries(filters.filter((f) => f.type === "relation").map((f, i) => [f.name, opts[i].options]));
  const cols = r.fields.filter((f) => f.list), linkCol = cols.find((f) => f.name === r.title) ?? cols[0];
  const active = Object.entries(sp).some(([k, v]) => v && !["pagina", "orden", "dir"].includes(k));
  const url = (o: ListParams) => { const u = new URLSearchParams(); for (const [k, v] of Object.entries({ ...sp, ...o })) if (v) u.set(k, String(v)); return `/${r.slug}?${u}`; };
  return (
    <>
      <PageHeader title={r.many} intro={r.intro}>
        {ctx.can("reports:export") && total > 0 && <a className="btn" href={`/api/exportar/${r.slug}?${new URLSearchParams(Object.entries(sp).filter(([, v]) => v) as [string, string][])}`}>Exportar CSV</a>}
        {r.import && ctx.can(r.write) && <Link className="btn" href={`/importar/${r.slug}`}>Importar CSV</Link>}
        {r.slug === "materiales" && <Link className="btn" href="/movimientos">Movimientos</Link>}
        {!r.noCreate && ctx.can(r.write) && <Link className="btn btn-primary" href={`/${r.slug}/nuevo`}>{r.fem ? "Nueva" : "Nuevo"} {r.one}</Link>}
      </PageHeader>
      <form className="mb-4 flex flex-wrap items-end gap-3" aria-label="Filtros">
        {sp.vista && <input type="hidden" name="vista" value={sp.vista} />}
        <label className="text-sm font-medium">Buscar<input type="search" name="q" defaultValue={sp.q} className="input mt-1 w-52 font-normal" /></label>
        {filters.map((f) => (
          <label key={f.name} className="text-sm font-medium">{f.label}
            {f.type === "text" ? <input name={f.name} defaultValue={sp[f.name]} className="input mt-1 w-36 font-normal" /> : (
              <select name={f.name} defaultValue={sp[f.name] ?? ""} className="input mt-1 w-44 font-normal"><option value="">Todos</option>
                {f.type === "bool" && <><option value="true">Sí</option><option value="false">No</option></>}
                {f.type === "select" && Object.entries(f.options!).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
                {f.type === "user" && <><option value="ninguno">Sin asignar</option>{members.map((m) => <option key={m.id} value={m.id}>{m.name}</option>)}</>}
                {f.type === "relation" && relOpts[f.name].map((o) => <option key={o.id} value={o.id}>{o.label}</option>)}
              </select>)}
          </label>
        ))}
        <label className="text-sm font-medium">Desde<input type="date" name="desde" defaultValue={sp.desde} className="input mt-1 font-normal" /></label>
        <label className="text-sm font-medium">Hasta<input type="date" name="hasta" defaultValue={sp.hasta} className="input mt-1 font-normal" /></label>
        <button className="btn">Filtrar</button>{active && <Link className="btn" href={`/${r.slug}`}>Quitar filtros</Link>}
      </form>
      {sp.vista && VIEWS[sp.vista] && <p className="mb-3 text-sm text-muted">Vista: {VIEWS[sp.vista]}</p>}
      <div className="panel">
        {!rows.length ? <div className="p-6"><Empty>{active ? "Ningún registro coincide con los filtros." : r.empty}</Empty></div> : (
          <Table label={r.many}>
            <thead><tr>{cols.map((f) => { const sortable = f.type !== "relation" && f.type !== "user", on = sp.orden === f.name;
              return <th key={f.name} scope="col" className={`th ${["money", "number", "percent", "int"].includes(f.type) ? "text-right" : ""}`} aria-sort={on ? (sp.dir === "asc" ? "ascending" : "descending") : undefined}>
                {sortable ? <Link className="hover:text-ink" href={url({ orden: f.name, dir: on && sp.dir !== "asc" ? "asc" : "desc", pagina: undefined })}>{f.label}{on ? (sp.dir === "asc" ? " ↑" : " ↓") : ""}</Link> : f.label}</th>; })}</tr></thead>
            <tbody>{rows.map((row) => <tr key={row.id} className="hover:bg-canvas">{cols.map((f) => (
              <td key={f.name} className={`td ${["money", "number", "percent", "int"].includes(f.type) ? "num" : f.name === "code" ? "whitespace-nowrap" : f === linkCol ? "min-w-44" : ""}`}>
                {f === linkCol ? <Link className="link font-medium" href={`/${r.slug}/${row.id}`}>{row[f.name] ? <Value f={f} row={row} members={names} plain /> : "Ver"}</Link> : f.type === "textarea" ? <span className="line-clamp-2 max-w-md">{row[f.name]}</span> : <Value f={f} row={row} members={names} />}</td>))}</tr>)}</tbody>
          </Table>
        )}
      </div>
      <div className="mt-3 flex flex-wrap items-center justify-between gap-2 text-sm text-muted">
        <span>{total.toLocaleString("es-ES")} {total === 1 ? "registro" : "registros"}</span>
        {pages > 1 && <nav aria-label="Paginación" className="flex items-center gap-2">{page > 1 && <Link className="btn btn-sm" href={url({ pagina: String(page - 1) })}>Anterior</Link>}<span>Página {page} de {pages}</span>{page < pages && <Link className="btn btn-sm" href={url({ pagina: String(page + 1) })}>Siguiente</Link>}</nav>}
      </div>
    </>
  );
}
