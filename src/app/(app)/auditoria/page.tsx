import Link from "next/link";
import { notFound } from "next/navigation";
import { Empty, PageHeader, Table } from "@/components/ui";
import { loadMembers, requireContext } from "@/lib/auth";
import { datetime, fromLocalInput } from "@/lib/format";
import { cleanSearch } from "@/lib/resources/query";
export const metadata = { title: "Auditoría" };
export default async function Page({ searchParams }: { searchParams: Promise<{ usuario?: string; accion?: string; antes?: string; hasta?: string }> }) {
  const sp = await searchParams, ctx = await requireContext(); if (!ctx.can("audit:read")) notFound();
  const members = await loadMembers(), names = new Map(members.map((m) => [m.id, m.name]));
  let q = ctx.db.from("audit_events").select("*").eq("organization_id", ctx.org.id);
  if (sp.usuario) q = q.eq("user_id", sp.usuario); if (sp.accion) q = q.ilike("action", `%${cleanSearch(sp.accion)}%`);
  if (sp.hasta && /^\d{4}-\d\d-\d\d$/.test(sp.hasta)) q = q.lte("created_at", fromLocalInput(`${sp.hasta}T23:59`)); if (sp.antes && /^\d+$/.test(sp.antes)) q = q.lt("id", sp.antes);
  const { data, error } = await q.order("id", { ascending: false }).limit(50); if (error) throw new Error(`Auditoría: ${error.code}`);
  const i = "input mt-1 font-normal";
  return (<><PageHeader title="Auditoría" intro="Registro de solo escritura: nadie puede modificarlo ni borrarlo desde la aplicación. Guarda qué campos cambian, no su contenido." />
    <form className="mb-4 flex flex-wrap items-end gap-3"><label className="text-sm font-medium">Usuario<select name="usuario" defaultValue={sp.usuario ?? ""} className={`${i} w-48`}><option value="">Todos</option>{members.map((m) => <option key={m.id} value={m.id}>{m.name}</option>)}</select></label><label className="text-sm font-medium">Acción<input name="accion" defaultValue={sp.accion} className={`${i} w-48`} /></label><label className="text-sm font-medium">Hasta<input type="date" name="hasta" defaultValue={sp.hasta} className={i} /></label><button className="btn">Filtrar</button></form>
    <div className="panel">{!data.length ? <div className="p-6"><Empty>Sin eventos.</Empty></div> : <Table label="Eventos"><thead><tr>{["Fecha", "Usuario", "Acción", "Registro", "Detalle"].map((h) => <th key={h} className="th" scope="col">{h}</th>)}</tr></thead><tbody>{data.map((e) => <tr key={e.id}><td className="td whitespace-nowrap">{datetime(e.created_at)}</td><td className="td">{e.user_id ? (names.get(e.user_id) ?? "Usuario") : "Sistema"}</td><td className="td">{e.action}</td><td className="td">{e.entity}{e.entity_id && <span className="block text-[13px] break-all text-muted">{e.entity_id}</span>}</td><td className="td max-w-md break-words text-muted">{Object.keys(e.metadata ?? {}).length ? JSON.stringify(e.metadata) : "—"}</td></tr>)}</tbody></Table>}</div>
    {data.length === 50 && <Link className="btn mt-3" href={`/auditoria?${new URLSearchParams({ ...(sp.usuario && { usuario: sp.usuario }), ...(sp.accion && { accion: sp.accion }), antes: String(data.at(-1)!.id) })}`}>Eventos anteriores</Link>}</>);
}
