-- Tablas de negocio. Dinero y cantidades: NUMERIC siempre.

create function app.norm_email(t text) returns text language sql immutable set search_path = '' as $$ select nullif(lower(trim(t)), '') $$;
-- Teléfono español: deja dígitos y quita el prefijo 34/0034.
create function app.norm_phone(t text) returns text language sql immutable set search_path = '' as $$
  select nullif(regexp_replace(regexp_replace(coalesce(t,''), '\D', '', 'g'), '^(00)?34(?=\d{9}$)', ''), '') $$;
grant execute on function app.norm_email(text), app.norm_phone(text) to authenticated, service_role;

-- ============ CRM ============
create table public.pipeline_stages (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations(id) on delete cascade,
  key text not null, name text not null check (length(trim(name)) > 0),
  position int not null default 0,
  kind text not null default 'abierta' check (kind in ('abierta','ganada','perdida')),
  created_by uuid, created_at timestamptz not null default now(), updated_at timestamptz not null default now(),
  unique (organization_id, id), unique (organization_id, key)
);
create table public.capture_zones (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations(id) on delete cascade,
  name text not null, province text not null,
  min_budget numeric(14,2) not null default 0 check (min_budget >= 0),
  active boolean not null default true,
  confirmed boolean not null default false,
  notes text,
  created_by uuid, created_at timestamptz not null default now(), updated_at timestamptz not null default now(),
  unique (organization_id, id)
);
create table public.scoring_rules (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations(id) on delete cascade,
  name text not null,
  field text not null check (field in ('zona','budget','reform_type','urgency','interest_level','completitud','channel')),
  operator text not null check (operator in ('en_zona_con_minimo','en_zona','igual','en_lista','mayor_igual','menor_que')),
  value text,
  points int not null check (points between -100 and 100),
  active boolean not null default true,
  created_by uuid, created_at timestamptz not null default now(), updated_at timestamptz not null default now(),
  unique (organization_id, id)
);
create table public.customers (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations(id) on delete cascade,
  name text not null check (length(trim(name)) > 0),
  kind text not null default 'particular' check (kind in ('particular','empresa','comunidad','administracion_publica')),
  tax_id text, email text, phone text, address text, city text, province text, postal_code text, notes text,
  email_norm text generated always as (app.norm_email(email)) stored,
  phone_norm text generated always as (app.norm_phone(phone)) stored,
  comm_consent boolean not null default false, comm_consent_at timestamptz, consent_source text,
  created_by uuid, created_at timestamptz not null default now(), updated_at timestamptz not null default now(),
  unique (organization_id, id)
);
create index customers_email_idx on public.customers(organization_id, email_norm);
create index customers_phone_idx on public.customers(organization_id, phone_norm);
create table public.leads (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations(id) on delete cascade,
  code text not null,
  customer_id uuid, stage_id uuid not null, owner_id uuid,
  name text not null check (length(trim(name)) > 0),
  email text, phone text,
  email_norm text generated always as (app.norm_email(email)) stored,
  phone_norm text generated always as (app.norm_phone(phone)) stored,
  channel text not null default 'manual' check (channel in ('formulario_web','telefono','email','whatsapp','recomendacion','portal','importacion','webhook','manual','otro')),
  province text, city text, address text, postal_code text,
  property_type text check (property_type in ('piso','casa','local','oficina','nave','comunidad','otro')),
  reform_type text check (reform_type in ('integral','cocina','bano','fachada','cubierta','instalaciones','obra_nueva','local_comercial','otro')),
  description text,
  budget numeric(14,2) check (budget >= 0),
  urgency text not null default 'desconocida' check (urgency in ('desconocida','baja','media','alta')),
  interest_level text not null default 'desconocido' check (interest_level in ('desconocido','bajo','medio','alto')),
  next_action text, next_action_at timestamptz,
  comm_consent boolean not null default false, comm_consent_at timestamptz, consent_source text,
  score int, score_label text check (score_label in ('prioritario','normal','baja_prioridad','revisar')), score_explanation jsonb not null default '[]',
  score_override text check (score_override in ('prioritario','normal','baja_prioridad','revisar')), score_override_reason text,
  first_response_at timestamptz, closed_at timestamptz, lost_reason text,
  source_ref text, anonymized_at timestamptz,
  created_by uuid, created_at timestamptz not null default now(), updated_at timestamptz not null default now(),
  unique (organization_id, id), unique (organization_id, code),
  check (score_override is null or length(trim(coalesce(score_override_reason,''))) > 0)
);
create index leads_email_idx on public.leads(organization_id, email_norm) where email_norm is not null;
create index leads_phone_idx on public.leads(organization_id, phone_norm) where phone_norm is not null;
create index leads_created_idx on public.leads(organization_id, created_at desc);
create index leads_next_idx on public.leads(organization_id, next_action_at) where closed_at is null;
create unique index leads_source_ref_idx on public.leads(organization_id, source_ref) where source_ref is not null;
create table public.lead_activities (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations(id) on delete cascade,
  lead_id uuid not null,
  kind text not null check (kind in ('nota','llamada','email','whatsapp','visita','cambio_estado','sistema')),
  summary text not null, outcome text,
  occurred_at timestamptz not null default now(),
  created_by uuid, created_at timestamptz not null default now(), updated_at timestamptz not null default now(),
  unique (organization_id, id)
);
create table public.lead_forms (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations(id) on delete cascade,
  name text not null,
  public_key text not null unique default encode(extensions.gen_random_bytes(16), 'hex'),
  privacy_text text not null, active boolean not null default true,
  created_by uuid, created_at timestamptz not null default now(), updated_at timestamptz not null default now(),
  unique (organization_id, id)
);
create table public.appointments (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations(id) on delete cascade,
  title text not null, kind text not null default 'visita' check (kind in ('visita','reunion','llamada','otro')),
  lead_id uuid, customer_id uuid, work_id uuid, owner_id uuid,
  starts_at timestamptz not null, ends_at timestamptz not null, location text, notes text,
  status text not null default 'programada' check (status in ('programada','realizada','cancelada','no_presentado')),
  created_by uuid, created_at timestamptz not null default now(), updated_at timestamptz not null default now(),
  unique (organization_id, id), check (ends_at > starts_at)
);
create index appointments_start_idx on public.appointments(organization_id, starts_at);
create table public.message_templates (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations(id) on delete cascade,
  name text not null, kind text not null default 'comunicacion' check (kind in ('comunicacion','informe')),
  channel text not null default 'email' check (channel in ('email','whatsapp')),
  subject text, body text not null,
  created_by uuid, created_at timestamptz not null default now(), updated_at timestamptz not null default now(),
  unique (organization_id, id)
);
create table public.campaigns (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations(id) on delete cascade,
  name text not null, channel text not null default 'email' check (channel in ('email','whatsapp')),
  subject text, body text not null,
  filter_stage_id uuid, filter_province text, filter_reform_type text, filter_idle_days int check (filter_idle_days >= 0),
  max_recipients int not null default 50 check (max_recipients between 1 and 1000),
  status text not null default 'borrador' check (status in ('borrador','aprobada','lanzada','cancelada')),
  approved_by uuid, approved_at timestamptz, launched_at timestamptz,
  created_by uuid, created_at timestamptz not null default now(), updated_at timestamptz not null default now(),
  unique (organization_id, id)
);
create table public.communications (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations(id) on delete cascade,
  lead_id uuid, customer_id uuid, work_id uuid, quote_id uuid, campaign_id uuid,
  channel text not null check (channel in ('email','whatsapp','telefono')),
  direction text not null default 'saliente' check (direction in ('saliente','entrante')),
  purpose text not null default 'respuesta' check (purpose in ('respuesta','operativa','comercial')),
  address text, subject text, body text not null default '',
  status text not null default 'borrador' check (status in ('borrador','en_cola','enviando','enviado','fallido','registrado','cancelado')),
  provider_message_id text, error text, sent_at timestamptz, approved_by uuid,
  created_by uuid, created_at timestamptz not null default now(), updated_at timestamptz not null default now(),
  unique (organization_id, id)
);
create index communications_created_idx on public.communications(organization_id, created_at desc);
create unique index communications_provider_idx on public.communications(organization_id, channel, provider_message_id) where provider_message_id is not null;
create table public.communication_optouts (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations(id) on delete cascade,
  channel text not null check (channel in ('email','whatsapp')),
  address_norm text not null, reason text,
  created_by uuid, created_at timestamptz not null default now(), updated_at timestamptz not null default now(),
  unique (organization_id, id), unique (organization_id, channel, address_norm)
);

