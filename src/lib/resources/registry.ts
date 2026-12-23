/**
 * Definición declarativa de los recursos con CRUD estándar. De aquí salen listados, filtros, formularios,
 * validación en servidor, exportación CSV y enlaces del buscador. Las reglas duras viven en la base de datos.
 */
export type FieldType = "text" | "textarea" | "email" | "tel" | "money" | "number" | "percent" | "int" | "date" | "datetime" | "select" | "bool" | "relation" | "user" | "tags";
export type Field = {
  name: string; label: string; type: FieldType; required?: boolean; options?: Record<string, string>; resource?: string; help?: string;
  list?: boolean; filter?: boolean; computed?: boolean; createOnly?: boolean; negative?: boolean; default?: string; section?: string;
};
export type Resource = {
  slug: string; table: string; one: string; many: string; fem?: boolean; title: string; code?: string; read: string[]; write: string; delete?: string;
  fields: Field[]; search: string[]; sort: { col: string; asc?: boolean }; empty: string; noCreate?: boolean; noEdit?: boolean; intro?: string; import?: boolean;
};

export const CATEGORY = { mano_obra: "Mano de obra", material: "Material", subcontrata: "Subcontrata", maquinaria: "Maquinaria", otros: "Otros" };
export const CHANNEL = { formulario_web: "Formulario web", telefono: "Teléfono", email: "Email", whatsapp: "WhatsApp", recomendacion: "Recomendación", portal: "Portal", importacion: "Importación", webhook: "Webhook", manual: "Manual", otro: "Otro" };
export const PROPERTY = { piso: "Piso", casa: "Casa", local: "Local", oficina: "Oficina", nave: "Nave", comunidad: "Comunidad", otro: "Otro" };
export const REFORM = { integral: "Reforma integral", cocina: "Cocina", bano: "Baño", fachada: "Fachada", cubierta: "Cubierta", instalaciones: "Instalaciones", obra_nueva: "Obra nueva", local_comercial: "Local comercial", otro: "Otro" };
export const URGENCY = { desconocida: "Desconocida", baja: "Baja", media: "Media", alta: "Alta" };
export const INTEREST = { desconocido: "Desconocido", bajo: "Bajo", medio: "Medio", alto: "Alto" };
export const LABEL = { prioritario: "Prioritario", normal: "Normal", baja_prioridad: "Baja prioridad", revisar: "Revisar datos" };
export const QUOTE_STATUS = { borrador: "Borrador", pendiente_validacion: "Pendiente de validación", validado: "Validado", enviado: "Enviado", aceptado: "Aceptado", rechazado: "Rechazado", caducado: "Caducado" };
export const WORK_STATUS = { pendiente: "Pendiente", activa: "Activa", pausada: "Pausada", finalizada: "Finalizada" };
export const TASK_STATUS = { pendiente: "Pendiente", en_curso: "En curso", bloqueada: "Bloqueada", hecha: "Hecha", cancelada: "Cancelada" };
export const TRIGGER = { lead_sin_respuesta: "Lead sin respuesta", presupuesto_sin_respuesta: "Presupuesto enviado sin respuesta", presupuesto_por_caducar: "Presupuesto por caducar", tarea_vencida: "Tarea vencida", factura_por_vencer: "Factura vencida o por vencer", documento_por_vencer: "Documento por vencer", obra_retrasada: "Obra retrasada" };
export const ACTION = { crear_tarea: "Crear una tarea", borrador_mensaje: "Preparar borrador de mensaje", enviar_mensaje: "Enviar mensaje" };
export const COMM_STATUS = { borrador: "Borrador", en_cola: "En cola", enviando: "Enviando", enviado: "Enviado", fallido: "Fallido", registrado: "Registrado", cancelado: "Cancelado" };
export const DOC_KIND = { contrato: "Contrato", presupuesto: "Presupuesto", factura: "Factura", plano: "Plano", parte_trabajo: "Parte de trabajo", informe: "Informe", foto: "Foto", evidencia: "Evidencia", otro: "Otro" };
const SEVERITY = { baja: "Baja", media: "Media", alta: "Alta", critica: "Crítica" };
const EMAIL_WA = { email: "Email", whatsapp: "WhatsApp" };

const contact: Field[] = [
  { name: "email", label: "Email", type: "email" }, { name: "phone", label: "Teléfono", type: "tel", list: true },
];
const place: Field[] = [
  { name: "address", label: "Dirección", type: "text", section: "Ubicación" }, { name: "city", label: "Localidad", type: "text", section: "Ubicación" },
  { name: "province", label: "Provincia", type: "text", list: true, filter: true, section: "Ubicación" },
];
const consent: Field[] = [
  { name: "comm_consent", label: "Autoriza comunicaciones comerciales", type: "bool", section: "Privacidad", help: "Márcalo solo si consta la autorización." },
  { name: "consent_source", label: "Origen de la autorización", type: "text", section: "Privacidad" },
];

