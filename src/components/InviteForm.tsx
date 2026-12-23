"use client";
import { useActionState } from "react";
import { invite } from "@/lib/actions/settings";
import { CopyField, SubmitButton } from "./client";
export function InviteForm({ roles }: { roles: { id: string; name: string }[] }) {
  const [s, act] = useActionState(invite, null);
  return (<div className="grid gap-3"><form action={act} className="flex flex-wrap items-end gap-3"><label className="text-sm font-medium">Email<input name="email" type="email" required className="input mt-1 w-64 font-normal" /></label><label className="text-sm font-medium">Rol<select name="role" required defaultValue="" className="input mt-1 w-48 font-normal"><option value="" disabled>Elige un rol</option>{roles.map((r) => <option key={r.id} value={r.id}>{r.name}</option>)}</select></label><SubmitButton pending="Creando…">Invitar</SubmitButton></form>
    {s && <p role="status" className={`text-sm ${s.error ? "text-bad" : "text-ok"}`}>{s.error ?? s.ok}</p>}{s?.link && <CopyField label="Enlace de invitación" value={s.link} />}</div>);
}