-- ============ Catálogo y presupuestos ============
create table public.services (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations(id) on delete cascade,
  name text not null, description text, active boolean not null default true,
  verified boolean not null default false,
  created_by uuid, created_at timestamptz not null default now(), updated_at timestamptz not null default now(),
  unique (organization_id, id)
);
create table public.suppliers (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations(id) on delete cascade,
  name text not null check (length(trim(name)) > 0), tax_id text, contact_name text, email text, phone text, address text,
  is_subcontractor boolean not null default false, trades text[] not null default '{}', notes text,
  active boolean not null default true,
  created_by uuid, created_at timestamptz not null default now(), updated_at timestamptz not null default now(),
  unique (organization_id, id)
);
create table public.price_items (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations(id) on delete cascade,
  code text not null, name text not null, description text,
  category text not null check (category in ('mano_obra','material','subcontrata','maquinaria','otros')),
  unit text not null default 'ud',
  unit_cost numeric(14,4) check (unit_cost >= 0),
  unit_price numeric(14,4) check (unit_price >= 0),
  tax_rate numeric(5,2) check (tax_rate between 0 and 100),
  service_id uuid, supplier_id uuid, valid_until date, source text,
  approved boolean not null default false, approved_by uuid, approved_at timestamptz,
  active boolean not null default true,
  created_by uuid, created_at timestamptz not null default now(), updated_at timestamptz not null default now(),
  unique (organization_id, id), unique (organization_id, code),
  check (not approved or unit_price is not null)
);
create table public.quote_templates (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations(id) on delete cascade,
  name text not null, description text, terms text,
  created_by uuid, created_at timestamptz not null default now(), updated_at timestamptz not null default now(),
  unique (organization_id, id)
);
create table public.quote_template_lines (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations(id) on delete cascade,
  template_id uuid not null, price_item_id uuid,
  position int not null default 0, chapter text, description text not null, unit text not null default 'ud',
  category text not null default 'otros' check (category in ('mano_obra','material','subcontrata','maquinaria','otros')),
  created_by uuid, created_at timestamptz not null default now(), updated_at timestamptz not null default now(),
  unique (organization_id, id)
);
create table public.quotes (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations(id) on delete cascade,
  code text not null, title text not null check (length(trim(title)) > 0),
  customer_id uuid, lead_id uuid, owner_id uuid,
  site_address text,
  status text not null default 'borrador' check (status in ('borrador','pendiente_validacion','validado','enviado','aceptado','rechazado','caducado')),
  current_version_id uuid, approved_version_id uuid,
  sent_at timestamptz, decided_at timestamptz, decision_reason text,
  created_by uuid, created_at timestamptz not null default now(), updated_at timestamptz not null default now(),
  unique (organization_id, id), unique (organization_id, code)
);
create index quotes_status_idx on public.quotes(organization_id, status, created_at desc);
create table public.quote_versions (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations(id) on delete cascade,
  quote_id uuid not null, version int not null,
  terms text, notes text, valid_until date,
  discount_pct numeric(5,2) not null default 0 check (discount_pct between 0 and 100),
  subtotal numeric(14,2) not null default 0, discount_amount numeric(14,2) not null default 0,
  tax_base numeric(14,2) not null default 0, tax_total numeric(14,2) not null default 0, total numeric(14,2) not null default 0,
  cost_total numeric(14,2) not null default 0, margin_amount numeric(14,2) not null default 0,
  margin_pct numeric(7,2), tax_breakdown jsonb not null default '[]', missing jsonb not null default '[]',
  locked_at timestamptz,
  created_by uuid, created_at timestamptz not null default now(), updated_at timestamptz not null default now(),
  unique (organization_id, id), unique (quote_id, version)
);
create table public.quote_lines (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations(id) on delete cascade,
  version_id uuid not null, price_item_id uuid,
  position int not null default 0, chapter text,
  category text not null default 'otros' check (category in ('mano_obra','material','subcontrata','maquinaria','otros')),
  description text not null check (length(trim(description)) > 0), unit text not null default 'ud',
  -- NULL = dato ausente. Se muestra como pendiente y bloquea la validación; nunca se rellena solo.
  quantity numeric(14,3) check (quantity >= 0),
  unit_cost numeric(14,4) check (unit_cost >= 0),
  unit_price numeric(14,4) check (unit_price >= 0),
  discount_pct numeric(5,2) not null default 0 check (discount_pct between 0 and 100),
  tax_rate numeric(5,2) check (tax_rate between 0 and 100),
  net numeric(14,2) generated always as (round(coalesce(quantity,0)*coalesce(unit_price,0)*(1-discount_pct/100), 2)) stored,
  cost numeric(14,2) generated always as (round(coalesce(quantity,0)*coalesce(unit_cost,0), 2)) stored,
  created_by uuid, created_at timestamptz not null default now(), updated_at timestamptz not null default now(),
  unique (organization_id, id)
);
create table public.approval_events (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations(id) on delete cascade,
  quote_id uuid not null, version_id uuid,
  from_status text not null, to_status text not null, comment text, total numeric(14,2),
  created_by uuid, created_at timestamptz not null default now(), updated_at timestamptz not null default now(),
  unique (organization_id, id)
);

