"use client";
import Link from "next/link";
import { useCallback, useEffect, useRef, useState, type ReactNode } from "react";
import { X } from "lucide-react";
import { confirmAction, rejectAction } from "@/lib/ai/actions";
import { Badge, Notice, toneOf } from "./ui";

type Msg = { id: string | number; role: "user" | "assistant"; display_text: string; refs: string[] };
type Action = { id: string; kind: string; summary: string; recipient: string | null; consequences: string; payload: any; status: string; error: string | null; result: { enlace?: string } | null; expires_at: string };
const TOOL: Record<string, string> = { search_leads: "Buscando leads", get_quote: "Consultando el presupuesto", list_pending_quotes: "Revisando presupuestos pendientes", list_works: "Consultando obras", get_work_status: "Revisando la obra", get_project_costs: "Consultando costes", list_tasks: "Consultando tareas", search_documents: "Buscando en documentos", search_price_items: "Consultando el catálogo", generate_report: "Generando el informe", draft_message: "Preparando un mensaje", draft_quote: "Preparando un presupuesto", propose_task: "Preparando una tarea", propose_automation: "Preparando una regla" };
const SUGGEST = ["¿Qué leads siguen sin respuesta?", "¿Qué presupuestos están pendientes?", "¿Qué obras van con retraso y por qué?", "Mis tareas atrasadas"];

