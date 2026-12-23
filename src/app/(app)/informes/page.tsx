import { notFound } from "next/navigation";
import { Empty, Notice, PageHeader, Section, Table } from "@/components/ui";
import { loadMembers, requireContext } from "@/lib/auth";
import { REPORTS, buildReport, range, type ReportParams } from "@/lib/reports";
import { loadOptions } from "@/lib/resources/query";
export const metadata = { title: "Informes" };
export default async function Page({ searchParams }: { searchParams: Promise<ReportParams> }) {
  const sp = await searchParams, ctx = await requireContext(); if (!ctx.can("reports:read")) notFound();
  const tipo = sp.tipo && REPORTS[sp.tipo] ? sp.tipo : ctx.can("crm:read") ? "comercial" : "operaciones", { desde, hasta } = range(sp), p = { ...sp, tipo, desde, hasta };
  const [r, members, works] = await Promise.all([buildReport(ctx, p), loadMembers(), loadOptions(ctx, "obras", "", sp.obra)]);
  const u = new URLSearchParams(Object.entries(p).filter(([, v]) => v) as [string, string][]), i = "input mt-1 font-normal";
  return (<><PageHeader title={"error" in r ? "Informes" : r.title} intro={"error" in r ? undefined : r.subtitle}>{ctx.can("reports:export") && !("error" in r) && <><a className="btn" href={`/api/informes?${u}&formato=csv`}>CSV</a><a className="btn btn-primary" target="_blank" href={`/api/informes?${u}&formato=pdf`}>PDF</a></>}</PageHeader>
    <form className="mb-5 flex flex-wrap items-end gap-3"><label className="text-sm font-medium">Informe<select name="tipo" defaultValue={tipo} className={`${i} w-56`}>{Object.entries(REPORTS).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select></label>
      <label className="text-sm font-medium">Desde<input type="date" name="desde" defaultValue={desde} className={i} /></label><label className="text-sm font-medium">Hasta<input type="date" name="hasta" defaultValue={hasta} className={i} /></label>
      <label className="text-sm font-medium">Obra<select name="obra" defaultValue={sp.obra ?? ""} className={`${i} w-52`}><option value="">Todas</option>{works.options.map((o) => <option key={o.id} value={o.id}>{o.label}</option>)}</select></label>
      <label className="text-sm font-medium">Responsable<select name="responsable" defaultValue={sp.responsable ?? ""} className={`${i} w-44`}><option value="">Todos</option>{members.map((m) => <option key={m.id} value={m.id}>{m.name}</option>)}</select></label><label className="text-sm font-medium">Provincia<input name="provincia" defaultValue={sp.provincia} className={`${i} w-36`} /></label><button className="btn">Ver informe</button></form>
    {"error" in r ? <Notice tone="warn">{r.error}</Notice> : <div className="grid gap-5">{r.blocks.map((b) => <Section key={b.title} title={b.title}>{b.text && <p className="mb-3 max-w-[75ch] text-sm text-muted">{b.text}</p>}{!b.rows?.length ? <Empty>Sin registros.</Empty> : <Table label={b.title}><thead><tr>{b.columns!.map((c, n) => <th key={c} scope="col" className={`th ${n ? "text-right" : ""}`}>{c}</th>)}</tr></thead><tbody>{b.rows.map((row, n) => <tr key={n}>{row.map((c, k) => <td key={k} className={`td ${k ? "num" : ""}`}>{c}</td>)}</tr>)}</tbody></Table>}</Section>)}</div>}</>);
}