-- ============ Obras ============
create table public.crews (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations(id) on delete cascade,
  name text not null, leader text, members text[] not null default '{}', notes text, active boolean not null default true,
  created_by uuid, created_at timestamptz not null default now(), updated_at timestamptz not null default now(),
  unique (organization_id, id)
);
create table public.works (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations(id) on delete cascade,
  code text not null, name text not null check (length(trim(name)) > 0),
  customer_id uuid, quote_id uuid, quote_version_id uuid, manager_id uuid, crew_id uuid,
  status text not null default 'pendiente' check (status in ('pendiente','activa','pausada','finalizada')),
  address text, city text, province text,
  planned_start date, planned_end date, actual_start date, actual_end date,
  progress numeric(5,2) not null default 0 check (progress between 0 and 100),
  contracted_amount numeric(14,2) check (contracted_amount >= 0),
  notes text,
  created_by uuid, created_at timestamptz not null default now(), updated_at timestamptz not null default now(),
  unique (organization_id, id), unique (organization_id, code), unique (organization_id, quote_id),
  check (planned_end >= planned_start), check (actual_end >= actual_start)
);
create index works_status_idx on public.works(organization_id, status);
create table public.work_phases (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations(id) on delete cascade,
  work_id uuid not null, name text not null, position int not null default 0,
  weight numeric(6,2) not null default 1 check (weight > 0),
  planned_start date, planned_end date, actual_start date, actual_end date,
  progress numeric(5,2) not null default 0 check (progress between 0 and 100), notes text,
  created_by uuid, created_at timestamptz not null default now(), updated_at timestamptz not null default now(),
  unique (organization_id, id), check (planned_end >= planned_start), check (actual_end >= actual_start)
);
create table public.work_phase_dependencies (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations(id) on delete cascade,
  phase_id uuid not null, depends_on_id uuid not null,
  created_by uuid, created_at timestamptz not null default now(), updated_at timestamptz not null default now(),
  unique (organization_id, id), unique (phase_id, depends_on_id), check (phase_id <> depends_on_id)
);
create table public.tasks (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations(id) on delete cascade,
  title text not null check (length(trim(title)) > 0), description text,
  work_id uuid, phase_id uuid, lead_id uuid, quote_id uuid, assignee_id uuid,
  due_date date, status text not null default 'pendiente' check (status in ('pendiente','en_curso','bloqueada','hecha','cancelada')),
  priority text not null default 'media' check (priority in ('baja','media','alta')),
  is_milestone boolean not null default false, completed_at timestamptz,
  source text not null default 'manual' check (source in ('manual','automatizacion','asistente')),
  created_by uuid, created_at timestamptz not null default now(), updated_at timestamptz not null default now(),
  unique (organization_id, id)
);
create index tasks_due_idx on public.tasks(organization_id, due_date) where status not in ('hecha','cancelada');
create table public.incidents (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations(id) on delete cascade,
  work_id uuid not null, title text not null, description text,
  severity text not null default 'media' check (severity in ('baja','media','alta','critica')),
  status text not null default 'abierta' check (status in ('abierta','en_curso','resuelta','descartada')),
  assignee_id uuid, blocks_work boolean not null default false, resolution text, resolved_at timestamptz,
  created_by uuid, created_at timestamptz not null default now(), updated_at timestamptz not null default now(),
  unique (organization_id, id),
  check (status <> 'resuelta' or length(trim(coalesce(resolution,''))) > 0)
);

