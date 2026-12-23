import { createHash, randomBytes } from "node:crypto";
import { createClient } from "@supabase/supabase-js";
export function admin() {
  for (const v of ["SUPABASE_URL", "SUPABASE_SERVICE_ROLE_KEY", "APP_URL"]) if (!process.env[v]) { console.error(`Falta ${v}`); process.exit(1); }
  return createClient(process.env.SUPABASE_URL, process.env.SUPABASE_SERVICE_ROLE_KEY, { auth: { persistSession: false } });
}
export async function must(p, what) { const { data, error } = await p; if (error) { console.error(`${what}: ${error.message}`); process.exit(1); } return data; }
export async function inviteLink(db, org, email, role) {
  const token = randomBytes(32).toString("base64url");
  await must(db.rpc("create_invitation", { p_org: org, p_email: email, p_role: role, p_token_hash: createHash("sha256").update(token).digest("hex") }), "Invitación");
  return `${process.env.APP_URL.replace(/\/$/, "")}/invitacion/${token}`;
}
