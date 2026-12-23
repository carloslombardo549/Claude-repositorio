import Link from "next/link";
import { ActionButton, ActionForm } from "@/components/client";
import { StageSelect } from "@/components/StageSelect";
import { Badge, Empty, Section, toneOf } from "@/components/ui";
import { addActivity, anonymizeLead, leadToCustomer } from "@/lib/actions/domain";
import { datetime, eur } from "@/lib/format";
import { COMM_STATUS, LABEL, QUOTE_STATUS, TASK_STATUS } from "@/lib/resources/registry";
import type { DetailProps } from ".";

const KIND: Record<string, string> = { nota: "Nota", llamada: "Llamada", email: "Email", whatsapp: "WhatsApp", visita: "Visita", cambio_estado: "Cambio de fase", sistema: "Sistema" };
export async function LeadDetail({ ctx, row, members }: DetailProps) {
  const [acts, stages, comms, quotes, tasks, appts] = await Promise.all([
    ctx.db.from("lead_activities").select("*").eq("lead_id", row.id).order("occurred_at", { ascending: false }).limit(100),
    ctx.db.from("pipeline_stages").select("id,name,kind").eq("organization_id", ctx.org.id).order("position"),
    ctx.db.from("communications").select("id,channel,subject,status,created_at").eq("lead_id", row.id).order("created_at", { ascending: false }).limit(20),
    ctx.db.from("quotes").select("id,code,title,status").eq("lead_id", row.id).order("created_at", { ascending: false }),
    ctx.db.from("tasks").select("id,title,status,due_date").eq("lead_id", row.id).order("due_date"),
    ctx.db.from("appointments").select("id,title,starts_at,status").eq("lead_id", row.id).order("starts_at", { ascending: false }),
  ]);
  const write = ctx.can("crm:write"), here = encodeURIComponent(`/leads/${row.id}`), effective = row.score_override ?? row.score_label;
  return (<>
    <Section title="Seguimiento">
      <div className="flex flex-wrap items-center gap-3">
        {write ? <StageSelect lead={row.id} stage={row.stage_id} stages={stages.data ?? []} /> : <Badge>{row.stage_id__r?.name}</Badge>}
        {ctx.can("tasks:write") && <><Link className="btn" href={`/agenda/nuevo?lead_id=${row.id}&title=${encodeURIComponent(`Visita a ${row.name}`)}&volver=${here}`}>Programar visita</Link><Link className="btn" href={`/tareas/nuevo?lead_id=${row.id}&volver=${here}`}>Crear tarea</Link></>}
        {write && <Link className="btn" href={`/comunicaciones/nuevo?lead_id=${row.id}&channel=${row.email ? "email" : "whatsapp"}&address=${encodeURIComponent(row.email ?? row.phone ?? "")}`}>Preparar mensaje</Link>}
        {ctx.can("quotes:write") && <Link className="btn" href={`/presupuestos/nuevo?lead_id=${row.id}${row.customer_id ? `&customer_id=${row.customer_id}` : ""}&title=${encodeURIComponent(`Reforma ${row.name}`)}`}>Crear presupuesto</Link>}
        {write && !row.customer_id && <ActionButton action={leadToCustomer.bind(null, row.id)}>Convertir en cliente</ActionButton>}
        {ctx.can("crm:delete") && !row.anonymized_at && <ActionButton action={anonymizeLead.bind(null, row.id)} className="btn btn-danger" danger title="¿Eliminar los datos personales?" confirm="Se borran nombre, contacto, descripción, notas y mensajes. Se conservan la fase, el importe y las fechas para las métricas. No se puede deshacer.">Anonimizar</ActionButton>}
      </div>
    </Section>
    <Section title="Clasificación" action={effective && <Badge tone={toneOf(effective)}>{LABEL[effective as keyof typeof LABEL]}</Badge>}>
      {row.score_override && <p className="mb-3">Corregida manualmente: {row.score_override_reason}. La sugerida era «{LABEL[row.score_label as keyof typeof LABEL] ?? "sin calcular"}».</p>}
      {!row.score_explanation?.length ? <Empty>Sin clasificar todavía. Se calcula al guardar el lead con las reglas activas.</Empty> : <>
        <p className="mb-2 text-muted">Sugerencia por reglas: {row.score} puntos. No valora a la persona, solo ordena el trabajo.</p>
        <ul className="grid gap-1 text-sm">{row.score_explanation.map((e: any, i: number) => <li key={i} className="grid grid-cols-[3rem_1fr] gap-2"><span className="num">{e.cumple ? (e.puntos > 0 ? `+${e.puntos}` : e.puntos) : "0"}</span><span>{e.regla}<span className="text-muted"> · {e.detalle}</span></span></li>)}</ul></>}
    </Section>
    <Section title="Historial">
      {write && <ActionForm action={addActivity.bind(null, row.id)} submit="Registrar" reset className="mb-5 grid gap-3 sm:grid-cols-[10rem_1fr]">
        <label className="text-sm font-medium">Actividad<select name="kind" className="input mt-1 font-normal">{["llamada", "nota", "visita", "email", "whatsapp"].map((k) => <option key={k} value={k}>{KIND[k]}</option>)}</select></label>
        <label className="text-sm font-medium">Resumen<input name="summary" required maxLength={500} className="input mt-1 font-normal" /></label>
        <label className="text-sm font-medium sm:col-span-2">Resultado (opcional)<textarea name="outcome" rows={2} className="input mt-1 font-normal" /></label></ActionForm>}
      <ol className="grid gap-3">{acts.data?.map((a) => <li key={a.id} className="border-l-2 border-line pl-3"><p>{a.summary}</p>{a.outcome && <p className="text-sm whitespace-pre-wrap text-muted">{a.outcome}</p>}<p className="text-[13px] text-muted">{KIND[a.kind]} · {datetime(a.occurred_at)}{a.created_by ? ` · ${members.get(a.created_by) ?? "Usuario"}` : ""}</p></li>)}</ol>
    </Section>
    <Related title="Comunicaciones" empty="Sin comunicaciones." items={(comms.data ?? []).map((c) => ({ href: `/comunicaciones/${c.id}`, label: c.subject || c.channel, status: c.status, map: COMM_STATUS, extra: datetime(c.created_at) }))} />
    {ctx.can("quotes:read") && <Related title="Presupuestos" empty="Sin presupuestos." items={(quotes.data ?? []).map((q) => ({ href: `/presupuestos/${q.id}`, label: `${q.code} · ${q.title}`, status: q.status, map: QUOTE_STATUS }))} />}
    <Related title="Citas y tareas" empty="Sin citas ni tareas." items={[...(appts.data ?? []).map((a) => ({ href: `/agenda/${a.id}`, label: a.title, status: a.status, map: { programada: "Programada", realizada: "Realizada", cancelada: "Cancelada", no_presentado: "No presentado" }, extra: datetime(a.starts_at) })), ...(tasks.data ?? []).map((t) => ({ href: `/tareas/${t.id}`, label: t.title, status: t.status, map: TASK_STATUS }))]} />
  </>);
}
export function Related({ title, items, empty, action }: { title: string; empty: string; action?: React.ReactNode; items: { href: string; label: string; status?: string; map?: Record<string, string>; extra?: string }[] }) {
  return <Section title={title} action={action}>{!items.length ? <Empty>{empty}</Empty> : <ul className="grid gap-2">{items.map((i) => <li key={i.href} className="flex flex-wrap items-center gap-x-3 gap-y-1"><Link className="link" href={i.href}>{i.label}</Link>{i.status && <Badge tone={toneOf(i.status)}>{i.map?.[i.status] ?? i.status}</Badge>}{i.extra && <span className="text-sm text-muted">{i.extra}</span>}</li>)}</ul>}</Section>;
}
export async function CustomerDetail({ ctx, row }: DetailProps) {
  const f = (t: string, c: string) => ctx.db.from(t).select(c).eq("customer_id", row.id).order("created_at", { ascending: false }).limit(50) as any;
  const [leads, quotes, works, invoices, docs] = await Promise.all([f("leads", "id,code,name"), f("quotes", "id,code,title,status"), f("works", "id,code,name,status"), f("invoices_metadata", "id,number,total_amount,paid_amount"), f("documents", "id,title,kind")]);
  return (<>
    {ctx.can("quotes:read") && <Related title="Presupuestos" empty="Sin presupuestos." action={ctx.can("quotes:write") && <Link className="btn btn-sm" href={`/presupuestos/nuevo?customer_id=${row.id}`}>Nuevo presupuesto</Link>} items={(quotes.data ?? []).map((q: any) => ({ href: `/presupuestos/${q.id}`, label: `${q.code} · ${q.title}`, status: q.status, map: QUOTE_STATUS }))} />}
    {ctx.can("works:read") && <Related title="Obras" empty="Sin obras." items={(works.data ?? []).map((w: any) => ({ href: `/obras/${w.id}`, label: `${w.code} · ${w.name}`, status: w.status }))} />}
    {ctx.can("crm:read") && <Related title="Leads" empty="Sin leads vinculados." items={(leads.data ?? []).map((l: any) => ({ href: `/leads/${l.id}`, label: `${l.code} · ${l.name}` }))} />}
    {ctx.can("admin:read") && <Related title="Facturas registradas" empty="Sin facturas." items={(invoices.data ?? []).map((i: any) => ({ href: `/facturas/${i.id}`, label: i.number, extra: `${eur(i.total_amount)}, cobrado ${eur(i.paid_amount)}` }))} />}
    {ctx.can("documents:read") && <Related title="Documentos" empty="Sin documentos." action={ctx.can("documents:write") && <Link className="btn btn-sm" href={`/subir?customer_id=${row.id}`}>Subir</Link>} items={(docs.data ?? []).map((d: any) => ({ href: `/documentos/${d.id}`, label: d.title }))} />}
  </>);
}
