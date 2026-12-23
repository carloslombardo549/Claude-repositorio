# Modelo de datos

Fuente de verdad: `supabase/migrations`. Todas las tablas de negocio incluyen `id` (UUID), `organization_id` y fecha de creación; autor y fecha de cambio cuando procede.

## Cardinalidades principales

```mermaid
erDiagram
  organizations ||--o{ memberships : tiene
  profiles ||--o{ memberships : pertenece
  roles ||--o{ memberships : asigna
  pipeline_stages ||--o{ leads : clasifica
  customers |o--o{ leads : origina
  leads ||--o{ lead_activities : historial
  customers |o--o{ quotes : recibe
  leads |o--o{ quotes : genera
  quotes ||--|{ quote_versions : versiones
  quote_versions ||--o{ quote_lines : partidas
  quotes ||--o{ approval_events : decisiones
  quotes |o--o| works : "aceptado crea"
  works ||--o{ work_phases : fases
  work_phases ||--o{ work_phase_dependencies : dependencias
  works |o--o{ tasks : tareas
  works ||--o{ incidents : incidencias
  works ||--o{ project_costs : costes
  suppliers ||--o{ purchase_orders : pedidos
  purchase_orders ||--o{ purchase_order_lines : lineas
  purchase_orders |o--o{ project_costs : imputa
  documents ||--o{ document_versions : versiones
  document_versions ||--o{ document_chunks : fragmentos
  automation_rules ||--o{ scheduled_jobs : ejecuta
  chat_threads ||--o{ chat_messages : mensajes
  chat_threads |o--o{ action_requests : propuestas
```

## Relaciones

Cada relación es de muchos a uno, salvo `works.quote_id`, que es única: un presupuesto crea como mucho una obra. Todas incluyen además `organization_id`, y todas las tablas dependen de `organizations`.

| Tabla | Apunta a |
|---|---|
| `action_requests` | chat_threads (`thread_id`), memberships (`user_id`) |
| `appointments` | customers (`customer_id`), leads (`lead_id`), memberships (`owner_id`), works (`work_id`) |
| `approval_events` | quotes (`quote_id`) |
| `automation_hits` | automation_rules (`rule_id`) |
| `automation_rules` | memberships (`assignee_id`), message_templates (`template_id`) |
| `campaigns` | pipeline_stages (`filter_stage_id`) |
| `chat_messages` | chat_threads (`thread_id`) |
| `chat_threads` | memberships (`user_id`) |
| `communications` | campaigns (`campaign_id`), customers (`customer_id`), leads (`lead_id`), quotes (`quote_id`), works (`work_id`) |
| `document_chunks` | document_versions (`version_id`), documents (`document_id`) |
| `document_versions` | documents (`document_id`) |
| `documents` | customers (`customer_id`), document_versions (`current_version_id`), incidents (`incident_id`), leads (`lead_id`), quotes (`quote_id`), suppliers (`supplier_id`), work_phases (`phase_id`), works (`work_id`) |
| `incidents` | memberships (`assignee_id`), works (`work_id`) |
| `invitations` | roles (`role_id`) |
| `invoices_metadata` | customers (`customer_id`), documents (`document_id`), suppliers (`supplier_id`), works (`work_id`) |
| `lead_activities` | leads (`lead_id`) |
| `leads` | customers (`customer_id`), memberships (`owner_id`), pipeline_stages (`stage_id`) |
| `material_requests` | materials (`material_id`), purchase_orders (`purchase_order_id`), works (`work_id`) |
| `memberships` | profiles (`user_id`), roles (`role_id`) |
| `price_items` | services (`service_id`), suppliers (`supplier_id`) |
| `profiles` | users (`id`) |
| `project_costs` | documents (`document_id`), purchase_orders (`purchase_order_id`), suppliers (`supplier_id`), works (`work_id`) |
| `purchase_order_lines` | materials (`material_id`), purchase_orders (`purchase_order_id`) |
| `purchase_orders` | suppliers (`supplier_id`), works (`work_id`) |
| `quote_lines` | price_items (`price_item_id`), quote_versions (`version_id`) |
| `quote_template_lines` | price_items (`price_item_id`), quote_templates (`template_id`) |
| `quote_versions` | quotes (`quote_id`) |
| `quotes` | customers (`customer_id`), leads (`lead_id`), memberships (`owner_id`), quote_versions (`approved_version_id`), quote_versions (`current_version_id`) |
| `scheduled_jobs` | automation_rules (`rule_id`) |
| `stock_movements` | materials (`material_id`), purchase_orders (`purchase_order_id`), works (`work_id`) |
| `supplier_rates` | materials (`material_id`), price_items (`price_item_id`), suppliers (`supplier_id`) |
| `tasks` | leads (`lead_id`), memberships (`assignee_id`), quotes (`quote_id`), work_phases (`phase_id`), works (`work_id`) |
| `work_phase_dependencies` | work_phases (`depends_on_id`), work_phases (`phase_id`) |
| `work_phases` | works (`work_id`) |
| `works` | crews (`crew_id`), customers (`customer_id`), memberships (`manager_id`), quote_versions (`quote_version_id`), quotes (`quote_id`) |

## Índices

- Cada relación tiene un índice (`organization_id`, columna).
- **Unicidad:** código por organización en leads, presupuestos, obras, pedidos, partidas y materiales; versión por presupuesto y documento; número de factura emitida; clave de idempotencia en trabajos; identificador externo en webhooks; canal y dirección en bajas.
- **Deduplicación:** `leads` y `customers` por email y teléfono normalizados.
- **Trabajo diario** (parciales): próximas acciones de leads abiertos, tareas sin terminar por fecha y trabajos pendientes de la cola.
- **Búsqueda en documentos:** GIN sobre texto en español y HNSW sobre vectores.

## Reglas que aplica la base de datos

- Totales, impuestos, coste y margen de cada versión.
- Transiciones de presupuestos y pedidos; una versión validada no se edita.
- Costes comprometidos a partir de pedidos emitidos.
- Sin ciclos entre fases dependientes.
- Códigos correlativos por organización y año.
- Auditoría de solo inserción.
