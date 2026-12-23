export const TZ = "Europe/Madrid";
const nf = new Intl.NumberFormat("es-ES", { style: "currency", currency: "EUR", useGrouping: "always" } as Intl.NumberFormatOptions);
const num = new Intl.NumberFormat("es-ES", { maximumFractionDigits: 4, useGrouping: "always" } as Intl.NumberFormatOptions);
const empty = (v: unknown) => v === null || v === undefined || v === "";
/** Solo presentación: toda la aritmética monetaria se hace en NUMERIC dentro de Postgres. */
export const eur = (v: unknown) => (empty(v) ? "—" : nf.format(Number(v)));
export const number = (v: unknown) => (empty(v) ? "—" : num.format(Number(v)));
export const pct = (v: unknown) => (empty(v) ? "—" : `${num.format(Number(v))} %`);
export const ratio = (n: number, d: number) => (d ? `${((n / d) * 100).toLocaleString("es-ES", { maximumFractionDigits: 1 })} % (${n} de ${d})` : "Sin datos");
export function date(v: unknown) {
  if (empty(v)) return "—";
  const s = String(v);
  if (/^\d{4}-\d{2}-\d{2}$/.test(s)) return s.split("-").reverse().join("/");
  return new Intl.DateTimeFormat("es-ES", { timeZone: TZ, day: "2-digit", month: "2-digit", year: "numeric" }).format(new Date(s));
}
export const datetime = (v: unknown) => (empty(v) ? "—" : new Intl.DateTimeFormat("es-ES", { timeZone: TZ, day: "2-digit", month: "2-digit", year: "numeric", hour: "2-digit", minute: "2-digit" }).format(new Date(String(v))));
export const today = (d = new Date()) => new Intl.DateTimeFormat("en-CA", { timeZone: TZ }).format(d);

/** Instante → valor de <input type="datetime-local"> en hora de Madrid. */
export function toLocalInput(iso: string | null | undefined): string {
  if (!iso) return "";
  const p = Object.fromEntries(new Intl.DateTimeFormat("en-GB", { timeZone: TZ, year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", hourCycle: "h23" }).formatToParts(new Date(iso)).map((x) => [x.type, x.value]));
  return `${p.year}-${p.month}-${p.day}T${p.hour}:${p.minute}`;
}
/** Hora local de Madrid → ISO UTC, respetando el cambio de hora. */
export function fromLocalInput(local: string): string {
  const asUtc = Date.parse(`${local}:00Z`);
  if (Number.isNaN(asUtc)) throw new Error("Fecha no válida");
  let t = asUtc;
  for (let i = 0; i < 2; i++) t = asUtc - (Date.parse(`${toLocalInput(new Date(t).toISOString())}:00Z`) - t);
  return new Date(t).toISOString();
}
/** Admite «1.234,56», «1234,56», «1234.56». Devuelve texto decimal exacto para NUMERIC o null si no es un número. */
export function parseDecimal(raw: string): string | null {
  let s = raw.replace(/[\s€%]/g, "");
  if (s.includes(",")) s = s.replace(/\./g, "").replace(",", ".");
  else if (/^-?\d{1,3}(\.\d{3})+$/.test(s)) s = s.replace(/\./g, "");
  return /^-?\d{1,12}(\.\d+)?$/.test(s) ? s : null;
}
