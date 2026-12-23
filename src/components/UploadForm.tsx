"use client";
import { useRouter } from "next/navigation";
import { useRef, useState, type ReactNode } from "react";
export function UploadForm({ documentId, children, back }: { documentId?: string; children?: ReactNode; back?: string }) {
  const [state, set] = useState<{ busy?: boolean; error?: string }>({}), router = useRouter(), form = useRef<HTMLFormElement>(null);
  return (<form ref={form} className="grid gap-4 sm:grid-cols-2" onSubmit={async (e) => {
    e.preventDefault(); const data = new FormData(e.currentTarget), file = data.get("file") as File;
    if (!file?.size) return set({ error: "Elige un archivo." });
    if (file.size > 20 * 1024 * 1024) return set({ error: "El archivo supera 20 MB." });
    set({ busy: true });
    try { const r = await fetch("/api/documentos", { method: "POST", body: data }), j = await r.json(); if (!r.ok) return set({ error: j.error }); set({}); form.current?.reset(); router.push(back ?? `/documentos/${j.id}`); router.refresh(); }
    catch { set({ error: "Se cortó la conexión. Inténtalo de nuevo." }); } }}>
    {documentId && <input type="hidden" name="document_id" value={documentId} />}
    <label className="text-sm font-medium sm:col-span-2">Archivo<input type="file" name="file" className="input mt-1 font-normal" accept=".pdf,.jpg,.jpeg,.png,.webp,.txt,.csv,.docx,.xlsx" /><span className="mt-1 block text-[13px] font-normal text-muted">PDF, imagen, DOCX, XLSX, TXT o CSV. Hasta 20 MB.</span></label>
    {children}
    <div className="flex items-center gap-3 sm:col-span-2"><button className="btn btn-primary" disabled={state.busy}>{state.busy ? "Subiendo…" : "Subir"}</button>{state.error && <span role="alert" className="text-sm text-bad">{state.error}</span>}</div></form>);
}
