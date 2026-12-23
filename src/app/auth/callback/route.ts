import { env } from "@/lib/env";
import { userClient } from "@/lib/supabase/server";
export async function GET(request: Request) {
  const code = new URL(request.url).searchParams.get("code");
  if (code) {
    const { error } = await (await userClient()).auth.exchangeCodeForSession(code);
    if (!error) return Response.redirect(`${env.appUrl}/auth/nueva-clave`);
  }
  return Response.redirect(`${env.appUrl}/recuperar`);
}
