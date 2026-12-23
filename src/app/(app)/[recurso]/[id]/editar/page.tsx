import { notFound } from "next/navigation";
import { RecordForm } from "@/components/RecordForm";
import { PageHeader } from "@/components/ui";
import { saveRecord } from "@/lib/actions/records";
import { requireContext } from "@/lib/auth";
import { formData, toInput } from "@/lib/resources/form";
import { RESOURCES, rowTitle } from "@/lib/resources/registry";

export default async function Edit({ params }: { params: Promise<{ recurso: string; id: string }> }) {
  const { recurso, id } = await params, ctx = await requireContext();
  const r = Object.hasOwn(RESOURCES, recurso) ? RESOURCES[recurso] : undefined;
  if (!r || r.noEdit || !ctx.can(r.write) || !/^[0-9a-f-]{36}$/.test(id)) notFound();
  const { data: row } = await ctx.db.from(r.table).select("*").eq("id", id).eq("organization_id", ctx.org.id).maybeSingle();
  if (!row) notFound();
  const initial = Object.fromEntries(r.fields.map((f) => [f.name, toInput(f, row[f.name])]));
  const { fields, options } = await formData(ctx, r, "update", initial);
  return (<><PageHeader title={`Editar ${r.one}`} back={{ href: `/${r.slug}/${id}`, label: rowTitle(r, row) }} intro={r.intro} />
    <RecordForm fields={fields} options={options} initial={initial} version={row.updated_at} action={saveRecord.bind(null, r.slug, id)} cancel={`/${r.slug}/${id}`} /></>);
}
