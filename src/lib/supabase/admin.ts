import "server-only";
import { createClient } from "@supabase/supabase-js";
import { env } from "@/lib/env";

/**
 * Cliente service-role: omite RLS. Usos permitidos: invitaciones, formulario y webhooks públicos, worker,
 * límites de uso, subida de archivos (tras comprobar permisos) y registro del asistente. Nunca para consultas del usuario.
 */
export const adminClient = () =>
  createClient(env.supabaseUrl, env.serviceKey, { auth: { persistSession: false, autoRefreshToken: false } });
