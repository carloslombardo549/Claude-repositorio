import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import { scoreLead } from "@/lib/scoring";

/** Recalcula y guarda la clasificación sugerida. La corrección humana (score_override) no se toca. */
export async function refreshScore(db: SupabaseClient, orgId: string, leadId: string) {
  const [lead, rules, zones] = await Promise.all([
    db.from("leads").select("*").eq("id", leadId).eq("organization_id", orgId).maybeSingle(),
    db.from("scoring_rules").select("*").eq("organization_id", orgId).order("created_at"),
    db.from("capture_zones").select("*").eq("organization_id", orgId),
  ]);
  if (!lead.data || !rules.data?.length) return;
  const s = scoreLead(lead.data, rules.data, zones.data ?? []);
  await db.from("leads").update({ score: s.score, score_label: s.label, score_explanation: s.explanation }).eq("id", leadId);
}
