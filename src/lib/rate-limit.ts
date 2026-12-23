import "server-only";
import { headers } from "next/headers";
import { adminClient } from "@/lib/supabase/admin";
import { sha256 } from "@/lib/crypto";

export async function rateLimit(key: string, max: number, windowSeconds: number): Promise<boolean> {
  const { data, error } = await adminClient().rpc("rate_limit_hit", { p_key: key, p_max: max, p_window_seconds: windowSeconds });
  if (error) { console.error("rate_limit_error", error.code); return false; } // Ante la duda, se deniega.
  return data as boolean;
}
/** Huella de la IP (no se guarda la IP). Solo se confía en X-Forwarded-For si hay un proxy propio delante. */
export async function clientKey() {
  const h = await headers();
  const ip = process.env.TRUST_PROXY ? (h.get("x-forwarded-for") ?? "").split(",").at(-1)!.trim() : "";
  return ip ? sha256(ip).slice(0, 24) : "global";
}
