import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { Org } from "@/lib/auth";
import { quotePdf } from "@/lib/pdf";

export async function loadLogo(db: SupabaseClient, org: Org) {
  if (!org.logo_path) return null;
  const { data } = await db.storage.from("documentos").download(org.logo_path);
  return data ? { data: new Uint8Array(await data.arrayBuffer()), mime: data.type } : null;
}
export async function buildQuotePdf(db: SupabaseClient, org: Org, quoteId: string, versionId?: string | null) {
  const { data: q } = await db.from("quotes").select("*, customer:customers!quotes_customer_id_fk(*)").eq("id", quoteId).eq("organization_id", org.id).maybeSingle();
  if (!q) return null;
  const [{ data: v }, { data: lines }] = await Promise.all([
    db.from("quote_versions").select("*").eq("id", versionId || q.current_version_id).eq("quote_id", quoteId).maybeSingle(),
    db.from("quote_lines").select("*").eq("version_id", versionId || q.current_version_id).order("position"),
  ]);
  if (!v) return null;
  return { bytes: await quotePdf(org, q, v, lines ?? [], await loadLogo(db, org)), name: `${q.code}-v${v.version}.pdf`, quote: q, version: v };
}
