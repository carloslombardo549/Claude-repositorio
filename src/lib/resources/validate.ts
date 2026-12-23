import { z } from "zod";
import type { Field, Resource } from "./registry";
import { fromLocalInput, parseDecimal } from "@/lib/format";

const uuid = z.uuid({ error: "Selección no válida" });
const LIMITS: Partial<Record<Field["type"], [number, number]>> = { percent: [0, 100] };

/** Valida un valor de formulario (texto) y devuelve el valor para la base de datos, o lanza un mensaje. */
export function parseField(f: Field, raw: string | undefined): unknown {
  const v = (raw ?? "").trim();
  if (f.type === "bool") return ["true", "on", "1", "si", "sí"].includes(v.toLowerCase());
  if (f.type === "tags") return [...new Set(v.split(",").map((t) => t.trim()).filter(Boolean))].slice(0, 50);
  if (!v) { if (f.required) throw new Error("Este campo es obligatorio"); return null; }
  switch (f.type) {
    case "money": case "number": case "percent": case "int": {
      const n = parseDecimal(v);
      if (n === null) throw new Error("Introduce un número válido, por ejemplo 1.250,50");
      if (f.type === "int" && !/^-?\d+$/.test(n)) throw new Error("Debe ser un número entero");
      if (!f.negative && n.startsWith("-")) throw new Error("No puede ser negativo");
      const lim = LIMITS[f.type];
      if (lim && (Number(n) < lim[0] || Number(n) > lim[1])) throw new Error(`Debe estar entre ${lim[0]} y ${lim[1]}`);
      return n; // Texto: Postgres lo convierte a NUMERIC sin pasar por coma flotante.
    }
    case "email": { const r = z.email().max(254).safeParse(v); if (!r.success) throw new Error("El email no es válido"); return v; }
    case "tel": if (!/^\+?[\d\s().-]{6,20}$/.test(v)) throw new Error("El teléfono no es válido"); return v;
    case "date": if (!z.iso.date().safeParse(v).success) throw new Error("La fecha no es válida"); return v;
    case "datetime": if (!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(v)) throw new Error("La fecha y hora no son válidas"); return fromLocalInput(v);
    case "select": if (!f.options || !Object.hasOwn(f.options, v)) throw new Error("Opción no válida"); return v;
    case "relation": case "user": { const r = uuid.safeParse(v); if (!r.success) throw new Error("Selección no válida"); return v; }
    default: { const max = f.type === "textarea" ? 20000 : 500; if (v.length > max) throw new Error(`Máximo ${max} caracteres`); return v; }
  }
}
export function parseRecord(r: Resource, get: (name: string) => string | undefined, mode: "create" | "update") {
  const values: Record<string, unknown> = {}, errors: Record<string, string> = {};
  for (const f of r.fields) {
    if (f.computed || (mode === "update" && f.createOnly)) continue;
    try {
      const v = parseField(f, get(f.name));
      // En altas se omiten los vacíos para que actúen los valores por defecto de la base de datos.
      if (!(mode === "create" && v === null)) values[f.name] = v;
    } catch (e) { errors[f.name] = (e as Error).message; }
  }
  return { values, errors };
}
