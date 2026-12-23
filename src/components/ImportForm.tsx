"use client";
import { useActionState } from "react";
import { importCsv, type ImportState } from "@/lib/actions/domain";
import { SubmitButton } from "./client";
import { Notice, Table } from "./ui";
const Errors = ({ list }: { list: { row: number; message: string }[] }) => list.length ? <Notice tone="warn"><p className="font-medium">Filas con errores (no se importan)</p><ul className="mt-1 grid gap-0.5">{list.map((e, i) => <li key={i}>Fila {e.row}: {e.message}</li>)}</ul></Notice> : null;
export function ImportForm({ slug }: { slug: string }) {
  const [s, act] = useActionState<ImportState, FormData>(importCsv.bind(null, slug), null), p = s?.preview;
  if (s?.done) return <div className="grid gap-4"><Notice tone="ok" role="status">Registros creados: {s.done.created}. Duplicados omitidos: {s.done.duplicates}.</Notice><Errors list={s.done.errors} /><a className="link" href={`/${slug}`}>Ver los registros</a></div>;
  return (<div className="grid gap-5">
    <form action={act} className="flex flex-wrap items-end gap-3"><label className="text-sm font-medium">Archivo CSV<input type="file" name="file" accept=".csv,text/csv" required className="input mt-1 font-normal" /></label><SubmitButton pending="Revisando…" className="btn">Revisar</SubmitButton></form>
    {s?.error && <Notice tone="bad" role="alert">{s.error}</Notice>}
    {p && <><p role="status">{p.valid} de {p.total} filas son válidas. Aún no se ha guardado nada.</p><Errors list={p.errors} />
      <Table label="Primeras filas"><thead><tr>{Object.keys(p.sample[0]).map((h) => <th key={h} className="th">{h}</th>)}</tr></thead><tbody>{p.sample.map((r, i) => <tr key={i}>{Object.values(r).map((v, k) => <td key={k} className="td">{v}</td>)}</tr>)}</tbody></Table>
      {p.valid > 0 && <form action={act}><input type="hidden" name="confirm" value="1" /><textarea name="csv" value={p.csv} readOnly hidden /><SubmitButton pending="Importando…">{`Importar ${p.valid} filas`}</SubmitButton></form>}</>}</div>);
}
