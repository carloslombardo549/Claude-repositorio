import Link from "next/link";
import { notFound } from "next/navigation";
import { StageSelect } from "@/components/StageSelect";
import { Badge, Empty, PageHeader, toneOf } from "@/components/ui";
import { loadMembers, requireContext } from "@/lib/auth";
import { datetime, eur } from "@/lib/format";
import { LABEL } from "@/lib/resources/registry";
export const metadata = { title: "Embudo" };
const MAX = 40;
export default async function Page({ searchParams }: { searchParams: Promise<{ responsable?: string }> }) {
  const ctx = await requireContext(), { responsable } = await searchParams; if (!ctx.can("crm:read")) notFound();
  const [{ data: stages }, members] = await Promise.all([ctx.db.from("pipeline_stages").select("id,name,kind").eq("organization_id", ctx.org.id).order("position"), loadMembers()]);
  const cols = await Promise.all((stages ?? []).map(async (s) => { let q = ctx.db.from("leads").select("id,code,name,city,budget,next_action,next_action_at,score_label,score_override,owner_id", { count: "exact" }).eq("organization_id", ctx.org.id).eq("stage_id", s.id); if (responsable) q = q.eq("owner_id", responsable); const r = await q.order(s.kind === "abierta" ? "next_action_at" : "closed_at", { ascending: s.kind === "abierta", nullsFirst: false }).limit(MAX); return { ...s, leads: r.data ?? [], n: r.count ?? 0 }; }));
  const names = new Map(members.map((m) => [m.id, m.name]));
  return (<><PageHeader title="Embudo">{ctx.can("settings:write") && <Link className="btn" href="/fases">Editar fases</Link>}{ctx.can("crm:write") && <Link className="btn btn-primary" href="/leads/nuevo">Nuevo lead</Link>}</PageHeader>
    <form className="mb-4 flex items-end gap-3"><label className="text-sm font-medium">Responsable<select name="responsable" defaultValue={responsable ?? ""} className="input mt-1 w-52 font-normal"><option value="">Todos</option>{members.map((m) => <option key={m.id} value={m.id}>{m.name}</option>)}</select></label><button className="btn">Filtrar</button></form>
    <div className="relative flex snap-x gap-3 overflow-x-auto pb-4" role="region" aria-label="Fases del embudo" tabIndex={0}>{cols.map((s) => <section key={s.id} aria-label={s.name} className="w-72 shrink-0 snap-start rounded-lg bg-[#e6ebea] p-2"><h2 className="flex justify-between px-2 py-1.5 font-semibold">{s.name}<span className="font-normal text-muted tabular-nums">{s.n}</span></h2>
      <ul className="grid gap-2">{s.leads.map((l) => { const lab = (l.score_override ?? l.score_label) as keyof typeof LABEL | null; return <li key={l.id} className="panel p-3"><Link className="link font-medium" href={`/leads/${l.id}`}>{l.name}</Link><p className="text-sm text-muted">{[l.code, l.city, l.budget && eur(l.budget)].filter(Boolean).join(" · ")}</p>
        <p className="mt-1 text-sm">{l.next_action ?? <span className="text-muted">Sin próxima acción</span>}{l.next_action_at && <span className={s.kind === "abierta" && new Date(l.next_action_at) < new Date() ? " text-bad" : " text-muted"}> {datetime(l.next_action_at)}</span>}</p>
        <div className="mt-2 flex flex-wrap items-center justify-between gap-2">{ctx.can("crm:write") ? <StageSelect lead={l.id} stage={s.id} stages={stages!} compact /> : <span />}{lab && <Badge tone={toneOf(lab)}>{LABEL[lab]}</Badge>}</div>{l.owner_id && <p className="mt-1.5 text-[13px] text-muted">{names.get(l.owner_id)}</p>}</li>; })}</ul>
      {!s.leads.length && <div className="p-2"><Empty>Sin leads.</Empty></div>}{s.n > MAX && <Link className="link mt-2 block px-2 text-sm" href={`/leads?stage_id=${s.id}`}>Ver los {s.n}</Link>}</section>)}</div></>);
}
