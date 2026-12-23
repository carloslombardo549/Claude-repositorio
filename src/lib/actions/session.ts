"use server";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { z } from "zod";
import { sha256 } from "@/lib/crypto";
import { env } from "@/lib/env";
import { clientKey, rateLimit } from "@/lib/rate-limit";
import { adminClient } from "@/lib/supabase/admin";
import { userClient } from "@/lib/supabase/server";
import { dbError } from "@/lib/errors";

type State = { error?: string; ok?: string } | null;
const MIN = 12;

export async function signIn(_p: State, form: FormData): Promise<State> {
  const email = String(form.get("email") ?? "").trim().toLowerCase(), password = String(form.get("password") ?? "");
  if (!email || !password) return { error: "Escribe tu email y tu contraseña." };
  if (!(await rateLimit(`login:${sha256(email).slice(0, 24)}`, 10, 900))) return { error: "Demasiados intentos. Espera 15 minutos." };
  const { error } = await (await userClient()).auth.signInWithPassword({ email, password });
  if (error) return { error: "El email o la contraseña no son correctos." };
  const back = String(form.get("volver") ?? "");
  redirect(/^\/[a-z][^\\]*$/.test(back) ? back : "/panel");
}
export async function signOut() { await (await userClient()).auth.signOut({ scope: "local" }); redirect("/acceso"); }
export async function switchOrg(form: FormData) {
  // Solo es una preferencia: la pertenencia se comprueba al cargar el contexto.
  (await cookies()).set("si-org", String(form.get("org") ?? ""), { httpOnly: true, sameSite: "lax", secure: env.secureCookies, path: "/", maxAge: 31536000 });
  redirect("/panel");
}
export async function requestReset(_p: State, form: FormData): Promise<State> {
  const email = String(form.get("email") ?? "").trim().toLowerCase();
  if (!z.email().safeParse(email).success) return { error: "Escribe un email válido." };
  if (!(await rateLimit(`reset:${sha256(email).slice(0, 24)}`, 3, 3600)) || !(await rateLimit(`reset-ip:${await clientKey()}`, 20, 3600))) return { error: "Demasiadas solicitudes. Inténtalo más tarde." };
  const { error } = await (await userClient()).auth.resetPasswordForEmail(email, { redirectTo: `${env.appUrl}/auth/callback` });
  if (error) console.error("reset_error", error.code);
  return { ok: "Si el email corresponde a una cuenta, recibirás un enlace para cambiar la contraseña." };
}
export async function changePassword(_p: State, form: FormData): Promise<State> {
  const password = String(form.get("password") ?? "");
  if (password.length < MIN) return { error: `Usa al menos ${MIN} caracteres.` };
  const db = await userClient();
  const { error } = await db.auth.updateUser({ password });
  if (error) return { error: error.code === "same_password" ? "La contraseña nueva debe ser distinta." : "No se pudo cambiar. Solicita un enlace nuevo." };
  await db.auth.signOut({ scope: "others" });
  redirect("/panel");
}
export async function acceptInvitation(token: string, _p: State, form: FormData): Promise<State> {
  if (!(await rateLimit(`invite:${await clientKey()}`, 30, 3600))) return { error: "Demasiados intentos. Espera una hora." };
  const admin = adminClient(), hash = sha256(token);
  const { data: inv } = await admin.from("invitations").select("email,expires_at,accepted_at,revoked_at").eq("token_hash", hash).maybeSingle();
  if (!inv || inv.accepted_at || inv.revoked_at || new Date(inv.expires_at) < new Date()) return { error: "La invitación no es válida o ha caducado." };
  const password = String(form.get("password") ?? ""), db = await userClient();
  const { data: existing } = await admin.from("profiles").select("id").eq("email", inv.email).maybeSingle();
  let userId: string | undefined = existing?.id;
  if (!existing) {
    const name = String(form.get("name") ?? "").trim().slice(0, 120);
    if (!name) return { error: "Escribe tu nombre." };
    if (password.length < MIN) return { error: `Usa al menos ${MIN} caracteres.` };
    const { data, error } = await admin.auth.admin.createUser({ email: inv.email, password, email_confirm: true, user_metadata: { full_name: name } });
    if (error) return { error: "No se pudo crear la cuenta. Revisa la contraseña e inténtalo de nuevo." };
    userId = data.user.id;
  }
  const { error: e } = await db.auth.signInWithPassword({ email: inv.email, password });
  if (e) return { error: existing ? "Ya tienes cuenta: escribe tu contraseña actual para unirte." : "No se pudo iniciar sesión." };
  const { error } = await admin.rpc("accept_invitation", { p_token_hash: hash, p_user: userId });
  if (error) return { error: dbError(error) };
  redirect("/panel");
}
