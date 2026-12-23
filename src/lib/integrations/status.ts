import "server-only";
/**
 * Las credenciales son del despliegue y pertenecen a UNA organización (INTEGRATIONS_ORG_ID).
 * Para cualquier otra, el canal consta como no conectado: nunca se envía con credenciales ajenas.
 */
const owns = (org: string) => !!process.env.INTEGRATIONS_ORG_ID && process.env.INTEGRATIONS_ORG_ID === org;
export const PROVIDERS = {
  email: { name: "Email (SMTP)", vars: ["SMTP_URL", "SMTP_FROM"], implemented: true, note: "Envío por el servidor SMTP de la empresa." },
  whatsapp: { name: "WhatsApp Business (API oficial)", vars: ["WHATSAPP_API_VERSION", "WHATSAPP_PHONE_NUMBER_ID", "WHATSAPP_ACCESS_TOKEN", "WHATSAPP_APP_SECRET", "WHATSAPP_VERIFY_TOKEN"], implemented: true, note: "Cloud API de Meta. El texto libre solo se admite dentro de las 24 h siguientes al último mensaje del cliente; fuera de ese plazo Meta exige una plantilla aprobada." },
  n8n: { name: "n8n / webhooks de captación", vars: ["WEBHOOK_SECRET"], implemented: true, note: "Entrada firmada por formulario. Se configura en Formularios de captación." },
  calendario: { name: "Calendario externo", vars: [], implemented: false, note: "Sin sincronización. Cada cita se puede descargar como .ics." },
  almacenamiento: { name: "Almacenamiento externo", vars: [], implemented: false, note: "Adaptador pendiente de elegir proveedor. Los archivos se guardan en el almacenamiento privado de la aplicación." },
  facturacion: { name: "Facturación / CRM existente", vars: [], implemented: false, note: "Adaptador pendiente de conocer el programa de la empresa. Mientras tanto, importa o registra las facturas." },
} as const;
export type Provider = keyof typeof PROVIDERS;
export function providerReady(org: string, provider: string): boolean {
  const p = PROVIDERS[provider as Provider];
  return !!p?.implemented && (provider === "n8n" || owns(org)) && p.vars.every((v) => !!process.env[v]);
}
export const missingVars = (org: string, provider: Provider) => [...PROVIDERS[provider].vars.filter((v) => !process.env[v]), ...(provider !== "n8n" && PROVIDERS[provider].implemented && !owns(org) ? ["INTEGRATIONS_ORG_ID"] : [])];
