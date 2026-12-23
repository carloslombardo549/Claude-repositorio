import Papa from "papaparse";
/** Neutraliza fórmulas al abrir el CSV en una hoja de cálculo. Los números negativos se conservan. */
const cell = (v: unknown) => {
  const s = v === null || v === undefined ? "" : Array.isArray(v) ? v.join(", ") : String(v);
  return /^[=+\-@\t\r]/.test(s) && !/^-?\d+([.,]\d+)?$/.test(s) ? `'${s}` : s;
};
export const toCsv = (headers: string[], rows: unknown[][]) =>
  "\uFEFF" + Papa.unparse([headers, ...rows].map((r) => r.map(cell)), { delimiter: ";", newline: "\r\n" });
export function parseCsv(text: string): { headers: string[]; rows: Record<string, string>[]; errors: string[] } {
  const r = Papa.parse<Record<string, string>>(text.replace(/^\uFEFF/, ""), { header: true, skipEmptyLines: "greedy", transformHeader: (h) => h.trim().toLowerCase() });
  return { headers: r.meta.fields ?? [], rows: r.data, errors: r.errors.filter((e) => e.code !== "UndetectableDelimiter").slice(0, 20).map((e) => `Fila ${(e.row ?? 0) + 2}: ${e.code === "TooFewFields" ? "faltan columnas" : e.code === "TooManyFields" ? "sobran columnas" : "formato no válido"}`) };
}
export const csvResponse = (name: string, body: string) =>
  new Response(body, { headers: { "Content-Type": "text/csv; charset=utf-8", "Content-Disposition": `attachment; filename="${name}"`, "Cache-Control": "no-store" } });
