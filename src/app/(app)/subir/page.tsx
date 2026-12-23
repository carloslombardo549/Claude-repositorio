import { notFound } from "next/navigation";
import { UploadForm } from "@/components/UploadForm";
import { PageHeader } from "@/components/ui";
import { requireContext } from "@/lib/auth";
import { loadOptions } from "@/lib/resources/query";
import { DOC_KIND } from "@/lib/resources/registry";
export const metadata = { title: "Subir documento" };
const REL = [["work_id", "Obra", "obras"], ["customer_id", "Cliente", "clientes"], ["quote_id", "Presupuesto", "presupuestos"], ["supplier_id", "Proveedor", "proveedores"], ["incident_id", "Incidencia", "incidencias"]] as const;
export default async function Page({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  const sp = await searchParams, ctx = await requireContext(); if (!ctx.can("documents:write")) notFound();
  const rel = (await Promise.all(REL.map(async ([name, label, slug]) => ({ name, label, ...(await loadOptions(ctx, slug, "", sp[name])) })))).filter((r) => r.options.length), i = "input mt-1 font-normal", l = "text-sm font-medium";
  return (<><PageHeader title="Subir documento" back={{ href: "/documentos", label: "Documentos" }} /><div className="panel max-w-3xl p-5"><UploadForm back={sp.volver && /^\/[a-z][\w\-/]*$/.test(sp.volver) ? sp.volver : undefined}>
    <label className={l}>Título<input name="title" maxLength={300} className={i} placeholder="Por defecto, el nombre del archivo" /></label><label className={l}>Tipo<select name="kind" defaultValue={sp.kind ?? "otro"} className={i}>{Object.entries(DOC_KIND).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select></label>
    {rel.map((r) => <label key={r.name} className={l}>{r.label}<select name={r.name} defaultValue={sp[r.name] ?? ""} className={i}><option value="">Ninguno</option>{r.options.map((o) => <option key={o.id} value={o.id}>{o.label}</option>)}</select></label>)}
    <label className={l}>Etiquetas<input name="tags" className={i} placeholder="Separadas por comas" /></label><label className={l}>Vencimiento<input type="date" name="expires_at" className={i} /></label>
    {ctx.can("documents:restricted") && <label className="flex items-center gap-2 text-sm sm:col-span-2"><input type="checkbox" name="restricted" className="size-4" />Restringido: solo lo verán roles autorizados</label>}</UploadForm></div></>);
}
