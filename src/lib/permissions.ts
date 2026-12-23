/** Catálogo de permisos. La base de datos los aplica (RLS y funciones); la interfaz solo los usa para ocultar opciones. */
export const PERMISSIONS: Record<string, { label: string; actions: Record<string, string> }> = {
  crm: { label: "CRM y clientes", actions: { read: "Ver", write: "Crear y editar", delete: "Eliminar y anonimizar", send: "Enviar mensajes", approve_campaign: "Aprobar campañas" } },
  catalog: { label: "Catálogo y tarifas", actions: { read: "Ver", write: "Crear y editar", delete: "Eliminar", approve: "Aprobar precios" } },
  quotes: { label: "Presupuestos", actions: { read: "Ver (incluye coste y margen)", write: "Crear y editar", delete: "Eliminar", approve: "Validar", send: "Enviar" } },
  works: { label: "Obras", actions: { read: "Ver", write: "Crear y editar", delete: "Eliminar" } },
  tasks: { label: "Tareas y agenda", actions: { read: "Ver", write: "Crear y editar", delete: "Eliminar" } },
  purchases: { label: "Compras y proveedores", actions: { read: "Ver", write: "Crear y editar", delete: "Eliminar" } },
  costs: { label: "Costes de obra", actions: { read: "Ver", write: "Registrar", delete: "Eliminar" } },
  admin: { label: "Facturas y pagos (registro)", actions: { read: "Ver", write: "Registrar", delete: "Eliminar" } },
  documents: { label: "Documentos", actions: { read: "Ver", write: "Subir y editar", delete: "Eliminar", restricted: "Acceder a restringidos" } },
  automations: { label: "Automatizaciones", actions: { read: "Ver", write: "Crear y ejecutar", approve: "Aprobar" } },
  reports: { label: "Informes", actions: { read: "Ver", export: "Exportar" } },
  assistant: { label: "Asistente IA", actions: { use: "Usar" } },
  users: { label: "Usuarios", actions: { write: "Invitar y revocar" } },
  settings: { label: "Configuración", actions: { write: "Modificar" } },
  audit: { label: "Auditoría", actions: { read: "Ver" } },
};
export const can = (permissions: string[], p: string) => permissions.includes("*") || permissions.includes(p);
