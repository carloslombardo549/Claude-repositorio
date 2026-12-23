"use client";
import { useActionState, useEffect, useRef, useState, useTransition, type ReactNode } from "react";
import { useFormStatus } from "react-dom";
import { useRouter } from "next/navigation";

export type ActionResult = { error?: string; ok?: string } | null;

export function SubmitButton({ children, className = "btn btn-primary", pending: text = "Guardando…", name, value }: { children: ReactNode; className?: string; pending?: string; name?: string; value?: string }) {
  const { pending } = useFormStatus();
  return <button type="submit" className={className} disabled={pending} name={name} value={value}>{pending ? text : children}</button>;
}

/** Botón que ejecuta una acción de servidor, con confirmación opcional (y motivo) en un diálogo accesible. */
export function ActionButton({ action, children, className = "btn", confirm, title, reason, danger }: {
  action: (reason?: string) => Promise<ActionResult | void>; children: ReactNode; className?: string; confirm?: ReactNode; title?: string; reason?: string; danger?: boolean;
}) {
  const [pending, start] = useTransition();
  const [msg, setMsg] = useState<ActionResult>(null);
  const [text, setText] = useState("");
  const dialog = useRef<HTMLDialogElement>(null);
  const router = useRouter();
  const run = () => start(async () => {
    const r = await action(reason ? text : undefined);
    setMsg(r ?? null);
    if (!r?.error) { dialog.current?.close(); router.refresh(); }
  });
  return (
    <span className="inline-flex flex-wrap items-center gap-2">
      <button type="button" className={className} disabled={pending} onClick={() => { setMsg(null); if (confirm || reason) dialog.current?.showModal(); else run(); }}>{pending ? "Procesando…" : children}</button>
      {msg && (msg.ok || !(confirm || reason)) && <span role="status" className={`text-sm ${msg.error ? "text-bad" : "text-ok"}`}>{msg.error ?? msg.ok}</span>}
      {(confirm || reason) && (
        <dialog ref={dialog} className="m-auto w-[min(32rem,calc(100vw-2rem))] rounded-lg border border-line bg-surface p-5 whitespace-normal text-ink backdrop:bg-black/45" aria-label={title ?? "Confirmar"}>
          <h2 className="text-lg font-semibold">{title ?? "Confirmar"}</h2>
          <div className="mt-2 text-muted">{confirm}</div>
          {reason && <label className="mt-3 block text-sm font-medium">{reason}<textarea className="input mt-1 font-normal" rows={3} value={text} onChange={(e) => setText(e.target.value)} /></label>}
          {msg?.error && <p role="alert" className="mt-3 text-sm text-bad">{msg.error}</p>}
          <div className="mt-5 flex justify-end gap-2">
            <button type="button" className="btn" onClick={() => dialog.current?.close()}>Cancelar</button>
            <button type="button" className={danger ? "btn btn-danger" : "btn btn-primary"} disabled={pending} onClick={run}>{pending ? "Procesando…" : children}</button>
          </div>
        </dialog>
      )}
    </span>
  );
}

/** Formulario ligado a una acción de servidor con mensaje de resultado. */
export function ActionForm({ action, children, className, submit = "Guardar", reset }: { action: (prev: any, form: FormData) => Promise<any>; children: ReactNode; className?: string; submit?: string; reset?: boolean }) {
  const [state, act] = useActionState(action, null);
  const ref = useRef<HTMLFormElement>(null);
  useEffect(() => { if (state?.ok && reset) ref.current?.reset(); }, [state, reset]);
  return (
    <form ref={ref} action={act} className={className}>
      {children}
      <div className="col-span-full flex flex-wrap items-center gap-3"><SubmitButton>{submit}</SubmitButton>
        {state && <span role="status" className={`text-sm ${state.error ? "text-bad" : "text-ok"}`}>{state.error ?? state.ok}</span>}</div>
    </form>
  );
}
export function CopyField({ value, label }: { value: string; label: string }) {
  const [ok, set] = useState(false);
  return (
    <div className="flex items-end gap-2">
      <label className="min-w-0 flex-1 text-sm font-medium">{label}<input readOnly className="input mt-1 font-normal" value={value} onFocus={(e) => e.target.select()} /></label>
      <button type="button" className="btn" onClick={() => navigator.clipboard.writeText(value).then(() => set(true))}>{ok ? "Copiado" : "Copiar"}</button>
    </div>
  );
}