const list: Resource[] = [
  {
    slug: "leads", table: "leads", one: "lead", many: "Leads", title: "name", code: "code", read: ["crm:read"], write: "crm:write", delete: "crm:delete", import: true,
    search: ["name", "code", "email", "phone", "city"], sort: { col: "created_at" }, empty: "Todavía no hay solicitudes. Crea una, importa un CSV o publica el formulario de captación desde Configuración.",
    fields: [
      { name: "code", label: "Código", type: "text", computed: true, list: true },
      { name: "name", label: "Nombre", type: "text", required: true, list: true }, ...contact,
      { name: "channel", label: "Canal", type: "select", options: CHANNEL, list: true, filter: true, default: "manual" },
      { name: "stage_id", label: "Fase", type: "relation", resource: "fases", list: true, filter: true, help: "Si se deja vacía, entra en la primera fase abierta." },
      { name: "lost_reason", label: "Motivo de pérdida", type: "text", help: "Obligatorio al pasar a una fase perdida." },
      { name: "owner_id", label: "Responsable", type: "user", list: true, filter: true }, { name: "customer_id", label: "Cliente", type: "relation", resource: "clientes" },
      ...place, { name: "postal_code", label: "Código postal", type: "text", section: "Ubicación" },
      { name: "property_type", label: "Inmueble", type: "select", options: PROPERTY, section: "Reforma" }, { name: "reform_type", label: "Tipo de reforma", type: "select", options: REFORM, filter: true, section: "Reforma" },
      { name: "budget", label: "Presupuesto indicado", type: "money", list: true, section: "Reforma", help: "El que indica el cliente. Vacío si no se conoce." },
      { name: "urgency", label: "Urgencia", type: "select", options: URGENCY, required: true, default: "desconocida", section: "Reforma" },
      { name: "interest_level", label: "Nivel de interés", type: "select", options: INTEREST, required: true, default: "desconocido", section: "Reforma", help: "Déjalo en «Desconocido» si no hay una señal clara." },
      { name: "description", label: "Descripción", type: "textarea", section: "Reforma" },
      { name: "next_action", label: "Próxima acción", type: "text", section: "Seguimiento" }, { name: "next_action_at", label: "Fecha de la próxima acción", type: "datetime", list: true, section: "Seguimiento" },
      { name: "score_label", label: "Clasificación sugerida", type: "select", options: LABEL, computed: true, filter: true },
      { name: "score_override", label: "Clasificación corregida", type: "select", options: LABEL, section: "Seguimiento", help: "Prevalece sobre la sugerida." },
      { name: "score_override_reason", label: "Motivo de la corrección", type: "text", section: "Seguimiento" }, ...consent,
      { name: "created_at", label: "Entrada", type: "datetime", computed: true, list: true },
    ],
  },
  {
    slug: "clientes", table: "customers", one: "cliente", many: "Clientes", title: "name", read: ["crm:read", "quotes:read", "works:read", "admin:read"], write: "crm:write", delete: "crm:delete",
    search: ["name", "email", "phone", "tax_id", "city"], sort: { col: "name", asc: true }, empty: "Aún no hay clientes. Puedes crearlos aquí o desde la ficha de un lead.",
    fields: [{ name: "name", label: "Nombre o razón social", type: "text", required: true, list: true }, { name: "kind", label: "Tipo", type: "select", required: true, default: "particular", list: true, filter: true, options: { particular: "Particular", empresa: "Empresa", comunidad: "Comunidad", administracion_publica: "Administración pública" } },
      { name: "tax_id", label: "NIF/CIF", type: "text" }, { ...contact[0], list: true }, contact[1], ...place, { name: "postal_code", label: "Código postal", type: "text", section: "Ubicación" }, { name: "notes", label: "Notas", type: "textarea" }, ...consent],
  },
  {
    slug: "agenda", table: "appointments", one: "cita", many: "Agenda", fem: true, title: "title", read: ["crm:read", "works:read"], write: "tasks:write", delete: "tasks:write",
    search: ["title", "location"], sort: { col: "starts_at" }, empty: "No hay visitas ni reuniones. Programa la primera.",
    fields: [{ name: "title", label: "Asunto", type: "text", required: true, list: true }, { name: "kind", label: "Tipo", type: "select", required: true, default: "visita", list: true, filter: true, options: { visita: "Visita", reunion: "Reunión", llamada: "Llamada", otro: "Otro" } },
      { name: "starts_at", label: "Inicio", type: "datetime", required: true, list: true }, { name: "ends_at", label: "Fin", type: "datetime", required: true }, { name: "status", label: "Estado", type: "select", required: true, default: "programada", list: true, filter: true, options: { programada: "Programada", realizada: "Realizada", cancelada: "Cancelada", no_presentado: "No presentado" } },
      { name: "owner_id", label: "Responsable", type: "user", list: true, filter: true }, { name: "lead_id", label: "Lead", type: "relation", resource: "leads" }, { name: "customer_id", label: "Cliente", type: "relation", resource: "clientes" }, { name: "work_id", label: "Obra", type: "relation", resource: "obras" },
      { name: "location", label: "Lugar", type: "text", list: true }, { name: "notes", label: "Notas", type: "textarea" }],
  },
  {
    slug: "comunicaciones", table: "communications", one: "comunicación", many: "Comunicaciones", fem: true, title: "subject", read: ["crm:read"], write: "crm:write", delete: "crm:delete",
    search: ["subject", "body", "address"], sort: { col: "created_at" }, empty: "No hay comunicaciones. Prepara un borrador o registra una llamada.", intro: "«Borrador» no sale de la aplicación. «Registrado» deja constancia de algo que ya hiciste fuera.",
    fields: [{ name: "channel", label: "Canal", type: "select", required: true, options: { ...EMAIL_WA, telefono: "Teléfono" }, list: true, filter: true, createOnly: true, default: "email" }, { name: "direction", label: "Dirección", type: "select", required: true, options: { saliente: "Saliente", entrante: "Entrante" }, createOnly: true, default: "saliente", list: true },
      { name: "status", label: "Estado", type: "select", required: true, options: COMM_STATUS, default: "borrador", list: true, filter: true }, { name: "purpose", label: "Finalidad", type: "select", required: true, default: "respuesta", options: { respuesta: "Respuesta a una solicitud", operativa: "Operativa (obra o presupuesto en curso)", comercial: "Comercial (exige autorización)" } },
      { name: "address", label: "Email o teléfono", type: "text", list: true }, { name: "subject", label: "Asunto", type: "text", list: true }, { name: "body", label: "Mensaje", type: "textarea", required: true },
      { name: "lead_id", label: "Lead", type: "relation", resource: "leads", list: true }, { name: "customer_id", label: "Cliente", type: "relation", resource: "clientes" }, { name: "quote_id", label: "Presupuesto", type: "relation", resource: "presupuestos" }, { name: "work_id", label: "Obra", type: "relation", resource: "obras" },
      { name: "sent_at", label: "Enviado", type: "datetime", computed: true }, { name: "error", label: "Error", type: "text", computed: true }, { name: "created_at", label: "Creado", type: "datetime", computed: true, list: true }],
  },
  {
    slug: "campanas", table: "campaigns", one: "campaña", many: "Campañas", fem: true, title: "name", read: ["crm:read"], write: "crm:write", delete: "crm:delete", search: ["name"], sort: { col: "created_at" },
    empty: "No hay campañas. Solo llegan a leads abiertos con autorización comercial y sin baja.", intro: "Editar una campaña aprobada retira la aprobación. Usa {{nombre}} para personalizar.",
    fields: [{ name: "name", label: "Nombre", type: "text", required: true, list: true }, { name: "status", label: "Estado", type: "select", computed: true, list: true, filter: true, options: { borrador: "Borrador", aprobada: "Aprobada", lanzada: "Lanzada", cancelada: "Cancelada" } }, { name: "channel", label: "Canal", type: "select", options: EMAIL_WA, required: true, default: "email", list: true },
      { name: "subject", label: "Asunto", type: "text" }, { name: "body", label: "Mensaje", type: "textarea", required: true }, { name: "filter_stage_id", label: "Fase", type: "relation", resource: "fases", section: "Destinatarios" }, { name: "filter_province", label: "Provincia", type: "text", section: "Destinatarios" },
      { name: "filter_reform_type", label: "Tipo de reforma", type: "select", options: REFORM, section: "Destinatarios" }, { name: "filter_idle_days", label: "Días sin cambios (mínimo)", type: "int", section: "Destinatarios" }, { name: "max_recipients", label: "Máximo de destinatarios", type: "int", required: true, default: "50", section: "Destinatarios", list: true }],
  },
  {
    slug: "plantillas", table: "message_templates", one: "plantilla", many: "Plantillas de mensaje", fem: true, title: "name", read: ["crm:read", "automations:read"], write: "crm:write", delete: "crm:delete", search: ["name", "subject"], sort: { col: "name", asc: true },
    empty: "No hay plantillas. Crea textos reutilizables para seguimientos y recordatorios.", intro: "Variables: {{nombre}}, {{referencia}}, {{empresa}}.",
    fields: [{ name: "name", label: "Nombre", type: "text", required: true, list: true }, { name: "kind", label: "Uso", type: "select", required: true, default: "comunicacion", list: true, options: { comunicacion: "Comunicación", informe: "Informe" } }, { name: "channel", label: "Canal", type: "select", options: EMAIL_WA, required: true, default: "email", list: true, filter: true }, { name: "subject", label: "Asunto", type: "text", list: true }, { name: "body", label: "Texto", type: "textarea", required: true }],
  },
  {
    slug: "presupuestos", table: "quotes", one: "presupuesto", many: "Presupuestos", title: "title", code: "code", read: ["quotes:read"], write: "quotes:write", delete: "quotes:delete", search: ["title", "code"], sort: { col: "created_at" }, empty: "No hay presupuestos. Crea uno y añade partidas del catálogo.",
    fields: [{ name: "code", label: "Código", type: "text", computed: true, list: true }, { name: "title", label: "Título", type: "text", required: true, list: true }, { name: "status", label: "Estado", type: "select", options: QUOTE_STATUS, computed: true, list: true, filter: true }, { name: "customer_id", label: "Cliente", type: "relation", resource: "clientes", list: true },
      { name: "lead_id", label: "Lead", type: "relation", resource: "leads" }, { name: "owner_id", label: "Responsable", type: "user", list: true, filter: true }, { name: "site_address", label: "Dirección de la obra", type: "text" }, { name: "sent_at", label: "Enviado", type: "datetime", computed: true, list: true }, { name: "created_at", label: "Creado", type: "datetime", computed: true, list: true }],
  },
  {
    slug: "partidas", table: "price_items", one: "partida", many: "Catálogo de partidas", fem: true, title: "name", code: "code", read: ["catalog:read"], write: "catalog:write", delete: "catalog:delete", import: true, search: ["name", "code", "description"], sort: { col: "code", asc: true },
    empty: "El catálogo está vacío. Introduce las tarifas de la empresa o impórtalas en CSV: la aplicación no propone precios.", intro: "Solo las partidas aprobadas y vigentes trasladan su precio a los presupuestos del asistente.",
    fields: [{ name: "code", label: "Código", type: "text", required: true, list: true }, { name: "name", label: "Partida", type: "text", required: true, list: true }, { name: "category", label: "Categoría", type: "select", options: CATEGORY, required: true, list: true, filter: true }, { name: "unit", label: "Unidad", type: "text", required: true, default: "ud", list: true },
      { name: "unit_cost", label: "Coste unitario", type: "money", list: true }, { name: "unit_price", label: "Precio unitario", type: "money", list: true }, { name: "tax_rate", label: "Impuesto (%)", type: "percent", help: "Confírmalo con tu asesoría: depende del tipo de obra." }, { name: "approved", label: "Aprobada", type: "bool", computed: true, list: true, filter: true },
      { name: "service_id", label: "Servicio", type: "relation", resource: "servicios" }, { name: "supplier_id", label: "Proveedor", type: "relation", resource: "proveedores" }, { name: "valid_until", label: "Válida hasta", type: "date" }, { name: "source", label: "Fuente del precio", type: "text" }, { name: "active", label: "Activa", type: "bool", default: "true" }, { name: "description", label: "Descripción", type: "textarea" }],
  },
  {
    slug: "servicios", table: "services", one: "servicio", many: "Servicios", title: "name", read: ["catalog:read"], write: "catalog:write", delete: "catalog:delete", search: ["name"], sort: { col: "name", asc: true }, empty: "No hay servicios. Añade los que preste la empresa y márcalos como verificados al confirmarlos.",
    fields: [{ name: "name", label: "Servicio", type: "text", required: true, list: true }, { name: "description", label: "Descripción", type: "textarea", list: true }, { name: "verified", label: "Verificado por la empresa", type: "bool", list: true, filter: true }, { name: "active", label: "Activo", type: "bool", default: "true", list: true }],
  },
  {
    slug: "plantillas-presupuesto", table: "quote_templates", one: "plantilla de presupuesto", many: "Plantillas de presupuesto", fem: true, title: "name", read: ["catalog:read"], write: "catalog:write", delete: "catalog:delete", search: ["name"], sort: { col: "name", asc: true }, empty: "No hay plantillas. Agrupa las partidas que repites en cada tipo de reforma.",
    fields: [{ name: "name", label: "Nombre", type: "text", required: true, list: true }, { name: "description", label: "Descripción", type: "textarea", list: true }, { name: "terms", label: "Condiciones", type: "textarea" }],
  },
  {
    slug: "obras", table: "works", one: "obra", many: "Obras", fem: true, title: "name", code: "code", read: ["works:read"], write: "works:write", delete: "works:delete", search: ["name", "code", "address", "city"], sort: { col: "created_at" }, empty: "No hay obras. Se crean desde un presupuesto aceptado o manualmente.",
    fields: [{ name: "code", label: "Código", type: "text", computed: true, list: true }, { name: "name", label: "Nombre", type: "text", required: true, list: true }, { name: "status", label: "Estado", type: "select", options: WORK_STATUS, required: true, default: "pendiente", list: true, filter: true }, { name: "customer_id", label: "Cliente", type: "relation", resource: "clientes", list: true },
      { name: "quote_id", label: "Presupuesto", type: "relation", resource: "presupuestos", computed: true }, { name: "manager_id", label: "Responsable", type: "user", list: true, filter: true }, { name: "crew_id", label: "Cuadrilla", type: "relation", resource: "cuadrillas" }, ...place,
      { name: "planned_start", label: "Inicio previsto", type: "date", section: "Plazos" }, { name: "planned_end", label: "Fin previsto", type: "date", list: true, section: "Plazos" }, { name: "actual_start", label: "Inicio real", type: "date", section: "Plazos" }, { name: "actual_end", label: "Fin real", type: "date", section: "Plazos" },
      { name: "progress", label: "Avance (%)", type: "percent", list: true, default: "0", section: "Plazos", help: "Si la obra tiene fases, se calcula a partir de ellas." }, { name: "contracted_amount", label: "Importe contratado (sin impuestos)", type: "money" }, { name: "notes", label: "Notas", type: "textarea" }],
  },
  {
    slug: "fases-obra", table: "work_phases", one: "fase de obra", many: "Fases de obra", fem: true, title: "name", read: ["works:read"], write: "works:write", delete: "works:write", search: ["name"], sort: { col: "planned_start", asc: true }, empty: "No hay fases. Añádelas para calcular el avance y ver el cronograma.",
    fields: [{ name: "work_id", label: "Obra", type: "relation", resource: "obras", required: true, list: true, filter: true, createOnly: true }, { name: "name", label: "Fase", type: "text", required: true, list: true }, { name: "position", label: "Orden", type: "int", required: true, default: "0" }, { name: "weight", label: "Peso en el avance", type: "number", required: true, default: "1" },
      { name: "planned_start", label: "Inicio previsto", type: "date", list: true }, { name: "planned_end", label: "Fin previsto", type: "date", list: true }, { name: "actual_start", label: "Inicio real", type: "date" }, { name: "actual_end", label: "Fin real", type: "date" }, { name: "progress", label: "Avance (%)", type: "percent", required: true, default: "0", list: true }, { name: "notes", label: "Notas", type: "textarea" }],
  },
  {
    slug: "tareas", table: "tasks", one: "tarea", many: "Tareas", fem: true, title: "title", read: ["tasks:read"], write: "tasks:write", delete: "tasks:delete", search: ["title", "description"], sort: { col: "due_date", asc: true }, empty: "No hay tareas pendientes.",
    fields: [{ name: "title", label: "Tarea", type: "text", required: true, list: true }, { name: "status", label: "Estado", type: "select", options: TASK_STATUS, required: true, default: "pendiente", list: true, filter: true }, { name: "priority", label: "Prioridad", type: "select", required: true, default: "media", options: { baja: "Baja", media: "Media", alta: "Alta" }, list: true, filter: true }, { name: "due_date", label: "Vence", type: "date", list: true },
      { name: "assignee_id", label: "Responsable", type: "user", list: true, filter: true }, { name: "work_id", label: "Obra", type: "relation", resource: "obras", list: true, filter: true }, { name: "phase_id", label: "Fase", type: "relation", resource: "fases-obra" }, { name: "lead_id", label: "Lead", type: "relation", resource: "leads" }, { name: "quote_id", label: "Presupuesto", type: "relation", resource: "presupuestos" },
      { name: "is_milestone", label: "Es un hito", type: "bool", filter: true }, { name: "description", label: "Descripción", type: "textarea" }],
  },
  {
    slug: "incidencias", table: "incidents", one: "incidencia", many: "Incidencias", fem: true, title: "title", read: ["works:read"], write: "works:write", delete: "works:delete", search: ["title", "description"], sort: { col: "created_at" }, empty: "No hay incidencias registradas.",
    fields: [{ name: "title", label: "Incidencia", type: "text", required: true, list: true }, { name: "work_id", label: "Obra", type: "relation", resource: "obras", required: true, list: true, filter: true }, { name: "severity", label: "Gravedad", type: "select", options: SEVERITY, required: true, default: "media", list: true, filter: true }, { name: "status", label: "Estado", type: "select", required: true, default: "abierta", list: true, filter: true, options: { abierta: "Abierta", en_curso: "En curso", resuelta: "Resuelta", descartada: "Descartada" } },
      { name: "assignee_id", label: "Responsable", type: "user", list: true, filter: true }, { name: "blocks_work", label: "Bloquea la obra", type: "bool" }, { name: "description", label: "Descripción", type: "textarea" }, { name: "resolution", label: "Resolución", type: "textarea", help: "Obligatoria para marcarla como resuelta." }, { name: "created_at", label: "Abierta el", type: "datetime", computed: true, list: true }],
  },
  {
    slug: "cuadrillas", table: "crews", one: "cuadrilla", many: "Cuadrillas", fem: true, title: "name", read: ["works:read"], write: "works:write", delete: "works:delete", search: ["name", "leader"], sort: { col: "name", asc: true }, empty: "No hay cuadrillas.",
    fields: [{ name: "name", label: "Nombre", type: "text", required: true, list: true }, { name: "leader", label: "Encargado", type: "text", list: true }, { name: "members", label: "Integrantes", type: "tags", list: true }, { name: "active", label: "Activa", type: "bool", default: "true", list: true }, { name: "notes", label: "Notas", type: "textarea" }],
  },
  {
    slug: "proveedores", table: "suppliers", one: "proveedor", many: "Proveedores", title: "name", read: ["purchases:read"], write: "purchases:write", delete: "purchases:delete", import: true, search: ["name", "tax_id", "email", "phone"], sort: { col: "name", asc: true }, empty: "No hay proveedores ni subcontratistas.",
    fields: [{ name: "name", label: "Nombre", type: "text", required: true, list: true }, { name: "tax_id", label: "NIF/CIF", type: "text", list: true }, { name: "contact_name", label: "Persona de contacto", type: "text" }, ...contact, { name: "address", label: "Dirección", type: "text" }, { name: "is_subcontractor", label: "Subcontratista", type: "bool", list: true, filter: true }, { name: "trades", label: "Oficios", type: "tags", list: true }, { name: "active", label: "Activo", type: "bool", default: "true" }, { name: "notes", label: "Notas", type: "textarea" }],
  },
  {
    slug: "tarifas", table: "supplier_rates", one: "tarifa", many: "Tarifas de proveedor", fem: true, title: "description", read: ["purchases:read"], write: "purchases:write", delete: "purchases:delete", search: ["description"], sort: { col: "created_at" }, empty: "No hay tarifas de proveedor.",
    fields: [{ name: "supplier_id", label: "Proveedor", type: "relation", resource: "proveedores", required: true, list: true, filter: true }, { name: "description", label: "Concepto", type: "text", required: true, list: true }, { name: "unit", label: "Unidad", type: "text", required: true, default: "ud", list: true }, { name: "unit_cost", label: "Coste unitario", type: "money", required: true, list: true }, { name: "material_id", label: "Material", type: "relation", resource: "materiales" }, { name: "price_item_id", label: "Partida", type: "relation", resource: "partidas" }, { name: "valid_from", label: "Desde", type: "date" }, { name: "valid_to", label: "Hasta", type: "date", list: true }, { name: "source", label: "Fuente", type: "text", required: true, list: true, help: "Oferta, catálogo o documento del que sale el importe." }],
  },
  {
    slug: "materiales", table: "materials", one: "material", many: "Inventario", title: "name", code: "code", read: ["purchases:read"], write: "purchases:write", delete: "purchases:delete", search: ["name", "code"], sort: { col: "name", asc: true }, empty: "No hay materiales.", intro: "Inventario básico, no contable. Las existencias solo cambian con movimientos o entregas de pedidos.",
    fields: [{ name: "code", label: "Código", type: "text", required: true, list: true }, { name: "name", label: "Material", type: "text", required: true, list: true }, { name: "unit", label: "Unidad", type: "text", required: true, default: "ud", list: true }, { name: "stock_qty", label: "Existencias", type: "number", computed: true, list: true }, { name: "min_stock", label: "Mínimo", type: "number", default: "0", required: true, list: true }, { name: "location", label: "Ubicación", type: "text", list: true }],
  },
  {
    slug: "movimientos", table: "stock_movements", one: "movimiento", many: "Movimientos de inventario", title: "reason", read: ["purchases:read"], write: "purchases:write", noEdit: true, search: ["reason"], sort: { col: "created_at" }, empty: "No hay movimientos.", intro: "Los movimientos no se editan ni se borran: se corrigen con otro de signo contrario.",
    fields: [{ name: "material_id", label: "Material", type: "relation", resource: "materiales", required: true, list: true, filter: true }, { name: "quantity", label: "Cantidad (negativa = salida)", type: "number", negative: true, required: true, list: true }, { name: "reason", label: "Motivo", type: "text", required: true, list: true }, { name: "work_id", label: "Obra", type: "relation", resource: "obras", list: true }, { name: "created_at", label: "Fecha", type: "datetime", computed: true, list: true }],
  },
  {
    slug: "necesidades", table: "material_requests", one: "necesidad", many: "Necesidades de material", fem: true, title: "description", read: ["purchases:read"], write: "purchases:write", delete: "purchases:delete", search: ["description"], sort: { col: "needed_by", asc: true }, empty: "No hay necesidades de material.",
    fields: [{ name: "work_id", label: "Obra", type: "relation", resource: "obras", required: true, list: true, filter: true }, { name: "description", label: "Concepto", type: "text", required: true, list: true }, { name: "material_id", label: "Material", type: "relation", resource: "materiales" }, { name: "quantity", label: "Cantidad", type: "number", required: true, list: true }, { name: "unit", label: "Unidad", type: "text", required: true, default: "ud", list: true }, { name: "needed_by", label: "Para el", type: "date", list: true }, { name: "status", label: "Estado", type: "select", required: true, default: "solicitado", list: true, filter: true, options: { solicitado: "Solicitado", aprobado: "Aprobado", pedido: "Pedido", entregado: "Entregado", cancelado: "Cancelado" } }, { name: "purchase_order_id", label: "Pedido", type: "relation", resource: "pedidos" }],
  },
  {
    slug: "pedidos", table: "purchase_orders", one: "pedido", many: "Pedidos de compra", title: "code", read: ["purchases:read"], write: "purchases:write", delete: "purchases:delete", search: ["code", "notes"], sort: { col: "created_at" }, empty: "No hay pedidos.",
    fields: [{ name: "code", label: "Código", type: "text", computed: true, list: true }, { name: "supplier_id", label: "Proveedor", type: "relation", resource: "proveedores", required: true, list: true, filter: true }, { name: "work_id", label: "Obra", type: "relation", resource: "obras", list: true, filter: true }, { name: "status", label: "Estado", type: "select", computed: true, list: true, filter: true, options: { borrador: "Borrador", pedido: "Pedido", recibido: "Recibido", cancelado: "Cancelado" } }, { name: "category", label: "Categoría de coste", type: "select", options: CATEGORY, required: true, default: "material" }, { name: "expected_date", label: "Entrega prevista", type: "date", list: true }, { name: "total", label: "Total sin impuestos", type: "money", computed: true, list: true }, { name: "notes", label: "Notas", type: "textarea" }],
  },
  {
    slug: "costes", table: "project_costs", one: "coste", many: "Costes de obra", title: "concept", read: ["costs:read"], write: "costs:write", delete: "costs:delete", search: ["concept", "source"], sort: { col: "cost_date" }, empty: "No hay costes registrados.", intro: "Estimado: previsto. Comprometido: pedido emitido. Real: gasto registrado con su fuente.",
    fields: [{ name: "work_id", label: "Obra", type: "relation", resource: "obras", required: true, list: true, filter: true }, { name: "kind", label: "Tipo", type: "select", required: true, default: "real", list: true, filter: true, options: { estimado: "Estimado", comprometido: "Comprometido", real: "Real" } }, { name: "category", label: "Categoría", type: "select", options: CATEGORY, required: true, list: true, filter: true }, { name: "concept", label: "Concepto", type: "text", required: true, list: true }, { name: "amount", label: "Importe sin impuestos", type: "money", negative: true, required: true, list: true }, { name: "cost_date", label: "Fecha", type: "date", required: true, list: true },
      { name: "source", label: "Fuente", type: "text", required: true, list: true, help: "Factura, albarán, parte de trabajo…" }, { name: "supplier_id", label: "Proveedor", type: "relation", resource: "proveedores" }, { name: "purchase_order_id", label: "Pedido", type: "relation", resource: "pedidos", help: "Descuenta este coste del comprometido pendiente." }, { name: "document_id", label: "Documento", type: "relation", resource: "documentos" }],
  },
  {
    slug: "facturas", table: "invoices_metadata", one: "factura", many: "Facturas (registro)", fem: true, title: "number", read: ["admin:read"], write: "admin:write", delete: "admin:delete", search: ["number", "notes"], sort: { col: "issue_date" }, empty: "No hay facturas registradas.", intro: "Registro de control de facturas emitidas en tu programa de facturación. Aquí no se emiten facturas fiscales ni se ordenan pagos.",
    fields: [{ name: "direction", label: "Sentido", type: "select", options: { emitida: "Emitida", recibida: "Recibida" }, required: true, list: true, filter: true }, { name: "number", label: "Número", type: "text", required: true, list: true }, { name: "customer_id", label: "Cliente", type: "relation", resource: "clientes", list: true }, { name: "supplier_id", label: "Proveedor", type: "relation", resource: "proveedores", list: true }, { name: "work_id", label: "Obra", type: "relation", resource: "obras", list: true, filter: true }, { name: "issue_date", label: "Emisión", type: "date", required: true, list: true }, { name: "due_date", label: "Vencimiento", type: "date", list: true },
      { name: "net_amount", label: "Base imponible", type: "money", required: true, negative: true }, { name: "tax_amount", label: "Impuestos", type: "money", required: true, negative: true }, { name: "total_amount", label: "Total", type: "money", computed: true, list: true }, { name: "paid_amount", label: "Cobrado o pagado", type: "money", default: "0", required: true, negative: true, list: true }, { name: "pending_amount", label: "Pendiente", type: "money", computed: true, list: true }, { name: "paid_at", label: "Fecha del cobro o pago", type: "date" }, { name: "source", label: "Fuente", type: "text", required: true, help: "Programa de facturación o documento de origen." }, { name: "document_id", label: "Documento", type: "relation", resource: "documentos" }, { name: "notes", label: "Notas", type: "textarea" }],
  },
  {
    slug: "documentos", table: "documents", one: "documento", many: "Documentos", title: "title", read: ["documents:read"], write: "documents:write", delete: "documents:delete", search: ["title", "notes"], sort: { col: "created_at" }, empty: "No hay documentos. Sube contratos, planos o partes de trabajo.",
    fields: [{ name: "title", label: "Título", type: "text", required: true, list: true }, { name: "kind", label: "Tipo", type: "select", options: DOC_KIND, required: true, default: "otro", list: true, filter: true }, { name: "tags", label: "Etiquetas", type: "tags", list: true }, { name: "work_id", label: "Obra", type: "relation", resource: "obras", list: true, filter: true }, { name: "customer_id", label: "Cliente", type: "relation", resource: "clientes" }, { name: "quote_id", label: "Presupuesto", type: "relation", resource: "presupuestos" }, { name: "lead_id", label: "Lead", type: "relation", resource: "leads" }, { name: "supplier_id", label: "Proveedor", type: "relation", resource: "proveedores" }, { name: "incident_id", label: "Incidencia", type: "relation", resource: "incidencias" }, { name: "phase_id", label: "Fase de obra", type: "relation", resource: "fases-obra" },
      { name: "expires_at", label: "Vencimiento", type: "date", list: true }, { name: "restricted", label: "Restringido", type: "bool", list: true, help: "Solo lo verán roles con acceso a documentos restringidos." }, { name: "notes", label: "Notas", type: "textarea" }, { name: "created_at", label: "Creado", type: "datetime", computed: true }],
  },
  {
    slug: "automatizaciones", table: "automation_rules", one: "regla", many: "Automatizaciones", fem: true, title: "name", read: ["automations:read"], write: "automations:write", delete: "automations:write", search: ["name"], sort: { col: "name", asc: true }, empty: "No hay reglas. Crea la primera: empezará desactivada hasta que alguien autorizado la apruebe.", intro: "Editar una regla la desactiva y exige volver a aprobarla. Un mismo registro no se repite durante los días indicados.",
    fields: [{ name: "name", label: "Nombre", type: "text", required: true, list: true }, { name: "trigger", label: "Cuándo", type: "select", options: TRIGGER, required: true, list: true, filter: true }, { name: "days", label: "Días", type: "int", required: true, default: "3", list: true }, { name: "action", label: "Acción", type: "select", options: ACTION, required: true, default: "crear_tarea", list: true, filter: true }, { name: "template_id", label: "Plantilla", type: "relation", resource: "plantillas", help: "Necesaria para mensajes." }, { name: "assignee_id", label: "Asignar tareas a", type: "user" }, { name: "frequency", label: "Frecuencia", type: "select", required: true, default: "diaria", options: { horaria: "Cada hora", diaria: "Diaria" } }, { name: "daily_limit", label: "Límite diario", type: "int", required: true, default: "20" }, { name: "enabled", label: "Activa", type: "bool", computed: true, list: true }, { name: "approved_at", label: "Aprobada", type: "datetime", computed: true, list: true }],
  },
  {
    slug: "trabajos", table: "scheduled_jobs", one: "ejecución", many: "Registro de ejecuciones", fem: true, title: "kind", read: ["automations:read"], write: "automations:write", noCreate: true, noEdit: true, search: ["kind", "last_error"], sort: { col: "created_at" }, empty: "Aún no se ha ejecutado ningún trabajo.",
    fields: [{ name: "kind", label: "Trabajo", type: "select", options: { evaluar_regla: "Evaluar regla", enviar_comunicacion: "Enviar comunicación", extraer_documento: "Extraer documento", caducar_presupuestos: "Caducar presupuestos", aplicar_retencion: "Aplicar retención" }, list: true, filter: true, computed: true }, { name: "rule_id", label: "Regla", type: "relation", resource: "automatizaciones", list: true, computed: true }, { name: "status", label: "Estado", type: "select", options: { pendiente: "Pendiente", ejecutando: "Ejecutando", completado: "Completado", fallido: "Fallido", cancelado: "Cancelado" }, list: true, filter: true, computed: true }, { name: "attempts", label: "Intentos", type: "int", list: true, computed: true }, { name: "last_error", label: "Último error", type: "text", list: true, computed: true }, { name: "created_at", label: "Creado", type: "datetime", list: true, computed: true }, { name: "finished_at", label: "Terminado", type: "datetime", list: true, computed: true }],
  },
  {
    slug: "fases", table: "pipeline_stages", one: "fase del embudo", many: "Fases del embudo", fem: true, title: "name", read: ["crm:read"], write: "settings:write", delete: "settings:write", search: ["name"], sort: { col: "position", asc: true }, empty: "Sin fases.",
    fields: [{ name: "key", label: "Clave", type: "text", required: true, createOnly: true }, { name: "name", label: "Nombre", type: "text", required: true, list: true }, { name: "position", label: "Orden", type: "int", required: true, list: true }, { name: "kind", label: "Tipo", type: "select", required: true, default: "abierta", options: { abierta: "Abierta", ganada: "Ganada", perdida: "Perdida" }, list: true }],
  },
  {
    slug: "zonas", table: "capture_zones", one: "zona de captación", many: "Zonas de captación", fem: true, title: "name", read: ["crm:read"], write: "settings:write", delete: "settings:write", search: ["name", "province"], sort: { col: "name", asc: true }, empty: "No hay zonas de captación.", intro: "Criterio interno para priorizar solicitudes. No implica que la empresa preste servicio en la zona.",
    fields: [{ name: "name", label: "Nombre", type: "text", required: true, list: true }, { name: "province", label: "Provincia", type: "text", required: true, list: true }, { name: "min_budget", label: "Importe mínimo", type: "money", required: true, list: true }, { name: "active", label: "Activa", type: "bool", default: "true", list: true }, { name: "confirmed", label: "Confirmada por la empresa", type: "bool", list: true }, { name: "notes", label: "Notas", type: "textarea" }],
  },
  {
    slug: "reglas", table: "scoring_rules", one: "regla de clasificación", many: "Reglas de clasificación", fem: true, title: "name", read: ["crm:read"], write: "settings:write", delete: "settings:write", search: ["name"], sort: { col: "name", asc: true }, empty: "Sin reglas: los leads no recibirán una clasificación sugerida.", intro: "50 puntos o más: prioritario. De 15 a 49: normal. Menos: baja prioridad. Con menos de la mitad de los datos: revisar.",
    fields: [{ name: "name", label: "Nombre", type: "text", required: true, list: true }, { name: "field", label: "Dato", type: "select", required: true, list: true, options: { zona: "Zona de captación", budget: "Presupuesto indicado", reform_type: "Tipo de reforma", urgency: "Urgencia", interest_level: "Interés", completitud: "Completitud (%)", channel: "Canal" } }, { name: "operator", label: "Condición", type: "select", required: true, list: true, options: { en_zona_con_minimo: "En zona y supera su mínimo", en_zona: "En zona", igual: "Es igual a", en_lista: "Está en la lista (separada por comas)", mayor_igual: "Mayor o igual que", menor_que: "Menor que" } }, { name: "value", label: "Valor", type: "text", list: true, help: "Clave interna, p. ej. alta, integral, 80." }, { name: "points", label: "Puntos", type: "int", negative: true, required: true, list: true }, { name: "active", label: "Activa", type: "bool", default: "true", list: true }],
  },
  {
    slug: "formularios", table: "lead_forms", one: "formulario", many: "Formularios de captación", title: "name", read: ["settings:write"], write: "settings:write", delete: "settings:write", search: ["name"], sort: { col: "name", asc: true }, empty: "No hay formularios públicos.",
    fields: [{ name: "name", label: "Nombre", type: "text", required: true, list: true }, { name: "privacy_text", label: "Texto de privacidad", type: "textarea", required: true, help: "Debe revisarlo la empresa: responsable, finalidad, base jurídica, conservación y derechos." }, { name: "active", label: "Activo", type: "bool", default: "true", list: true }],
  },
];

export const RESOURCES: Record<string, Resource> = Object.fromEntries(list.map((r) => [r.slug, r]));
export const byTable = (table: string) => list.find((r) => r.table === table);
export const label = (f: Field, v: unknown) => (f.options && typeof v === "string" ? (f.options[v] ?? v) : String(v ?? ""));
/** Título de una fila, usado en enlaces y selectores. */
export const rowTitle = (r: Resource, row: any) => [r.code && r.code !== r.title ? row[r.code] : null, row[r.title] || "(sin título)"].filter(Boolean).join(" · ");
