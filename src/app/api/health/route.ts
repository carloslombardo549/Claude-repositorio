import { adminClient } from "@/lib/supabase/admin";
export async function GET() {
  try {
    const { error } = await adminClient().from("rate_limits").select("key").limit(1).abortSignal(AbortSignal.timeout(4000));
    if (error) throw error;
    return Response.json({ estado: "ok" });
  } catch { return Response.json({ estado: "sin_base_de_datos" }, { status: 503 }); }
}
