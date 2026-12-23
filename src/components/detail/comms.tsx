import Link from "next/link";
import { ActionButton, CopyField } from "@/components/client";
import { Badge, Empty, Notice, Section, Table, toneOf } from "@/components/ui";
import { addOptOut, approveCampaign, launchCampaign, retryJob, runRule, sendCommunication, setRule } from "@/lib/actions/domain";
import { formWebhookSecret } from "@/lib/crypto";
import { env } from "@/lib/env";
import { datetime } from "@/lib/format";
import { providerReady } from "@/lib/integrations/status";
import type { DetailProps } from ".";

async function ready(ctx: DetailProps["ctx"], channel: string) {
  if (!providerReady(ctx.org.id, channel)) return false;
  const { data } = await ctx.db.from("integration_connections").select("enabled").eq("organization_id", ctx.org.id).eq("provider", channel).maybeSingle();
  return !!data?.enabled;
}
const Off = () => <Notice tone="warn">Canal no conectado. Puedes preparar y guardar mensajes, pero no se enviará nada.</Notice>;
export async function CommunicationDetail({ ctx, row }: DetailProps) {
  const outgoing = row.direction === "saliente" && row.channel !== "telefono", ok = outgoing && await ready(ctx, row.channel), draft = ["borrador", "fallido"].includes(row.status);
  return (<Section title="Mensaje" action={<Badge tone={toneOf(row.status)}>{row.status === "en_cola" ? "En cola" : row.status}</Badge>}>
    {row.subject && <p className="mb-2 font-medium">{row.subject}</p>}<p className="max-w-[75ch] whitespace-pre-wrap">{row.body}</p>
    {row.quote_id && row.channel === "email" && <p className="mt-3 text-sm text-muted">Al enviarlo se adjunta el PDF de la versión aprobada del presupuesto.</p>}
    {row.error && <div className="mt-4"><Notice tone="bad">{row.error}</Notice></div>}
    {outgoing && draft && <div className="mt-5 grid gap-3">{!ok && <Off />}
      <div className="flex flex-wrap gap-2">{ctx.can("crm:send") && ok && <ActionButton action={sendCommunication.bind(null, row.id)} className="btn btn-primary" title="¿Enviar este mensaje?" confirm={<>Se enviará por {row.channel === "email" ? "email" : "WhatsApp"} a <strong>{row.address ?? "(sin destinatario)"}</strong>. Una vez enviado no se puede recuperar.</>}>Enviar</ActionButton>}
        {ctx.can("crm:write") && row.address && <ActionButton action={addOptOut.bind(null, row.channel, row.address)} title="¿Registrar la baja?" confirm="No se volverá a enviar nada por este canal a esta dirección.">Registrar baja del destinatario</ActionButton>}</div></div>}
  </Section>);
}
export async function CampaignDetail({ ctx, row }: DetailProps) {
  const [{ data: aud }, ok, { data: sent }] = await Promise.all([ctx.db.rpc("campaign_audience", { p_id: row.id }), ready(ctx, row.channel), ctx.db.from("communications").select("id,address,status,error").eq("campaign_id", row.id).limit(1000)]);
  return (<>
    <Section title="Estado" action={<Badge tone={toneOf(row.status)}>{row.status}</Badge>}>{!ok && <Off />}
      <div className="mt-3 flex flex-wrap gap-2">
        {row.status === "borrador" && ctx.can("crm:approve_campaign") && <ActionButton action={approveCampaign.bind(null, row.id)} className="btn btn-primary" title="¿Aprobar la campaña?" confirm="Aprobar no envía nada. Si se edita después, habrá que aprobarla otra vez.">Aprobar</ActionButton>}
        {row.status === "borrador" && !ctx.can("crm:approve_campaign") && <p className="text-muted">Pendiente de que la apruebe alguien autorizado.</p>}
        {row.status === "aprobada" && ok && ctx.can("crm:send") && <ActionButton action={launchCampaign.bind(null, row.id)} className="btn btn-primary" title="¿Lanzar la campaña?" confirm={<>Se enviará a <strong>{aud?.length ?? 0} personas</strong> por {row.channel}. No se puede detener una vez en cola.</>}>Lanzar</ActionButton>}</div></Section>
    <Section title={row.status === "lanzada" ? "Envíos" : `Destinatarios actuales: ${aud?.length ?? 0}`}>
      {row.status === "lanzada" ? <Table label="Envíos"><tbody>{sent?.map((s) => <tr key={s.id}><td className="td"><Link className="link" href={`/comunicaciones/${s.id}`}>{s.address}</Link></td><td className="td"><Badge tone={toneOf(s.status)}>{s.status}</Badge> {s.error}</td></tr>)}</tbody></Table>
        : !aud?.length ? <Empty>Nadie cumple las condiciones: lead abierto, autorización comercial, dirección para este canal y sin baja.</Empty> : <Table label="Destinatarios"><tbody>{aud.slice(0, 100).map((a: any) => <tr key={a.lead_id}><td className="td"><Link className="link" href={`/leads/${a.lead_id}`}>{a.name}</Link></td><td className="td">{a.address}</td></tr>)}</tbody></Table>}</Section></>);
}
export async function RuleDetail({ ctx, row }: DetailProps) {
  const { data: jobs } = await ctx.db.from("scheduled_jobs").select("id,status,created_at,result,last_error").eq("rule_id", row.id).order("created_at", { ascending: false }).limit(15);
  return (<>
    <Section title="Activación" action={<Badge tone={row.enabled ? "ok" : "neutral"}>{row.enabled ? "Activa" : "Desactivada"}</Badge>}><div className="flex flex-wrap gap-2">
      {!row.enabled && ctx.can("automations:approve") && <ActionButton action={setRule.bind(null, row.id, true)} className="btn btn-primary" title="¿Aprobar y activar?" confirm={row.action === "enviar_mensaje" ? `Enviará mensajes sin intervención humana, hasta ${row.daily_limit} al día, solo a quien tenga autorización comercial y no se haya dado de baja.` : `Actuará sobre un máximo de ${row.daily_limit} registros al día.`}>Aprobar y activar</ActionButton>}
      {!row.enabled && !ctx.can("automations:approve") && <p className="text-muted">Pendiente de aprobación.</p>}
      {row.enabled && ctx.can("automations:write") && <><ActionButton action={runRule.bind(null, row.id)}>Ejecutar ahora</ActionButton><ActionButton action={setRule.bind(null, row.id, false)}>Desactivar</ActionButton></>}</div></Section>
    <Section title="Últimas ejecuciones">{!jobs?.length ? <Empty>Aún no se ha ejecutado.</Empty> : <Table label="Ejecuciones"><thead><tr><th className="th">Fecha</th><th className="th">Estado</th><th className="th">Resultado</th></tr></thead><tbody>{jobs.map((j) => <tr key={j.id}><td className="td"><Link className="link" href={`/trabajos/${j.id}`}>{datetime(j.created_at)}</Link></td><td className="td"><Badge tone={toneOf(j.status)}>{j.status}</Badge></td><td className="td">{j.last_error ?? (j.result?.candidatos !== undefined ? `${j.result.aplicados} de ${j.result.candidatos}` : "—")}</td></tr>)}</tbody></Table>}</Section></>);
}
export function JobDetail({ ctx, row }: DetailProps) {
  return <Section title="Resultado">{row.last_error && <Notice tone="bad">{row.last_error}</Notice>}{row.result && <pre className="overflow-x-auto text-sm">{JSON.stringify(row.result, null, 2)}</pre>}{!row.last_error && !row.result && <Empty>Sin resultado todavía.</Empty>}
    {row.status === "fallido" && row.kind !== "enviar_comunicacion" && ctx.can("automations:write") && <div className="mt-4"><ActionButton action={retryJob.bind(null, row.id)}>Reintentar</ActionButton></div>}</Section>;
}
export function AppointmentDetail({ row }: DetailProps) {
  return <Section title="Calendario"><p className="mb-3">{datetime(row.starts_at)} – {datetime(row.ends_at)}{row.location ? ` · ${row.location}` : ""}</p><a className="btn" href={`/api/ics/${row.id}`}>Descargar .ics</a><p className="mt-3 text-sm text-muted">Sin sincronización con calendarios externos. El archivo se puede abrir en Google Calendar, Outlook o Apple.</p></Section>;
}
export async function FormDetail({ ctx, row }: DetailProps) {
  if (!ctx.can("settings:write")) return null;
  const { data } = await ctx.db.from("lead_forms").select("public_key").eq("id", row.id).single();
  const key = data!.public_key;
  return (<Section title="Publicación"><div className="grid gap-4">
    <CopyField label="Dirección pública del formulario" value={`${env.appUrl}/solicitud/${key}`} />
    <CopyField label="Webhook (POST, JSON)" value={`${env.appUrl}/api/webhooks/captacion/${key}`} />
    <CopyField label="Secreto de firma del webhook" value={formWebhookSecret(key)} />
    <p className="max-w-[70ch] text-sm text-muted">Firma cada petición con HMAC-SHA256 de «marca-de-tiempo.cuerpo» y envía las cabeceras X-Timestamp (segundos), X-Signature (hexadecimal) y X-Idempotency-Key. Guarda el secreto como credencial en n8n; no lo pongas en una página web.</p></div></Section>);
}
