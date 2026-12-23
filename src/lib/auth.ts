import "server-only";
import { cache } from "react";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { userClient } from "@/lib/supabase/server";
import { can as canDo } from "@/lib/permissions";

export type Org = {
  id: string; name: string; legal_name: string | null; tax_id: string | null; registered_activities: string[]; address: string | null; city: string | null;
  province: string | null; postal_code: string | null; phone: string | null; email: string | null; website: string | null; brand_color: string; logo_path: string | null;
  quote_terms: string | null; quote_validity_days: number; delay_tolerance_pct: number; cost_tolerance_pct: number; retention_months: number | null; daily_message_limit: number; is_demo: boolean;
};
export type Ctx = {
  db: Awaited<ReturnType<typeof userClient>>; userId: string; email: string; name: string; org: Org; orgs: { id: string; name: string }[];
  role: { id: string; name: string }; permissions: string[]; can: (p: string) => boolean;
};

/** Sesión + organización activa. La pertenencia se comprueba en cada petición: revocar surte efecto al instante. */
export const loadContext = cache(async (): Promise<Ctx | "sin-sesion" | "sin-organizacion"> => {
  const db = await userClient();
  const { data: { user } } = await db.auth.getUser();
  if (!user) return "sin-sesion";
  const { data, error } = await db.from("memberships")
    .select("organization_id, role:roles!memberships_organization_id_role_id_fkey(id,name,permissions), org:organizations(*)")
    .eq("user_id", user.id).eq("status", "activo").order("created_at");
  if (error) throw new Error(`No se pudo cargar la sesión: ${error.message}`);
  if (!data.length) return "sin-organizacion";
  const wanted = (await cookies()).get("si-org")?.value;
  const m = (data.find((x) => x.organization_id === wanted) ?? data[0]) as any;
  const { data: profile } = await db.from("profiles").select("full_name").eq("id", user.id).maybeSingle();
  const permissions: string[] = m.role.permissions;
  return {
    db, userId: user.id, email: user.email ?? "", name: profile?.full_name || user.email || "", org: m.org,
    orgs: data.map((x: any) => ({ id: x.org.id, name: x.org.name })), role: { id: m.role.id, name: m.role.name }, permissions, can: (p) => canDo(permissions, p),
  };
});

export async function requireContext(): Promise<Ctx> {
  const c = await loadContext();
  if (c === "sin-sesion") redirect("/acceso");
  if (c === "sin-organizacion") redirect("/auth/sin-organizacion");
  return c;
}

/** Para rutas API: devuelve Response en lugar de redirigir y comprueba el origen en métodos con efectos (CSRF). */
export async function apiContext(request: Request, permission?: string): Promise<Ctx | Response> {
  if (!["GET", "HEAD"].includes(request.method)) {
    const origin = request.headers.get("origin");
    const host = request.headers.get("x-forwarded-host") ?? request.headers.get("host");
    if (!origin || new URL(origin).host !== host) return Response.json({ error: "Origen no permitido" }, { status: 403 });
  }
  const c = await loadContext();
  if (typeof c === "string") return Response.json({ error: "Sesión no válida" }, { status: 401 });
  if (permission && !c.can(permission)) return Response.json({ error: "No tienes permiso para esta operación" }, { status: 403 });
  return c;
}

export const loadMembers = cache(async (): Promise<{ id: string; name: string; active: boolean }[]> => {
  const { db, org } = await requireContext();
  const { data } = await db.from("memberships").select("user_id,status,profile:profiles(full_name,email)").eq("organization_id", org.id);
  return (data ?? []).map((m: any) => ({ id: m.user_id, name: m.profile?.full_name || m.profile?.email || "Usuario", active: m.status === "activo" })).sort((a, b) => a.name.localeCompare(b.name, "es"));
});
