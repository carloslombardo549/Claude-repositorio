import Link from "next/link";
import { ActionButton } from "@/components/client";
import { UploadForm } from "@/components/UploadForm";
import { Badge, Empty, Notice, Section, Table } from "@/components/ui";
import { extractFields } from "@/lib/actions/documents";
import { datetime, number } from "@/lib/format";
import type { DetailProps } from ".";

const EX: Record<string, string> = { pendiente: "Extracción pendiente", completada: "Texto extraído", sin_texto: "Sin texto: puede ser un escaneo", fallida: "No se pudo leer" };
export async function DocumentDetail({ ctx, row, members, sp }: DetailProps) {
  const { data: versions } = await ctx.db.from("document_versions").select("*").eq("document_id", row.id).order("version", { ascending: false });
  const cur = versions?.[0], { data: chunks } = cur ? await ctx.db.from("document_chunks").select("id,page,content,position").eq("version_id", cur.id).order("position").limit(60) : { data: [] };
  const ai = !!process.env.ANTHROPIC_API_KEY && ctx.can("assistant:use") && ctx.can("documents:write");
  return (<>
    <Section title="Archivo" action={cur && <Badge tone={cur.extraction_status === "completada" ? "ok" : "neutral"}>{EX[cur.extraction_status]}</Badge>}>{!cur ? <Empty>Sin archivo.</Empty> : <Table label="Versiones"><tbody>{versions!.map((v) => <tr key={v.id}><td className="td">v{v.version}</td><td className="td break-all">{v.filename}</td><td className="td num">{number((v.size_bytes / 1024).toFixed(0))} KB</td><td className="td text-muted">{datetime(v.created_at)} · {members.get(v.created_by) ?? "Usuario"}</td><td className="td text-right"><a className="btn btn-sm" href={`/api/documentos/${v.id}`} target="_blank">Abrir</a></td></tr>)}</tbody></Table>}
      {ctx.can("documents:write") && <details className="mt-4"><summary className="text-sm font-medium">Subir otra versión</summary><div className="mt-3"><UploadForm documentId={row.id} /></div></details>}</Section>
    <Section title="Campos detectados" action={ai && cur && <ActionButton className="btn btn-sm" action={extractFields.bind(null, cur.id)} title="¿Extraer con IA?" confirm="El contenido del documento se enviará a la API de Anthropic. Compruébalo antes si contiene datos sensibles.">Extraer con IA</ActionButton>}>
      {!ai && <p className="mb-2 text-sm text-muted">La extracción de campos y el OCR necesitan la API de IA configurada y permiso para usar el asistente.</p>}
      {cur?.extracted_fields ? <><Notice tone="warn">Sugerencia automática sin verificar: compruébala con el original antes de usarla.</Notice><dl className="mt-3 grid gap-2 sm:grid-cols-2">{Object.entries(cur.extracted_fields as Record<string, any>).filter(([, v]) => v !== null).map(([k, v]) => <div key={k}><dt className="text-[13px] text-muted">{k.replaceAll("_", " ")}</dt><dd>{String(v)}</dd></div>)}</dl></> : <Empty>Sin campos extraídos.</Empty>}</Section>
    <Section title="Texto indexado">{!chunks?.length ? <Empty>Sin texto indexado.</Empty> : <ol className="grid max-h-96 gap-3 overflow-y-auto text-sm" tabIndex={0}>{chunks.map((c) => <li key={c.id} id={`f-${c.id}`} className={sp.fragmento === c.id ? "bg-warn-bg p-2" : ""}><span className="text-[13px] text-muted">{c.page ? `Página ${c.page}` : `Fragmento ${c.position + 1}`}</span><p>{c.content}</p></li>)}</ol>}</Section>
    <p className="text-sm"><Link className="link" href="/buscar-documentos">Buscar dentro de los documentos</Link></p>
  </>);
}
