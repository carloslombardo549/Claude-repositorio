-- Núcleo: organizaciones, usuarios, roles, permisos, auditoría y utilidades.
create extension if not exists pg_trgm with schema extensions;
create extension if not exists unaccent with schema extensions;
create extension if not exists vector with schema extensions;
create extension if not exists pgcrypto with schema extensions;

-- Esquema privado: PostgREST no lo expone.
create schema if not exists app;
revoke all on schema app from public;
grant usage on schema app to authenticated, service_role;

-- Supabase concede todo por defecto en public; partimos de cero y concedemos tabla a tabla.
alter default privileges in schema public revoke all on tables from anon, authenticated;
alter default privileges in schema public revoke all on sequences from anon, authenticated;
-- EXECUTE para PUBLIC es un privilegio global: solo se retira sin «in schema».
alter default privileges revoke execute on functions from public;
alter default privileges in schema public revoke execute on functions from anon, authenticated;

create table public.organizations (
  id uuid primary key default gen_random_uuid(),
  name text not null check (length(trim(name)) between 1 and 200),
  legal_name text,
  tax_id text,
  registered_activities text[] not null default '{}',
  address text, city text, province text, postal_code text,
  phone text, email text, website text,
  brand_color text not null default '#1d4b52' check (brand_color ~ '^#[0-9a-fA-F]{6}$'),
  logo_path text,
  currency text not null default 'EUR' check (currency = 'EUR'),
  timezone text not null default 'Europe/Madrid',
  quote_terms text,
  quote_validity_days int not null default 30 check (quote_validity_days between 1 and 365),
  delay_tolerance_pct numeric(5,2) not null default 10 check (delay_tolerance_pct between 0 and 100),
  cost_tolerance_pct numeric(5,2) not null default 5 check (cost_tolerance_pct between 0 and 100),
  retention_months int check (retention_months between 1 and 240),
  daily_message_limit int not null default 50 check (daily_message_limit between 0 and 5000),
  is_demo boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  full_name text not null default '',
  email text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table public.roles (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations(id) on delete cascade,
  key text not null check (key ~ '^[a-z0-9_]{2,40}$'),
  name text not null,
  permissions text[] not null default '{}',
  is_system boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (organization_id, key),
  unique (organization_id, id)
);

create table public.memberships (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations(id) on delete cascade,
  user_id uuid not null references public.profiles(id) on delete cascade,
  role_id uuid not null,
  status text not null default 'activo' check (status in ('activo','revocado')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (organization_id, user_id),
  foreign key (organization_id, role_id) references public.roles(organization_id, id)
);
create index memberships_user_idx on public.memberships(user_id) where status = 'activo';

create table public.invitations (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations(id) on delete cascade,
  email text not null check (email = lower(trim(email)) and email like '%_@_%'),
  role_id uuid not null,
  token_hash text not null unique,
  expires_at timestamptz not null,
  accepted_at timestamptz,
  revoked_at timestamptz,
  created_by uuid,
  created_at timestamptz not null default now(),
  foreign key (organization_id, role_id) references public.roles(organization_id, id) on delete cascade
);
create index invitations_org_idx on public.invitations(organization_id, created_at desc);

create table public.audit_events (
  id bigint generated always as identity primary key,
  organization_id uuid not null references public.organizations(id) on delete restrict,
  user_id uuid,
  action text not null,
  entity text not null,
  entity_id text,
  metadata jsonb not null default '{}',
  created_at timestamptz not null default now()
);
create index audit_events_org_idx on public.audit_events(organization_id, created_at desc);
create index audit_events_entity_idx on public.audit_events(organization_id, entity, entity_id);

create table public.counters (
  organization_id uuid not null references public.organizations(id) on delete cascade,
  kind text not null, year int not null, value int not null default 0,
  primary key (organization_id, kind, year)
);

create table public.rate_limits (
  key text not null, window_start timestamptz not null, hits int not null default 1,
  primary key (key, window_start)
);

-- ---------- Funciones de autorización ----------
-- Organizaciones donde el usuario actual tiene CUALQUIERA de los permisos indicados.
create function app.orgs_with(variadic perms text[]) returns setof uuid
language sql stable security definer set search_path = '' as $$
  select m.organization_id from public.memberships m
  join public.roles r on r.id = m.role_id
  where m.user_id = auth.uid() and m.status = 'activo'
    and (r.permissions && perms or '*' = any(r.permissions));
$$;
create function app.my_orgs() returns setof uuid
language sql stable security definer set search_path = '' as $$
  select organization_id from public.memberships where user_id = auth.uid() and status = 'activo';
$$;
create function app.has_perm(org uuid, perm text) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.memberships m join public.roles r on r.id = m.role_id
    where m.user_id = auth.uid() and m.organization_id = org and m.status = 'activo'
      and (perm = any(r.permissions) or '*' = any(r.permissions)));
$$;
-- service_role (tareas del servidor) pasa; el resto necesita el permiso.
create function app.require_perm(org uuid, perm text) returns void
language plpgsql stable security definer set search_path = '' as $$
begin
  if coalesce(auth.role(), '') = 'service_role' then return; end if;
  if org is null or not app.has_perm(org, perm) then
    raise exception 'No tienes permiso para esta operación (%)', perm using errcode = '42501';
  end if;
end $$;
grant execute on function app.orgs_with(text[]), app.my_orgs(), app.has_perm(uuid,text), app.require_perm(uuid,text) to authenticated, service_role;

create function app.audit(org uuid, act text, ent text, ent_id text, meta jsonb default '{}') returns void
language sql security definer set search_path = '' as $$
  insert into public.audit_events(organization_id, user_id, action, entity, entity_id, metadata)
  values (org, auth.uid(), act, ent, ent_id, coalesce(meta, '{}'));
$$;

-- El servidor registra eventos (p. ej. herramientas del asistente) en nombre del usuario actual.
create function public.log_event(p_org uuid, p_action text, p_entity text, p_entity_id text, p_metadata jsonb)
returns void language plpgsql security definer set search_path = '' as $$
begin
  if coalesce(auth.role(),'') <> 'service_role' and p_org not in (select app.my_orgs()) then
    raise exception 'Sin acceso' using errcode = '42501';
  end if;
  -- El prefijo impide que un cliente suplante eventos generados por la base de datos.
  perform app.audit(p_org, 'app.' || left(p_action, 80), left(p_entity, 80), left(p_entity_id, 80), p_metadata);
end $$;

create function app.block_change() returns trigger language plpgsql as $$
begin raise exception 'El registro de auditoría es inmutable' using errcode = '42501'; end $$;
create trigger audit_no_change before update or delete on public.audit_events for each row execute function app.block_change();
create trigger audit_no_truncate before truncate on public.audit_events for each statement execute function app.block_change();

-- ---------- Triggers comunes ----------
create function app.touch() returns trigger language plpgsql set search_path = '' as $$
begin
  if tg_op = 'INSERT' then
    -- El autor lo decide el servidor, no el cliente.
    if to_jsonb(new) ? 'created_by' and auth.uid() is not null then
      new := jsonb_populate_record(new, jsonb_build_object('created_by', auth.uid()));
    end if;
  else
    new := jsonb_populate_record(new, jsonb_build_object('updated_at', now()));
    if to_jsonb(new) ? 'organization_id' and (to_jsonb(new)->>'organization_id') is distinct from (to_jsonb(old)->>'organization_id') then
      raise exception 'No se puede mover un registro de organización' using errcode = '42501';
    end if;
  end if;
  return new;
end $$;

-- Auditoría automática: guarda QUÉ campos cambiaron, no los valores (salvo estado), para no replicar datos personales.
create function app.audit_row() returns trigger language plpgsql security definer set search_path = '' as $$
declare n jsonb; o jsonb; meta jsonb := '{}'; r jsonb;
begin
  if tg_op <> 'DELETE' then n := to_jsonb(new); end if;
  if tg_op <> 'INSERT' then o := to_jsonb(old); end if;
  r := coalesce(n, o);
  if tg_op = 'UPDATE' then
    select jsonb_build_object('campos', coalesce(jsonb_agg(k), '[]')) into meta
      from jsonb_object_keys(n) k where n->k is distinct from o->k and k <> 'updated_at';
    if meta->'campos' = '[]'::jsonb then return null; end if;
    if n->'status' is distinct from o->'status' then
      meta := meta || jsonb_build_object('estado_anterior', o->'status', 'estado_nuevo', n->'status');
    end if;
  end if;
  -- Borrado en cascada de la propia organización: ya no hay a quién referenciar.
  perform app.audit(case when tg_table_name = 'organizations' then (r->>'id')::uuid else (r->>'organization_id')::uuid end,
    lower(tg_op), tg_table_name, r->>'id', meta);
  return null;
end $$;

create function app.next_code(org uuid, k text, prefix text) returns text
language plpgsql security definer set search_path = '' as $$
declare v int; y int := extract(year from now() at time zone 'Europe/Madrid');
begin
  insert into public.counters as c values (org, k, y, 1)
    on conflict (organization_id, kind, year) do update set value = c.value + 1 returning value into v;
  return prefix || '-' || y || '-' || lpad(v::text, 4, '0');
end $$;
create function app.set_code() returns trigger language plpgsql security definer set search_path = '' as $$
begin new.code := app.next_code(new.organization_id, tg_argv[0], tg_argv[0]); return new; end $$;

-- FK compuesta (organization_id, columna): impide referenciar registros de otra organización aunque se conozca su ID.
create procedure app.fk(t text, col text, ref text, on_del text default 'restrict')
language plpgsql set search_path = '' as $$
declare refcol text := case when ref = 'memberships' then 'user_id' else 'id' end;
begin
  execute format('alter table public.%I add constraint %I foreign key (organization_id, %I) references public.%I (organization_id, %I) on delete %s',
    t, t || '_' || col || '_fk', col, ref, refcol, case when on_del = 'set null' then format('set null (%I)', col) else on_del end);
  execute format('create index %I on public.%I (organization_id, %I)', t || '_' || col || '_idx', t, col);
end $$;

-- Alta estándar de tabla: RLS + políticas por permiso + triggers + grants.
create procedure app.secure(t text, read_perms text[], write_perm text, delete_perm text, audited boolean default true)
language plpgsql set search_path = '' as $$
begin
  execute format('alter table public.%I enable row level security', t);
  execute format('revoke all on public.%I from anon, authenticated', t);
  execute format('grant all on public.%I to service_role', t);
  execute format('grant select on public.%I to authenticated', t);
  execute format('create policy %I on public.%I for select to authenticated using (organization_id in (select app.orgs_with(variadic %L::text[])))', t||'_sel', t, read_perms);
  if write_perm is not null then
    execute format('grant insert, update on public.%I to authenticated', t);
    execute format('create policy %I on public.%I for insert to authenticated with check (organization_id in (select app.orgs_with(%L)))', t||'_ins', t, write_perm);
    execute format('create policy %I on public.%I for update to authenticated using (organization_id in (select app.orgs_with(%L))) with check (organization_id in (select app.orgs_with(%L)))', t||'_upd', t, write_perm, write_perm);
  end if;
  if delete_perm is not null then
    execute format('grant delete on public.%I to authenticated', t);
    execute format('create policy %I on public.%I for delete to authenticated using (organization_id in (select app.orgs_with(%L)))', t||'_del', t, delete_perm);
  end if;
  execute format('create trigger %I before insert or update on public.%I for each row execute function app.touch()', 'a_touch', t);
  if audited then
    execute format('create trigger %I after insert or update or delete on public.%I for each row execute function app.audit_row()', 'z_audit', t);
  end if;
end $$;

-- ---------- RLS del núcleo ----------
alter table public.organizations enable row level security;
revoke all on public.organizations from anon, authenticated;
grant all on public.organizations to service_role;
grant select on public.organizations to authenticated;
grant update (name, legal_name, tax_id, registered_activities, address, city, province, postal_code, phone, email, website,
  brand_color, logo_path, quote_terms, quote_validity_days, delay_tolerance_pct, cost_tolerance_pct, retention_months, daily_message_limit)
  on public.organizations to authenticated;
create policy organizations_sel on public.organizations for select to authenticated using (id in (select app.my_orgs()));
create policy organizations_upd on public.organizations for update to authenticated
  using (id in (select app.orgs_with('settings:write'))) with check (id in (select app.orgs_with('settings:write')));
create trigger a_touch before update on public.organizations for each row execute function app.touch();
create trigger z_audit after update on public.organizations for each row execute function app.audit_row();

alter table public.profiles enable row level security;
revoke all on public.profiles from anon, authenticated;
grant all on public.profiles to service_role;
grant select on public.profiles to authenticated;
grant update (full_name) on public.profiles to authenticated;
create policy profiles_sel on public.profiles for select to authenticated using (
  id = auth.uid() or id in (select user_id from public.memberships where organization_id in (select app.my_orgs())));
create policy profiles_upd on public.profiles for update to authenticated using (id = auth.uid()) with check (id = auth.uid());

-- Los roles solo los edita quien ya tiene todos los permisos: evita escaladas.
call app.secure('roles', array['users:read'], '*', '*');
drop policy roles_sel on public.roles;
create policy roles_sel on public.roles for select to authenticated using (organization_id in (select app.my_orgs()));

-- Las altas, cambios de rol y revocaciones van por funciones; no hay escritura directa.
call app.secure('memberships', array['users:read'], null, null);
drop policy memberships_sel on public.memberships;
create policy memberships_sel on public.memberships for select to authenticated using (organization_id in (select app.my_orgs()));

alter table public.invitations enable row level security;
revoke all on public.invitations from anon, authenticated;
grant all on public.invitations to service_role;
grant select (id, organization_id, email, role_id, expires_at, accepted_at, revoked_at, created_by, created_at) on public.invitations to authenticated;
create policy invitations_sel on public.invitations for select to authenticated using (organization_id in (select app.orgs_with('users:write')));
create trigger z_audit after insert or update or delete on public.invitations for each row execute function app.audit_row();

alter table public.audit_events enable row level security;
revoke all on public.audit_events from anon, authenticated, service_role;
grant select on public.audit_events to authenticated, service_role;
create policy audit_sel on public.audit_events for select to authenticated using (organization_id in (select app.orgs_with('audit:read')));

alter table public.counters enable row level security;
alter table public.rate_limits enable row level security;
revoke all on public.counters, public.rate_limits from anon, authenticated;
grant all on public.rate_limits, public.counters to service_role;

-- ---------- Usuarios ----------
create function app.on_auth_user() returns trigger language plpgsql security definer set search_path = '' as $$
begin
  insert into public.profiles(id, full_name, email)
  values (new.id, coalesce(new.raw_user_meta_data->>'full_name', ''), new.email)
  on conflict (id) do update set email = excluded.email;
  return new;
end $$;
create trigger on_auth_user after insert or update of email on auth.users for each row execute function app.on_auth_user();

-- ¿El usuario actual puede otorgar este rol? Solo permisos que él mismo posee.
create function app.can_grant_role(org uuid, r uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.roles t where t.id = r and t.organization_id = org and (
    app.has_perm(org, '*') or not exists (select 1 from unnest(t.permissions) p where not app.has_perm(org, p))));
$$;

create function public.create_invitation(p_org uuid, p_email text, p_role uuid, p_token_hash text) returns uuid
language plpgsql security definer set search_path = '' as $$
declare v uuid; e text := lower(trim(p_email));
begin
  perform app.require_perm(p_org, 'users:write');
  if coalesce(auth.role(),'') <> 'service_role' and not app.can_grant_role(p_org, p_role) then
    raise exception 'No puedes otorgar un rol con más permisos que el tuyo' using errcode = '42501';
  end if;
  if exists (select 1 from public.memberships m join public.profiles p on p.id = m.user_id
             where m.organization_id = p_org and lower(p.email) = e and m.status = 'activo') then
    raise exception 'Esa persona ya es miembro de la organización' using errcode = 'P0001';
  end if;
  update public.invitations set revoked_at = now()
    where organization_id = p_org and email = e and accepted_at is null and revoked_at is null;
  insert into public.invitations(organization_id, email, role_id, token_hash, expires_at, created_by)
    values (p_org, e, p_role, p_token_hash, now() + interval '7 days', auth.uid()) returning id into v;
  return v;
end $$;

create function public.revoke_invitation(p_id uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare o uuid;
begin
  select organization_id into o from public.invitations where id = p_id;
  perform app.require_perm(o, 'users:write');
  update public.invitations set revoked_at = now() where id = p_id and accepted_at is null and revoked_at is null;
end $$;

-- Solo servidor: el usuario ya se ha creado o ha iniciado sesión con el email invitado.
create function public.accept_invitation(p_token_hash text, p_user uuid) returns uuid
language plpgsql security definer set search_path = '' as $$
declare i public.invitations; e text;
begin
  select * into i from public.invitations where token_hash = p_token_hash for update;
  if i.id is null or i.accepted_at is not null or i.revoked_at is not null or i.expires_at < now() then
    raise exception 'La invitación no es válida o ha caducado';
  end if;
  select lower(email) into e from auth.users where id = p_user;
  if e is distinct from i.email then raise exception 'La invitación es para otra dirección de correo'; end if;
  insert into public.memberships(organization_id, user_id, role_id) values (i.organization_id, p_user, i.role_id)
    on conflict (organization_id, user_id) do update set role_id = excluded.role_id, status = 'activo';
  update public.invitations set accepted_at = now() where id = i.id;
  return i.organization_id;
end $$;

create function public.set_member(p_membership uuid, p_role uuid, p_status text) returns void
language plpgsql security definer set search_path = '' as $$
declare m public.memberships;
begin
  select * into m from public.memberships where id = p_membership;
  perform app.require_perm(m.organization_id, 'users:write');
  -- Serializa los cambios por organización para que dos peticiones no dejen la empresa sin administrador.
  perform 1 from public.organizations where id = m.organization_id for update;
  if coalesce(auth.role(),'') <> 'service_role'
     and (not app.can_grant_role(m.organization_id, m.role_id) or not app.can_grant_role(m.organization_id, coalesce(p_role, m.role_id))) then
    raise exception 'No puedes gestionar un rol con más permisos que el tuyo' using errcode = '42501';
  end if;
  update public.memberships set role_id = coalesce(p_role, role_id), status = coalesce(p_status, status) where id = p_membership;
  if not exists (select 1 from public.memberships x join public.roles r on r.id = x.role_id
                 where x.organization_id = m.organization_id and x.status = 'activo' and '*' = any(r.permissions)) then
    raise exception 'La organización debe conservar al menos un administrador activo';
  end if;
end $$;

create function public.rate_limit_hit(p_key text, p_max int, p_window_seconds int) returns boolean
language plpgsql security definer set search_path = '' as $$
declare w timestamptz := to_timestamp(floor(extract(epoch from now()) / p_window_seconds) * p_window_seconds); h int;
begin
  insert into public.rate_limits as r values (p_key, w, 1)
    on conflict (key, window_start) do update set hits = r.hits + 1 returning hits into h;
  if random() < 0.01 then delete from public.rate_limits where window_start < now() - interval '2 days'; end if;
  return h <= p_max;
end $$;

grant execute on function public.log_event(uuid,text,text,text,jsonb), public.create_invitation(uuid,text,uuid,text),
  public.revoke_invitation(uuid), public.set_member(uuid,uuid,text) to authenticated, service_role;
grant execute on function public.accept_invitation(text,uuid), public.rate_limit_hit(text,int,int) to service_role;
