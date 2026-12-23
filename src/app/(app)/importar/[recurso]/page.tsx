import { notFound } from "next/navigation";
import { ImportForm } from "@/components/ImportForm";
import { PageHeader, Section, Table } from "@/components/ui";
import { requireContext } from "@/lib/auth";
import { RESOURCES } from "@/lib/resources/registry";
export const metadata = { title: "Importar" };
export default async function Page({ params }: { params: Promise<{ recurso: string }> }) {
  const { recurso } = await params, ctx = await requireContext(), r = Object.hasOwn(RESOURCES, recurso) ? RESOURCES[recurso] : undefined;
  if (!r?.import || !ctx.can(r.write)) notFound();
  const fields = r.fields.filter((f) => !f.computed && !["relation", "user"].includes(f.type));
  return (<><PageHeader title={`Importar ${r.many.toLowerCase()}`} back={{ href: `/${r.slug}`, label: r.many }} intro="Se revisa todo el archivo antes de guardar. Separador coma o punto y coma, codificación UTF-8, hasta 2.000 filas.">{ctx.can("reports:export") && <a className="btn" href={`/api/exportar/${r.slug}?plantilla=1`}>Descargar plantilla</a>}</PageHeader>
    <div className="grid gap-5"><Section title="Archivo"><ImportForm slug={r.slug} /></Section>
      <Section title="Columnas admitidas"><Table label="Columnas"><thead><tr><th className="th">Columna</th><th className="th">Campo</th><th className="th">Valores</th></tr></thead><tbody>{fields.map((f) => <tr key={f.name}><td className="td font-medium">{f.name}{f.required && !f.default && " (obligatoria)"}</td><td className="td">{f.label}</td><td className="td text-muted">{f.options ? Object.values(f.options).join(", ") : f.type === "bool" ? "sí / no" : f.type === "date" ? "AAAA-MM-DD" : f.type === "datetime" ? "AAAA-MM-DDTHH:MM" : ["money", "number", "percent"].includes(f.type) ? "1.234,56" : ""}</td></tr>)}</tbody></Table></Section></div></>);
}