-- ============ Compras y costes ============
create table public.materials (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations(id) on delete cascade,
  code text not null, name text not null, unit text not null default 'ud',
  stock_qty numeric(14,3) not null default 0, min_stock numeric(14,3) not null default 0 check (min_stock >= 0), location text,
  created_by uuid, created_at timestamptz not null default now(), updated_at timestamptz not null default now(),
  unique (organization_id, id), unique (organization_id, code)
);
create table public.stock_movements (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations(id) on delete cascade,
  material_id uuid not null, work_id uuid, purchase_order_id uuid,
  quantity numeric(14,3) not null check (quantity <> 0), reason text not null,
  created_by uuid, created_at timestamptz not null default now(), updated_at timestamptz not null default now(),
  unique (organization_id, id)
);
create table public.supplier_rates (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations(id) on delete cascade,
  supplier_id uuid not null, material_id uuid, price_item_id uuid,
  description text not null, unit text not null default 'ud',
  unit_cost numeric(14,4) not null check (unit_cost >= 0), valid_from date, valid_to date, source text not null,
  created_by uuid, created_at timestamptz not null default now(), updated_at timestamptz not null default now(),
  unique (organization_id, id), check (valid_to >= valid_from)
);
create table public.material_requests (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations(id) on delete cascade,
  work_id uuid not null, material_id uuid, description text not null,
  quantity numeric(14,3) not null check (quantity > 0), unit text not null default 'ud', needed_by date,
  status text not null default 'solicitado' check (status in ('solicitado','aprobado','pedido','entregado','cancelado')),
  purchase_order_id uuid,
  created_by uuid, created_at timestamptz not null default now(), updated_at timestamptz not null default now(),
  unique (organization_id, id)
);
create table public.purchase_orders (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations(id) on delete cascade,
  code text not null, supplier_id uuid not null, work_id uuid,
  status text not null default 'borrador' check (status in ('borrador','pedido','recibido','cancelado')),
  order_date date, expected_date date, received_at timestamptz, notes text,
  category text not null default 'material' check (category in ('mano_obra','material','subcontrata','maquinaria','otros')),
  total numeric(14,2) not null default 0,
  created_by uuid, created_at timestamptz not null default now(), updated_at timestamptz not null default now(),
  unique (organization_id, id), unique (organization_id, code)
);
create table public.purchase_order_lines (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations(id) on delete cascade,
  purchase_order_id uuid not null, material_id uuid, description text not null, unit text not null default 'ud',
  quantity numeric(14,3) not null check (quantity > 0), unit_cost numeric(14,4) not null check (unit_cost >= 0),
  amount numeric(14,2) generated always as (round(quantity*unit_cost, 2)) stored,
  created_by uuid, created_at timestamptz not null default now(), updated_at timestamptz not null default now(),
  unique (organization_id, id)
);
create table public.project_costs (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations(id) on delete cascade,
  work_id uuid not null,
  kind text not null check (kind in ('estimado','comprometido','real')),
  category text not null check (category in ('mano_obra','material','subcontrata','maquinaria','otros')),
  concept text not null, amount numeric(14,2) not null, cost_date date not null default current_date,
  source text not null check (length(trim(source)) > 0),
  supplier_id uuid, purchase_order_id uuid, document_id uuid,
  created_by uuid, created_at timestamptz not null default now(), updated_at timestamptz not null default now(),
  unique (organization_id, id)
);
create index project_costs_work_kind_idx on public.project_costs(organization_id, work_id, kind);
create unique index project_costs_po_idx on public.project_costs(purchase_order_id) where kind = 'comprometido';

