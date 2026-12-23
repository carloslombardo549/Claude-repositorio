import type { Field } from "@/lib/resources/registry";
export const ORG_FIELDS: Field[] = [
  { name: "name", label: "Nombre comercial", type: "text", required: true }, { name: "legal_name", label: "Razón social", type: "text" }, { name: "tax_id", label: "NIF", type: "text" },
  { name: "website", label: "Web", type: "text" }, { name: "email", label: "Email", type: "email" }, { name: "phone", label: "Teléfono", type: "tel" },
  { name: "address", label: "Dirección", type: "text" }, { name: "postal_code", label: "Código postal", type: "text" }, { name: "city", label: "Localidad", type: "text" }, { name: "province", label: "Provincia", type: "text" },
  { name: "registered_activities", label: "Actividades registradas (separadas por comas)", type: "tags" }, { name: "brand_color", label: "Color de marca", type: "text", required: true },
  { name: "quote_terms", label: "Condiciones por defecto de los presupuestos", type: "textarea" },
  { name: "quote_validity_days", label: "Vigencia de presupuestos (días)", type: "int", required: true }, { name: "delay_tolerance_pct", label: "Tolerancia de retraso (puntos)", type: "percent", required: true }, { name: "cost_tolerance_pct", label: "Tolerancia de desviación de coste (%)", type: "percent", required: true },
  { name: "daily_message_limit", label: "Límite diario de mensajes", type: "int", required: true }, { name: "retention_months", label: "Conservar leads perdidos (meses)", type: "int", help: "Pasado el plazo se anonimizan. Vacío: no se anonimizan solos." },
];
