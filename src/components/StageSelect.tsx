"use client";
import { useRouter } from "next/navigation";
import { useRef, useState, useTransition } from "react";
import { moveLead } from "@/lib/actions/domain";

export function StageSelect({ lead, stage, stages, compact }: { lead: string; stage: string; stages: { id: string; name: string; kind: string }[]; compact?: boolean }) {
  const [pending, start] = useTransition(), [error, setError] = useState(""), [target, setTarget] = useState(""), [reason, setReason] = useState("");
  const dialog = useRef<HTMLDialogElement>(null), router = useRouter();
  const move = (to: string, why?: string) => start(async () => { const r = await moveLead(lead, to, why); setError(r?.error ?? ""); if (!r?.error) { dialog.current?.close(); router.refresh(); } });
  return (<div>
    <label className={compact ? "sr-only" : "mr-2 text-sm font-medium"} htmlFor={`s-${lead}`}>Fase</label>
    <select id={`s-${lead}`} className={`input inline-block w-auto ${compact ? "min-h-8 py-1 text-sm" : ""}`} value={stage} disabled={pending} onChange={(e) => { const s = stages.find((x) => x.id === e.target.value)!; if (s.kind === "perdida") { setTarget(s.id); setError(""); dialog.current?.showModal(); } else move(s.id); }}>{stages.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}</select>
    {error && !target && <p role="alert" className="text-sm text-bad">{error}</p>}
    <dialog ref={dialog} aria-label="Motivo de pérdida" className="m-auto w-[min(28rem,calc(100vw-2rem))] rounded-lg border border-line bg-surface p-5 text-ink backdrop:bg-black/45">
      <label className="block font-medium">¿Por qué se ha perdido?<textarea className="input mt-2 font-normal" rows={3} value={reason} onChange={(e) => setReason(e.target.value)} /></label>
      {error && <p role="alert" className="mt-2 text-sm text-bad">{error}</p>}
      <div className="mt-4 flex justify-end gap-2"><button type="button" className="btn" onClick={() => { setTarget(""); dialog.current?.close(); }}>Cancelar</button><button type="button" className="btn btn-primary" disabled={!reason.trim() || pending} onClick={() => move(target, reason)}>Marcar como perdido</button></div>
    </dialog></div>);
}