-- ============ Administración y documentos ============
-- Registro de control, NO emisión fiscal de facturas.
create table public.invoices_metadata (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations(id) on delete cascade,
  direction text not null check (direction in ('emitida','recibida')),
  number text not null, customer_id uuid, supplier_id uuid, work_id uuid, document_id uuid,
  issue_date date not null, due_date date,
  net_amount numeric(14,2) not null, tax_amount numeric(14,2) not null default 0,
  total_amount numeric(14,2) generated always as (net_amount + tax_amount) stored,
  paid_amount numeric(14,2) not null default 0, paid_at date,
  pending_amount numeric(14,2) generated always as (net_amount + tax_amount - paid_amount) stored,
  source text not null check (length(trim(source)) > 0), notes text,
  created_by uuid, created_at timestamptz not null default now(), updated_at timestamptz not null default now(),
  unique (organization_id, id)
);
create index invoices_due_idx on public.invoices_metadata(organization_id, due_date);
create unique index invoices_out_number_idx on public.invoices_metadata(organization_id, number) where direction = 'emitida';
create table public.documents (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations(id) on delete cascade,
  title text not null,
  kind text not null default 'otro' check (kind in ('contrato','presupuesto','factura','plano','parte_trabajo','informe','foto','evidencia','otro')),
  tags text[] not null default '{}', restricted boolean not null default false,
  customer_id uuid, lead_id uuid, work_id uuid, quote_id uuid, supplier_id uuid, incident_id uuid, phase_id uuid,
  expires_at date, notes text, current_version_id uuid,
  created_by uuid, created_at timestamptz not null default now(), updated_at timestamptz not null default now(),
  unique (organization_id, id)
);
create table public.document_versions (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations(id) on delete cascade,
  document_id uuid not null, version int not null,
  storage_path text not null unique, filename text not null, mime text not null,
  size_bytes bigint not null check (size_bytes > 0), sha256 text not null,
  extraction_status text not null default 'pendiente' check (extraction_status in ('pendiente','completada','sin_texto','fallida')),
  extraction_error text, page_count int, extracted_fields jsonb,
  created_by uuid, created_at timestamptz not null default now(), updated_at timestamptz not null default now(),
  unique (organization_id, id), unique (document_id, version)
);
create table public.document_chunks (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations(id) on delete cascade,
  document_id uuid not null, version_id uuid not null, page int, position int not null, content text not null,
  tsv tsvector generated always as (to_tsvector('spanish'::regconfig, content)) stored,
  embedding extensions.vector(1024),
  created_at timestamptz not null default now(), updated_at timestamptz not null default now(),
  unique (organization_id, id)
);
create index document_chunks_tsv_idx on public.document_chunks using gin(tsv);
create index document_chunks_emb_idx on public.document_chunks using hnsw (embedding extensions.vector_cosine_ops);

-- ============ Automatización, integraciones, asistente ============
create table public.automation_rules (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations(id) on delete cascade,
  name text not null,
  trigger text not null check (trigger in ('lead_sin_respuesta','presupuesto_sin_respuesta','presupuesto_por_caducar','tarea_vencida','factura_por_vencer','documento_por_vencer','obra_retrasada')),
  days int not null default 3 check (days between 0 and 365),
  action text not null check (action in ('crear_tarea','borrador_mensaje','enviar_mensaje')),
  template_id uuid, assignee_id uuid,
  frequency text not null default 'diaria' check (frequency in ('horaria','diaria')),
  daily_limit int not null default 20 check (daily_limit between 1 and 500),
  enabled boolean not null default false,
  approved_by uuid, approved_at timestamptz, last_run_at timestamptz,
  created_by uuid, created_at timestamptz not null default now(), updated_at timestamptz not null default now(),
  unique (organization_id, id)
);
create table public.scheduled_jobs (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations(id) on delete cascade,
  kind text not null check (kind in ('evaluar_regla','enviar_comunicacion','extraer_documento','caducar_presupuestos','aplicar_retencion')),
  payload jsonb not null default '{}', rule_id uuid,
  idempotency_key text not null,
  status text not null default 'pendiente' check (status in ('pendiente','ejecutando','completado','fallido','cancelado')),
  run_at timestamptz not null default now(), attempts int not null default 0, max_attempts int not null default 5,
  locked_at timestamptz, finished_at timestamptz, last_error text, result jsonb,
  created_by uuid, created_at timestamptz not null default now(), updated_at timestamptz not null default now(),
  unique (organization_id, id), unique (organization_id, idempotency_key)
);
create index scheduled_jobs_due_idx on public.scheduled_jobs(run_at) where status in ('pendiente','ejecutando');
create table public.automation_hits (
  organization_id uuid not null references public.organizations(id) on delete cascade,
  rule_id uuid not null, entity_id uuid not null, bucket date not null,
  created_at timestamptz not null default now(),
  primary key (rule_id, entity_id, bucket)
);
create table public.integration_connections (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations(id) on delete cascade,
  provider text not null check (provider in ('email','whatsapp','calendario','almacenamiento','facturacion','n8n')),
  enabled boolean not null default false,
  last_checked_at timestamptz, last_ok boolean, last_error text,
  created_by uuid, created_at timestamptz not null default now(), updated_at timestamptz not null default now(),
  unique (organization_id, id), unique (organization_id, provider)
);
create table public.webhook_events (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid references public.organizations(id) on delete cascade,
  provider text not null, external_id text not null, outcome text, created_at timestamptz not null default now(),
  unique (provider, external_id)
);
create table public.chat_threads (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations(id) on delete cascade,
  user_id uuid not null default auth.uid(), title text not null default 'Conversación nueva',
  busy_until timestamptz, -- evita dos respuestas simultáneas en el mismo hilo
  created_at timestamptz not null default now(), updated_at timestamptz not null default now(),
  unique (organization_id, id)
);
create table public.chat_messages (
  id bigint generated always as identity primary key,
  organization_id uuid not null references public.organizations(id) on delete cascade,
  thread_id uuid not null, role text not null check (role in ('user','assistant')),
  -- Bloques exactos de la API (incluidos tool_use/tool_result): se reenvían sin modificar.
  content jsonb not null, display_text text, refs jsonb not null default '[]', model text, usage jsonb,
  created_at timestamptz not null default now()
);
create table public.action_requests (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations(id) on delete cascade,
  user_id uuid not null, thread_id uuid,
  kind text not null check (kind in ('crear_mensaje','enviar_mensaje','crear_presupuesto','crear_tarea','crear_automatizacion')),
  payload jsonb not null, summary text not null, recipient text, consequences text not null,
  status text not null default 'propuesta' check (status in ('propuesta','ejecutando','ejecutada','fallida','rechazada','caducada')),
  expires_at timestamptz not null default now() + interval '24 hours',
  decided_by uuid, decided_at timestamptz, result jsonb, error text,
  created_at timestamptz not null default now(), updated_at timestamptz not null default now(),
  unique (organization_id, id)
);

