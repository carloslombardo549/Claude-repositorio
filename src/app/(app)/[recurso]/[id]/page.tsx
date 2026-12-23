import Link from "next/link";
import { notFound } from "next/navigation";
import { ActionButton } from "@/components/client";
import { DETAIL } from "@/components/detail";
import { PageHeader } from "@/components/ui";
import { Value } from "@/components/values";
import { deleteRecord } from "@/lib/actions/records";
import { loadMembers, requireContext } from "@/lib/auth";
import { selectFor } from "@/lib/resources/query";
import { RESOURCES, rowTitle } from "@/lib/resources/registry";

type P = { params: Promise<{ recurso: string; id: string }>; searchParams: Promise<Record<string, string | undefined>> };
export default async function Detail({ params, searchParams }: P) {
  const { recurso, id } = await params, sp = await searchParams, ctx = await requireContext();
  const r = Object.hasOwn(RESOURCES, recurso) ? RESOURCES[recurso] : undefined;
  if (!r || !r.read.some(ctx.can) || !/^[0-9a-f-]{36}$/.test(id)) notFound();
  const [{ data: row, error }, members] = await Promise.all([ctx.db.from(r.table).select(selectFor(r, r.fields)).eq("id", id).eq("organization_id", ctx.org.id).maybeSingle() as any, loadMembers()]);
  if (error) throw new Error(`Ficha ${r.slug}: ${error.code}`);
  if (!row) notFound();
  const names = new Map(members.map((m) => [m.id, m.name]));
  const Extra = Object.hasOwn(DETAIL, r.slug) ? DETAIL[r.slug] : null, sections = [...new Set(r.fields.map((f) => f.section ?? ""))];
  return (
    <>
      <PageHeader title={rowTitle(r, row)} back={{ href: `/${r.slug}`, label: r.many }}>
        {!r.noEdit && ctx.can(r.write) && <Link className="btn" href={`/${r.slug}/${id}/editar`}>Editar</Link>}
        {r.delete && ctx.can(r.delete) && <ActionButton action={deleteRecord.bind(null, r.slug, id)} className="btn btn-danger" danger title={`¿Eliminar ${r.fem ? "esta" : "este"} ${r.one}?`} confirm="Se eliminará junto con los elementos que dependen de él. No se puede deshacer.">Eliminar</ActionButton>}
      </PageHeader>
      <div className="grid gap-5 xl:grid-cols-[minmax(0,1fr)_21rem]">
        <div className="grid min-w-0 content-start gap-5">{Extra && <Extra ctx={ctx} row={row} members={names} sp={sp} />}</div>
        <aside className={`panel h-fit p-4 ${Extra ? "" : "xl:order-first xl:col-span-2 xl:max-w-4xl"}`} aria-label="Datos">
          {sections.map((s) => { const fs = r.fields.filter((f) => (f.section ?? "") === s && f.name !== r.title); if (!fs.length) return null;
            return <div key={s} className="mb-4 last:mb-0">{s && <h2 className="mb-2 border-t border-line pt-3 font-semibold">{s}</h2>}
              <dl className={Extra ? "grid gap-2.5" : "grid gap-3 sm:grid-cols-2"}>{fs.map((f) => <div key={f.name} className={f.type === "textarea" ? "sm:col-span-full" : ""}><dt className="text-[13px] text-muted">{f.label}</dt><dd className="break-words"><Value f={f} row={row} members={names} /></dd></div>)}</dl></div>; })}
        </aside>
      </div>
    </>
  );
}
