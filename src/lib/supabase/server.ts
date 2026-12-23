import "server-only";
import { createServerClient } from "@supabase/ssr";
import { cookies } from "next/headers";
import { env } from "@/lib/env";

/** Cliente con la sesión del usuario: todas las consultas pasan por RLS. */
export async function userClient() {
  const jar = await cookies();
  return createServerClient(env.supabaseUrl, env.anonKey, {
    cookieOptions: { name: "si-sesion", httpOnly: true, sameSite: "lax", secure: env.secureCookies, path: "/" },
    cookies: {
      getAll: () => jar.getAll(),
      setAll: (list) => {
        // En Server Components no se pueden escribir cookies; el proxy ya renueva la sesión.
        try { list.forEach(({ name, value, options }) => jar.set(name, value, { ...options, httpOnly: true })); } catch { /* ver comentario */ }
      },
    },
  });
}