-- ============ Claves foráneas compuestas ============
do $$
declare r record;
begin
  for r in select * from (values
    ('leads','customer_id','customers','set null'), ('leads','stage_id','pipeline_stages','restrict'), ('leads','owner_id','memberships','set null'),
    ('lead_activities','lead_id','leads','cascade'),
    ('appointments','lead_id','leads','cascade'), ('appointments','customer_id','customers','cascade'), ('appointments','work_id','works','cascade'), ('appointments','owner_id','memberships','set null'),
    ('campaigns','filter_stage_id','pipeline_stages','set null'),
    ('communications','lead_id','leads','cascade'), ('communications','customer_id','customers','cascade'), ('communications','work_id','works','set null'), ('communications','quote_id','quotes','set null'), ('communications','campaign_id','campaigns','set null'),
    ('price_items','service_id','services','set null'), ('price_items','supplier_id','suppliers','set null'),
    ('quote_template_lines','template_id','quote_templates','cascade'), ('quote_template_lines','price_item_id','price_items','set null'),
    ('quotes','customer_id','customers','restrict'), ('quotes','lead_id','leads','set null'), ('quotes','owner_id','memberships','set null'),
    ('quote_versions','quote_id','quotes','cascade'),
    ('quote_lines','version_id','quote_versions','cascade'), ('quote_lines','price_item_id','price_items','set null'),
    ('approval_events','quote_id','quotes','cascade'),
    ('works','customer_id','customers','restrict'), ('works','quote_id','quotes','restrict'), ('works','quote_version_id','quote_versions','restrict'), ('works','manager_id','memberships','set null'), ('works','crew_id','crews','set null'),
    ('work_phases','work_id','works','cascade'),
    ('work_phase_dependencies','phase_id','work_phases','cascade'), ('work_phase_dependencies','depends_on_id','work_phases','cascade'),
    ('tasks','work_id','works','cascade'), ('tasks','phase_id','work_phases','set null'), ('tasks','lead_id','leads','cascade'), ('tasks','quote_id','quotes','cascade'), ('tasks','assignee_id','memberships','set null'),
    ('incidents','work_id','works','cascade'), ('incidents','assignee_id','memberships','set null'),
    ('stock_movements','material_id','materials','restrict'), ('stock_movements','work_id','works','set null'), ('stock_movements','purchase_order_id','purchase_orders','set null'),
    ('supplier_rates','supplier_id','suppliers','cascade'), ('supplier_rates','material_id','materials','set null'), ('supplier_rates','price_item_id','price_items','set null'),
    ('material_requests','work_id','works','cascade'), ('material_requests','material_id','materials','set null'), ('material_requests','purchase_order_id','purchase_orders','set null'),
    ('purchase_orders','supplier_id','suppliers','restrict'), ('purchase_orders','work_id','works','restrict'),
    ('purchase_order_lines','purchase_order_id','purchase_orders','cascade'), ('purchase_order_lines','material_id','materials','set null'),
    ('project_costs','work_id','works','restrict'), ('project_costs','supplier_id','suppliers','set null'), ('project_costs','purchase_order_id','purchase_orders','restrict'), ('project_costs','document_id','documents','set null'),
    ('invoices_metadata','customer_id','customers','restrict'), ('invoices_metadata','supplier_id','suppliers','restrict'), ('invoices_metadata','work_id','works','restrict'), ('invoices_metadata','document_id','documents','set null'),
    ('documents','customer_id','customers','set null'), ('documents','lead_id','leads','set null'), ('documents','work_id','works','set null'), ('documents','quote_id','quotes','set null'), ('documents','supplier_id','suppliers','set null'), ('documents','incident_id','incidents','set null'), ('documents','phase_id','work_phases','set null'),
    ('document_versions','document_id','documents','cascade'),
    ('document_chunks','document_id','documents','cascade'), ('document_chunks','version_id','document_versions','cascade'),
    ('automation_rules','template_id','message_templates','set null'), ('automation_rules','assignee_id','memberships','set null'),
    ('scheduled_jobs','rule_id','automation_rules','cascade'), ('automation_hits','rule_id','automation_rules','cascade'),
    ('chat_threads','user_id','memberships','cascade'), ('chat_messages','thread_id','chat_threads','cascade'),
    ('action_requests','user_id','memberships','cascade'), ('action_requests','thread_id','chat_threads','set null')
  ) v(t,c,ref,d) loop call app.fk(r.t, r.c, r.ref, r.d); end loop;
