export type NavItem = { href: string; label: string; perms: string[] };
export const NAV: { title: string; items: NavItem[] }[] = [
  { title: "", items: [{ href: "/panel", label: "Panel", perms: [] }, { href: "/asistente", label: "Asistente", perms: ["assistant:use"] }] },
  { title: "Comercial", items: [
    { href: "/embudo", label: "Embudo", perms: ["crm:read"] }, { href: "/leads", label: "Leads", perms: ["crm:read"] }, { href: "/clientes", label: "Clientes", perms: ["crm:read", "quotes:read", "works:read", "admin:read"] },
    { href: "/agenda", label: "Agenda", perms: ["crm:read", "works:read"] }, { href: "/comunicaciones", label: "Comunicaciones", perms: ["crm:read"] }, { href: "/campanas", label: "Campañas", perms: ["crm:read"] }, { href: "/plantillas", label: "Plantillas", perms: ["crm:read"] }] },
  { title: "Presupuestos", items: [
    { href: "/presupuestos", label: "Presupuestos", perms: ["quotes:read"] }, { href: "/partidas", label: "Partidas y precios", perms: ["catalog:read"] }, { href: "/plantillas-presupuesto", label: "Plantillas", perms: ["catalog:read"] }, { href: "/servicios", label: "Servicios", perms: ["catalog:read"] }] },
  { title: "Obras", items: [
    { href: "/obras", label: "Obras", perms: ["works:read"] }, { href: "/tareas", label: "Tareas", perms: ["tasks:read"] }, { href: "/incidencias", label: "Incidencias", perms: ["works:read"] }, { href: "/cuadrillas", label: "Cuadrillas", perms: ["works:read"] }, { href: "/costes", label: "Costes", perms: ["costs:read"] }] },
  { title: "Compras", items: [
    { href: "/proveedores", label: "Proveedores", perms: ["purchases:read"] }, { href: "/tarifas", label: "Tarifas", perms: ["purchases:read"] }, { href: "/necesidades", label: "Necesidades", perms: ["purchases:read"] }, { href: "/pedidos", label: "Pedidos", perms: ["purchases:read"] }, { href: "/materiales", label: "Inventario", perms: ["purchases:read"] }] },
  { title: "Administración", items: [
    { href: "/facturas", label: "Facturas", perms: ["admin:read"] }, { href: "/documentos", label: "Documentos", perms: ["documents:read"] }, { href: "/informes", label: "Informes", perms: ["reports:read"] }] },
  { title: "Sistema", items: [
    { href: "/automatizaciones", label: "Automatizaciones", perms: ["automations:read"] }, { href: "/trabajos", label: "Ejecuciones", perms: ["automations:read"] }, { href: "/auditoria", label: "Auditoría", perms: ["audit:read"] }, { href: "/configuracion", label: "Configuración", perms: ["settings:write", "users:write"] }] },
];
