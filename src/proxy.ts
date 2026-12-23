import { createServerClient } from "@supabase/ssr";
import { NextResponse, type NextRequest } from "next/server";

const PUBLIC = ["/acceso", "/recuperar", "/invitacion/", "/solicitud/", "/baja/", "/auth/", "/api/health", "/api/webhooks/", "/api/internal/"];

export async function proxy(request: NextRequest) {
  const nonce = Buffer.from(crypto.randomUUID()).toString("base64");
  const dev = process.env.NODE_ENV === "development";
  const csp = [
    "default-src 'self'", `script-src 'self' 'nonce-${nonce}' 'strict-dynamic'${dev ? " 'unsafe-eval'" : ""}`,
    // React escribe atributos style (barras de avance, color de marca).
    "style-src 'self' 'unsafe-inline'", "img-src 'self' data: blob:", "font-src 'self'", "connect-src 'self'",
    "object-src 'none'", "base-uri 'self'", "form-action 'self'", "frame-ancestors 'none'",
  ].join("; ");
  const headers = new Headers(request.headers);
  headers.set("x-nonce", nonce);
  headers.set("content-security-policy", csp);

  let response = NextResponse.next({ request: { headers } });
  const path = request.nextUrl.pathname;
  const supabase = createServerClient(process.env.SUPABASE_URL!, process.env.SUPABASE_ANON_KEY!, {
    cookieOptions: { name: "si-sesion", httpOnly: true, sameSite: "lax", secure: !!process.env.APP_URL?.startsWith("https://"), path: "/" },
    cookies: {
      getAll: () => request.cookies.getAll(),
      setAll: (list) => {
        list.forEach(({ name, value }) => request.cookies.set(name, value));
        headers.set("cookie", request.cookies.toString());
        response = NextResponse.next({ request: { headers } });
        list.forEach(({ name, value, options }) => response.cookies.set(name, value, { ...options, httpOnly: true }));
      },
    },
  });
  if (!PUBLIC.some((p) => path === p || (p.endsWith("/") && path.startsWith(p)))) {
    const { data } = await supabase.auth.getUser();
    if (!data.user) {
      if (path.startsWith("/api/")) return NextResponse.json({ error: "Sesión no válida" }, { status: 401 });
      const url = new URL("/acceso", request.url);
      if (path !== "/") url.searchParams.set("volver", path + request.nextUrl.search);
      return NextResponse.redirect(url);
    }
  }
  response.headers.set("Content-Security-Policy", csp);
  return response;
}
export const config = { matcher: ["/((?!_next/static|_next/image|favicon.ico|icon.svg).*)"] };