/** Markdown mínimo sin HTML. Solo se enlazan rutas internas devueltas por las herramientas. */
function inline(s: string, refs: string[]): ReactNode[] {
  return s.split(/(\[[^\]]+\]\([^)\s]+\)|\*\*[^*]+\*\*)/).map((p, i) => {
    const l = p.match(/^\[([^\]]+)\]\(([^)\s]+)\)$/);
    if (l) return refs.includes(l[2]) ? (l[2].startsWith("/api/") ? <a key={i} className="link" href={l[2]} target="_blank">{l[1]}</a> : <Link key={i} className="link" href={l[2]}>{l[1]}</Link>) : <span key={i}>{l[1]}</span>;
    return p.startsWith("**") && p.endsWith("**") && p.length > 4 ? <strong key={i}>{p.slice(2, -2)}</strong> : p;
  });
}
function Rich({ text, refs }: { text: string; refs: string[] }) {
  return <div className="grid gap-2">{text.split(/\n{2,}/).map((b, i) => { const ls = b.split("\n"); return ls.every((l) => /^\s*([-*•]|\d+\.)\s/.test(l)) ? <ul key={i} className="grid list-disc gap-1 pl-5">{ls.map((l, j) => <li key={j}>{inline(l.replace(/^\s*([-*•]|\d+\.)\s+/, ""), refs)}</li>)}</ul> : <p key={i} className="whitespace-pre-wrap">{inline(b.replace(/^#+\s*/gm, ""), refs)}</p>; })}</div>;
}
function Proposal({ a, onDone }: { a: Action; onDone: () => void }) {
  const [busy, setBusy] = useState(false), [error, setError] = useState(a.error ?? "");
  const p = a.payload, open = a.status === "propuesta" && new Date(a.expires_at) > new Date();
  const act = async (f: () => Promise<{ error?: string }>) => { setBusy(true); const r = await f(); setBusy(false); setError(r.error ?? ""); onDone(); };
  return (<section aria-label={`Propuesta: ${a.summary}`} className="panel p-3.5 text-sm"><div className="flex items-start justify-between gap-2"><h3 className="font-semibold">{a.summary}</h3><Badge tone={toneOf(a.status)}>{open || a.status !== "propuesta" ? a.status : "caducada"}</Badge></div>
    {a.recipient && <p className="mt-2"><span className="text-muted">Destinatario:</span> {a.recipient}</p>}{p.subject && <p><span className="text-muted">Asunto:</span> {p.subject}</p>}
    {(p.body || p.description) && <p className="mt-2 max-h-52 overflow-y-auto rounded bg-canvas p-2.5 whitespace-pre-wrap" tabIndex={0}>{p.body ?? p.description}</p>}
    {p.lines && <ul className="mt-2 list-disc pl-5">{p.lines.slice(0, 12).map((l: any, i: number) => <li key={i}>{l.description}: {l.quantity ? `${l.quantity} ${l.unit}` : "falta la medición"}</li>)}{p.lines.length > 12 && <li>y {p.lines.length - 12} más</li>}</ul>}
    {p.missing?.length > 0 && <p className="mt-2 text-warn">Datos ausentes: {p.missing.join("; ")}.</p>}
    <p className="mt-2 text-muted">{a.consequences}</p>{error && <p role="alert" className="mt-2 text-bad">{error}</p>}
    {open && <div className="mt-3 flex gap-2"><button className="btn btn-sm btn-primary" disabled={busy} onClick={() => act(() => confirmAction(a.id))}>{a.kind === "enviar_mensaje" ? "Confirmar y enviar" : "Confirmar"}</button><button className="btn btn-sm" disabled={busy} onClick={() => act(() => rejectAction(a.id))}>Rechazar</button></div>}
    {a.result?.enlace && <p className="mt-2"><Link className="link" href={a.result.enlace}>Abrir el registro creado</Link></p>}</section>);
}
export function Assistant({ page, onClose }: { page: string; onClose?: () => void }) {
  const [info, setInfo] = useState<{ ready: boolean; threads: { id: string; title: string }[] } | null>(null), [thread, setThread] = useState<string | null>(null);
  const [msgs, setMsgs] = useState<Msg[]>([]), [actions, setActions] = useState<Action[]>([]), [text, setText] = useState(""), [busy, setBusy] = useState(""), [error, setError] = useState("");
  const end = useRef<HTMLDivElement>(null);
  const refresh = useCallback(() => fetch("/api/asistente").then((r) => r.json()).then(setInfo).catch(() => setError("No se pudo cargar el asistente.")), []);
  const load = useCallback(async (id: string) => { const j = await (await fetch(`/api/asistente/hilo?id=${id}`)).json(); setMsgs(j.messages); setActions(j.actions); }, []);
  useEffect(() => { void refresh(); }, [refresh]);
  useEffect(() => { end.current?.scrollIntoView({ block: "nearest" }); }, [msgs, busy, actions]);
  const send = async (t: string) => {
    if (!t.trim() || busy) return;
    setError(""); setText(""); setBusy("Pensando"); setMsgs((m) => [...m, { id: `u${m.length}`, role: "user", display_text: t, refs: [] }]);
    let id = thread;
    try {
      const r = await fetch("/api/asistente", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ text: t, thread, page }) });
      if (!r.ok || !r.body) { setError((await r.json()).error); setText(t); setMsgs((m) => m.slice(0, -1)); return; }
      const reader = r.body.pipeThrough(new TextDecoderStream()).getReader();
      for (let buf = ""; ;) {
        const { value, done } = await reader.read(); if (done) break;
        buf += value; const parts = buf.split("\n"); buf = parts.pop()!;
        for (const e of parts.filter(Boolean).map((x) => JSON.parse(x))) {
          if (e.t === "thread") { id = e.id; setThread(e.id); } else if (e.t === "tool") setBusy(TOOL[e.name] ?? "Consultando");
          else if (e.t === "text") setMsgs((m) => [...m, { id: `a${m.length}`, role: "assistant", display_text: e.text, refs: e.refs }]); else if (e.t === "error") setError(e.error);
        }
      }
      if (id) await load(id); void refresh();
    } catch { setError("Se cortó la conexión. Si la respuesta llegó a generarse, la verás al abrir la conversación."); } finally { setBusy(""); }
  };
  const reset = () => { setThread(null); setMsgs([]); setActions([]); setError(""); };
  return (<div className="flex min-h-0 flex-1 flex-col">
    <div className="flex items-center gap-2 border-b border-line p-3"><h2 className="font-semibold">Asistente</h2>
      <select aria-label="Conversación" className="input ml-auto min-h-9 max-w-52 py-1 text-sm" value={thread ?? ""} onChange={(e) => { const v = e.target.value; if (v) { setThread(v); setError(""); void load(v); } else reset(); }}><option value="">Conversación nueva</option>{info?.threads.map((t) => <option key={t.id} value={t.id}>{t.title}</option>)}</select>
      {thread && <button className="btn btn-sm" onClick={async () => { if (!confirm("¿Eliminar esta conversación?")) return; await fetch(`/api/asistente/hilo?id=${thread}`, { method: "DELETE" }); reset(); void refresh(); }}>Eliminar</button>}
      {onClose && <button className="btn btn-sm" onClick={onClose} aria-label="Cerrar asistente"><X size={16} /></button>}</div>
    <div className="flex-1 overflow-y-auto p-4" aria-live="polite"><div className="grid gap-4">
      {info && !info.ready && <Notice tone="warn">Asistente no conectado. Falta la clave de la API de Anthropic en el servidor; el resto de la aplicación funciona sin ella.</Notice>}
      {!msgs.length && info?.ready && <div><p className="text-muted">Consulta datos de la empresa o pide un borrador. Las conversaciones son privadas y nada se ejecuta sin tu confirmación.</p><div className="mt-3 grid justify-items-start gap-2">{SUGGEST.map((s) => <button key={s} className="btn text-left whitespace-normal" onClick={() => send(s)}>{s}</button>)}</div></div>}
      {msgs.map((m) => <div key={m.id} className={m.role === "user" ? "ml-8 justify-self-end rounded-lg bg-canvas px-3.5 py-2.5 whitespace-pre-wrap" : ""}><span className="sr-only">{m.role === "user" ? "Tú:" : "Asistente:"}</span>{m.role === "user" ? m.display_text : <Rich text={m.display_text} refs={m.refs} />}</div>)}
      {actions.map((a) => <Proposal key={`${a.id}${a.status}`} a={a} onDone={() => thread && load(thread)} />)}
      {busy && <p role="status" className="animate-pulse text-muted">{busy}…</p>}{error && <Notice tone="bad" role="alert">{error}</Notice>}<div ref={end} /></div></div>
    <form className="border-t border-line p-3" onSubmit={(e) => { e.preventDefault(); void send(text); }}><label className="sr-only" htmlFor="ia">Mensaje</label>
      <div className="flex items-end gap-2"><textarea id="ia" rows={2} className="input resize-none" placeholder="Pregunta o pide un borrador" value={text} disabled={!info?.ready} onChange={(e) => setText(e.target.value)} onKeyDown={(e) => { if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing) { e.preventDefault(); void send(text); } }} /><button className="btn btn-primary" disabled={!info?.ready || !!busy || !text.trim()}>Enviar</button></div><p className="mt-1.5 text-[13px] text-muted">Puede equivocarse: comprueba los registros enlazados.</p></form></div>);
}
