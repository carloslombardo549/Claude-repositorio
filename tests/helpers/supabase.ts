import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import { randomUUID } from "node:crypto";
const url = process.env.SUPABASE_URL!;
if (!/^http:\/\/(127\.0\.0\.1|localhost)/.test(url ?? "")) throw new Error("Las pruebas solo se ejecutan contra una pila local.");
const opts = { auth: { persistSession: false, autoRefreshToken: false } };
export const admin = createClient(url, process.env.SUPABASE_SERVICE_ROLE_KEY!, opts);
export const anon = createClient(url, process.env.SUPABASE_ANON_KEY!, opts);
export const PASSWORD = "Prueba-local-1234";
export type Org = { id: string; roles: Record<string, string> };
export const ok = async <T,>(p: PromiseLike<{ data: T; error: any }>): Promise<NonNullable<T>> => { const { data, error } = await p; if (error) throw new Error(`${error.code}: ${error.message}`); return data as NonNullable<T>; };
export async function newOrg(name: string): Promise<Org> {
  const r: any = await ok(admin.rpc("bootstrap_organization", { p_name: `${name} ${randomUUID().slice(0, 6)}` }));
  const roles = await ok(admin.from("roles").select("id,key").eq("organization_id", r.organization_id));
  return { id: r.organization_id, roles: Object.fromEntries(roles.map((x: any) => [x.key, x.id])) };
}
export async function newUser(org: Org, role: string, name = role): Promise<{ db: SupabaseClient; id: string; email: string }> {
  const email = `${role}-${randomUUID().slice(0, 8)}@example.test`;
  const { data, error } = await admin.auth.admin.createUser({ email, password: PASSWORD, email_confirm: true, user_metadata: { full_name: name } });
  if (error) throw error;
  await ok(admin.from("memberships").insert({ organization_id: org.id, user_id: data.user.id, role_id: org.roles[role] }).select());
  const db = createClient(url, process.env.SUPABASE_ANON_KEY!, opts);
  const s = await db.auth.signInWithPassword({ email, password: PASSWORD }); if (s.error) throw s.error;
  return { db, id: data.user.id, email };
}
export const inDays = (n: number) => new Date(Date.now() + n * 864e5).toISOString().slice(0, 10);