end $$;
alter table public.quotes
  add constraint quotes_current_version_id_fk foreign key (organization_id, current_version_id) references public.quote_versions(organization_id, id) on delete set null (current_version_id),
  add constraint quotes_approved_version_id_fk foreign key (organization_id, approved_version_id) references public.quote_versions(organization_id, id) on delete set null (approved_version_id);
alter table public.documents
  add constraint documents_current_version_id_fk foreign key (organization_id, current_version_id) references public.document_versions(organization_id, id) on delete set null (current_version_id);

-- ============ RLS ============
do $$
declare r record;
  crm text[] := '{crm:read}'; cust text[] := '{crm:read,quotes:read,works:read,admin:read}';
begin
  for r in select * from (values
    -- tabla, permisos de lectura (cualquiera), escritura, borrado, ¿auditar?
    ('pipeline_stages', crm, 'settings:write','settings:write', true), ('capture_zones', crm, 'settings:write','settings:write', true),
    ('scoring_rules', crm, 'settings:write','settings:write', true), ('lead_forms', '{settings:write}', 'settings:write','settings:write', true),
    ('customers', cust, 'crm:write','crm:delete', true), ('leads', crm, 'crm:write','crm:delete', true),
    ('lead_activities', crm, 'crm:write','crm:delete', false), ('appointments', '{crm:read,works:read}', 'tasks:write','tasks:write', true),
    ('message_templates', '{crm:read,automations:read}', 'crm:write','crm:delete', true), ('campaigns', crm, 'crm:write','crm:delete', true),
    ('communications', crm, 'crm:write','crm:delete', true), ('communication_optouts', crm, 'crm:write', null, true),
    ('services', '{catalog:read}', 'catalog:write','catalog:delete', true), ('price_items', '{catalog:read}', 'catalog:write','catalog:delete', true),
    ('quote_templates', '{catalog:read}', 'catalog:write','catalog:delete', true), ('quote_template_lines', '{catalog:read}', 'catalog:write','catalog:write', false),
    ('quotes', '{quotes:read}', 'quotes:write','quotes:delete', true), ('quote_versions', '{quotes:read}', 'quotes:write', null, true),
    ('quote_lines', '{quotes:read}', 'quotes:write','quotes:write', false), ('approval_events', '{quotes:read}', null, null, true),
    ('crews', '{works:read}', 'works:write','works:delete', true), ('works', '{works:read}', 'works:write','works:delete', true),
    ('work_phases', '{works:read}', 'works:write','works:write', true), ('work_phase_dependencies', '{works:read}', 'works:write','works:write', false),
    ('tasks', '{tasks:read}', 'tasks:write','tasks:delete', true), ('incidents', '{works:read}', 'works:write','works:delete', true),
    ('suppliers', '{purchases:read}', 'purchases:write','purchases:delete', true), ('supplier_rates', '{purchases:read}', 'purchases:write','purchases:delete', true),
    ('materials', '{purchases:read}', 'purchases:write','purchases:delete', true), ('stock_movements', '{purchases:read}', 'purchases:write', null, true),
    ('material_requests', '{purchases:read}', 'purchases:write','purchases:delete', true), ('purchase_orders', '{purchases:read}', 'purchases:write','purchases:delete', true),
    ('purchase_order_lines', '{purchases:read}', 'purchases:write','purchases:write', false),
    ('project_costs', '{costs:read}', 'costs:write','costs:delete', true), ('invoices_metadata', '{admin:read}', 'admin:write','admin:delete', true),
    ('documents', '{documents:read}', 'documents:write','documents:delete', true), ('document_versions', '{documents:read}', null, null, true),
    ('document_chunks', '{documents:read}', null, null, false),
    ('automation_rules', '{automations:read}', 'automations:write','automations:write', true), ('scheduled_jobs', '{automations:read}', null, null, false),
    ('integration_connections', '{settings:write,automations:read,crm:read}', 'settings:write', null, true)
  ) v(t, rp, wp, dp, au) loop call app.secure(r.t, r.rp, r.wp, r.dp, r.au); end loop;
