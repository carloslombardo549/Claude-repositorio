import { notFound, redirect } from "next/navigation";
import { RecordForm } from "@/components/RecordForm";
import { PageHeader } from "@/components/ui";
import { saveRecord } from "@/lib/actions/records";
import { requireContext } from "@/lib/auth";
import { today, toLocalInput } from "@/lib/format";
import { formData } from "@/lib/resources/form";
import { RESOURCES } from "@/lib/resources/registry";

export default async function New({ params, searchParams }: { params: Promise<{ recurso: string }>; searchParams: Promise<Record<string, string | undefined>> }) {
  const { recurso } = await params, sp = await searchParams, ctx = await requireContext();
  const r = Object.hasOwn(RESOURCES, recurso) ? RESOURCES[recurso] : undefined;
  if (!r || r.noCreate || !ctx.can(r.write)) notFound();
  if (r.slug === "documentos") redirect(`/subir?${new URLSearchParams(Object.entries(sp).filter(([, v]) => v) as [string, string][])}`);
  const initial: Record<string, string> = {};
  for (const f of r.fields) { const v = sp[f.name] ?? f.default; if (v) initial[f.name] = v; }
  if (r.slug === "agenda" && !initial.starts_at) { const h = Math.ceil(new Date().getTime() / 36e5) * 36e5; initial.starts_at = toLocalInput(new Date(h).toISOString()); initial.ends_at = toLocalInput(new Date(h + 36e5).toISOString()); }
  if (r.slug === "costes") initial.cost_date ??= today();
  if (["leads", "presupuestos"].includes(r.slug)) initial.owner_id ??= ctx.userId;
  const { fields, options } = await formData(ctx, r, "create", initial);
  const back = sp.volver && /^\/[a-z]/.test(sp.volver) ? sp.volver : undefined;
  return (<><PageHeader title={`${r.fem ? "Nueva" : "Nuevo"} ${r.one}`} back={{ href: back ?? `/${r.slug}`, label: back ? "Volver" : r.many }} intro={r.intro} />
    <RecordForm fields={fields} options={options} initial={initial} action={saveRecord.bind(null, r.slug, null)} cancel={back ?? `/${r.slug}`} back={back} /></>);
}
