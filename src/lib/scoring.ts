export type ScoringRule = { name: string; field: string; operator: string; value: string | null; points: number; active: boolean };
export type Zone = { name: string; province: string; min_budget: number | string; active: boolean };
export type ScoreInput = Record<string, unknown>;
export type Explanation = { regla: string; puntos: number; cumple: boolean; detalle: string };
export type ScoreLabel = "prioritario" | "normal" | "baja_prioridad" | "revisar";

const COMPLETENESS = ["email|phone", "province", "city", "property_type", "reform_type", "description", "budget"];
const norm = (v: unknown) => String(v ?? "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").trim().toLowerCase();
const has = (v: unknown) => v !== null && v !== undefined && v !== "" && v !== "desconocida" && v !== "desconocido";

export const completeness = (lead: ScoreInput) =>
  Math.round((COMPLETENESS.filter((k) => k.split("|").some((f) => has(lead[f]))).length / COMPLETENESS.length) * 100);

/** Clasificación sugerida, determinista y explicada. Un dato desconocido nunca puntúa a favor ni en contra. */
export function scoreLead(lead: ScoreInput, rules: ScoringRule[], zones: Zone[]) {
  const complete = completeness(lead);
  const explanation: Explanation[] = [];
  let score = 0;
  for (const r of rules.filter((x) => x.active)) {
    let ok = false;
    let detail = "";
    if (r.field === "zona") {
      const zone = zones.find((z) => z.active && norm(z.province) === norm(lead.province));
      if (!has(lead.province)) detail = "Provincia desconocida";
      else if (!zone) detail = `«${lead.province}» no es zona de captación`;
      else if (r.operator === "en_zona") { ok = true; detail = `Zona ${zone.name}`; }
      else if (!has(lead.budget)) detail = `Zona ${zone.name}, importe desconocido`;
      else { ok = Number(lead.budget) >= Number(zone.min_budget); detail = `Zona ${zone.name}: importe ${ok ? "igual o superior" : "inferior"} al mínimo de ${Number(zone.min_budget).toLocaleString("es-ES")} €`; }
    } else {
      const v = r.field === "completitud" ? complete : lead[r.field];
      if (!has(v)) detail = "Dato desconocido";
      else {
        if (r.operator === "igual") ok = norm(v) === norm(r.value);
        else if (r.operator === "en_lista") ok = (r.value ?? "").split(",").some((x) => norm(x) === norm(v));
        else if (r.operator === "mayor_igual") ok = Number(v) >= Number(r.value);
        else if (r.operator === "menor_que") ok = Number(v) < Number(r.value);
        detail = r.field === "completitud" ? `Ficha completa al ${v} %` : `Valor: ${v}`;
      }
    }
    if (ok) score += r.points;
    explanation.push({ regla: r.name, puntos: ok ? r.points : 0, cumple: ok, detalle: detail });
  }
  // Con menos de la mitad de los datos no hay base para priorizar ni descartar.
  const label: ScoreLabel = complete < 50 ? "revisar" : score >= 50 ? "prioritario" : score >= 15 ? "normal" : "baja_prioridad";
  return { score, label, explanation };
}