end $$;

-- Documentos restringidos: exigen permiso adicional; versiones y fragmentos heredan la visibilidad del documento.
create policy documents_restricted on public.documents as restrictive for all to authenticated
  using (not restricted or organization_id in (select app.orgs_with('documents:restricted')))
  with check (not restricted or organization_id in (select app.orgs_with('documents:restricted')));
create policy document_versions_parent on public.document_versions as restrictive for select to authenticated
  using (exists (select 1 from public.documents d where d.id = document_id));
create policy document_chunks_parent on public.document_chunks as restrictive for select to authenticated
  using (exists (select 1 from public.documents d where d.id = document_id));

-- Conversaciones: privadas del usuario, incluso frente a administradores.
do $$ declare t text; begin
  foreach t in array array['chat_threads','chat_messages','action_requests','automation_hits','webhook_events'] loop
    execute format('alter table public.%I enable row level security', t);
    execute format('revoke all on public.%I from anon, authenticated', t);
    execute format('grant all on public.%I to service_role', t);
  end loop; end $$;
grant select, insert, delete on public.chat_threads to authenticated;
grant update (title, updated_at) on public.chat_threads to authenticated;
create policy threads_own on public.chat_threads for all to authenticated
  using (user_id = auth.uid() and organization_id in (select app.orgs_with('assistant:use')))
  with check (user_id = auth.uid() and organization_id in (select app.orgs_with('assistant:use')));
grant select on public.chat_messages, public.action_requests to authenticated;
create policy messages_own on public.chat_messages for select to authenticated using (exists (select 1 from public.chat_threads t where t.id = thread_id));
create policy actions_own on public.action_requests for select to authenticated using (user_id = auth.uid() and organization_id in (select app.my_orgs()));
create trigger z_audit after insert or update on public.action_requests for each row execute function app.audit_row();

-- ============ Columnas que solo cambian mediante funciones ============
revoke insert, update on public.quotes from authenticated;
grant insert (organization_id, title, customer_id, lead_id, owner_id, site_address), update (title, customer_id, lead_id, owner_id, site_address) on public.quotes to authenticated;
revoke insert, update on public.quote_versions from authenticated;
grant update (terms, notes, valid_until, discount_pct) on public.quote_versions to authenticated;
revoke insert, update on public.communications from authenticated;
grant insert (organization_id, lead_id, customer_id, work_id, quote_id, channel, direction, purpose, address, subject, body, status),
  update (lead_id, customer_id, work_id, quote_id, purpose, address, subject, body, status) on public.communications to authenticated;
revoke insert, update on public.campaigns from authenticated;
grant insert (organization_id, name, channel, subject, body, filter_stage_id, filter_province, filter_reform_type, filter_idle_days, max_recipients),
  update (name, channel, subject, body, filter_stage_id, filter_province, filter_reform_type, filter_idle_days, max_recipients) on public.campaigns to authenticated;
revoke insert, update on public.automation_rules from authenticated;
grant insert (organization_id, name, trigger, days, action, template_id, assignee_id, frequency, daily_limit),
  update (name, trigger, days, action, template_id, assignee_id, frequency, daily_limit) on public.automation_rules to authenticated;
revoke insert, update on public.price_items from authenticated;
grant insert (organization_id, code, name, description, category, unit, unit_cost, unit_price, tax_rate, service_id, supplier_id, valid_until, source, active),
  update (code, name, description, category, unit, unit_cost, unit_price, tax_rate, service_id, supplier_id, valid_until, source, active) on public.price_items to authenticated;
revoke insert, update on public.purchase_orders from authenticated;
grant insert (organization_id, supplier_id, work_id, expected_date, notes, category), update (supplier_id, work_id, expected_date, notes, category) on public.purchase_orders to authenticated;
revoke update on public.stock_movements from authenticated;
revoke insert, update on public.materials from authenticated;
grant insert (organization_id, code, name, unit, min_stock, location), update (code, name, unit, min_stock, location) on public.materials to authenticated;
revoke insert, update on public.leads from authenticated;
-- El alta va por create_lead (deduplicación); anonymized_at y code los gestiona la base de datos.
grant update (customer_id, stage_id, owner_id, name, email, phone, channel, province, city, address, postal_code, property_type, reform_type, description, budget,
  urgency, interest_level, next_action, next_action_at, comm_consent, comm_consent_at, consent_source, score, score_label, score_explanation, score_override, score_override_reason, lost_reason)
  on public.leads to authenticated;
revoke insert, update on public.documents from authenticated;
grant insert (organization_id, title, kind, tags, restricted, customer_id, lead_id, work_id, quote_id, supplier_id, incident_id, phase_id, expires_at, notes),
  update (title, kind, tags, restricted, customer_id, lead_id, work_id, quote_id, supplier_id, incident_id, phase_id, expires_at, notes) on public.documents to authenticated;
revoke insert, update on public.integration_connections from authenticated;
grant insert (organization_id, provider, enabled), update (enabled) on public.integration_connections to authenticated;
