-- Lógica transaccional. Los triggers de protección comprueban current_user: 'authenticated' es escritura directa
-- por la API; dentro de una función SECURITY DEFINER es el propietario.

create trigger set_code before insert on public.leads for each row execute function app.set_code('L');
create trigger set_code before insert on public.quotes for each row execute function app.set_code('P');
create trigger set_code before insert on public.works for each row execute function app.set_code('O');
create trigger set_code before insert on public.purchase_orders for each row execute function app.set_code('PC');

-- ============ CRM ============
create function public.create_lead(p_org uuid, p_data jsonb, p_on_duplicate text default 'avisar') returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  e text := app.norm_email(p_data->>'email'); p text := app.norm_phone(p_data->>'phone');
  dup public.leads; l public.leads; st uuid; ref text := nullif(p_data->>'source_ref','');
begin
  perform app.require_perm(p_org, 'crm:write');
  if p_on_duplicate not in ('avisar','crear','actividad') then raise exception 'Opción de duplicado no válida'; end if;
  -- Serializa altas simultáneas de la misma persona.
  if e is not null then perform pg_advisory_xact_lock(hashtextextended(p_org::text || e, 1)); end if;
  if p is not null then perform pg_advisory_xact_lock(hashtextextended(p_org::text || p, 2)); end if;
  if ref is not null then
    select * into dup from public.leads where organization_id = p_org and source_ref = ref;
    if dup.id is not null then return jsonb_build_object('id', dup.id, 'code', dup.code, 'created', false, 'duplicate', true); end if;
  end if;
  if p_on_duplicate <> 'crear' then
    select * into dup from public.leads where organization_id = p_org and closed_at is null and anonymized_at is null
      and ((e is not null and email_norm = e) or (p is not null and phone_norm = p)) order by created_at desc limit 1;
    if dup.id is not null then
      if p_on_duplicate = 'actividad' then
        insert into public.lead_activities(organization_id, lead_id, kind, summary, outcome)
          values (p_org, dup.id, 'sistema', 'Nueva solicitud recibida del mismo contacto', left(p_data->>'description', 4000));
      end if;
      return jsonb_build_object('id', dup.id, 'code', dup.code, 'name', dup.name, 'created', false, 'duplicate', true);
    end if;
  end if;
  st := nullif(p_data->>'stage_id','')::uuid;
  if st is null then
    select id into st from public.pipeline_stages where organization_id = p_org and kind = 'abierta' order by position limit 1;
  end if;
  if st is null then raise exception 'Configura al menos una fase abierta en el embudo'; end if;
  insert into public.leads(organization_id, stage_id, customer_id, owner_id, name, email, phone, channel, province, city, address, postal_code,
      property_type, reform_type, description, budget, urgency, interest_level, next_action, next_action_at,
      comm_consent, comm_consent_at, consent_source, source_ref, created_by)
  values (p_org, st, nullif(p_data->>'customer_id','')::uuid, nullif(p_data->>'owner_id','')::uuid, trim(p_data->>'name'),
      nullif(trim(p_data->>'email'),''), nullif(trim(p_data->>'phone'),''), coalesce(nullif(p_data->>'channel',''),'manual'),
      nullif(p_data->>'province',''), nullif(p_data->>'city',''), nullif(p_data->>'address',''), nullif(p_data->>'postal_code',''),
      nullif(p_data->>'property_type',''), nullif(p_data->>'reform_type',''), nullif(p_data->>'description',''),
      nullif(p_data->>'budget','')::numeric, coalesce(nullif(p_data->>'urgency',''),'desconocida'), coalesce(nullif(p_data->>'interest_level',''),'desconocido'),
      nullif(p_data->>'next_action',''), nullif(p_data->>'next_action_at','')::timestamptz,
      coalesce((p_data->>'comm_consent')::boolean, false),
      case when coalesce((p_data->>'comm_consent')::boolean, false) then now() end, nullif(p_data->>'consent_source',''), ref, auth.uid())
  returning * into l;
  insert into public.lead_activities(organization_id, lead_id, kind, summary, created_by)
    values (p_org, l.id, 'sistema', 'Solicitud creada por el canal «' || l.channel || '»', auth.uid());
  return jsonb_build_object('id', l.id, 'code', l.code, 'created', true, 'duplicate', false);
end $$;

create function app.lead_guard() returns trigger language plpgsql security definer set search_path = '' as $$
declare k text; n text; o text;
begin
  if new.stage_id is distinct from old.stage_id then
    select kind, name into k, n from public.pipeline_stages where id = new.stage_id;
    select name into o from public.pipeline_stages where id = old.stage_id;
    if k = 'perdida' and length(trim(coalesce(new.lost_reason,''))) = 0 then
      raise exception 'Indica el motivo de pérdida antes de cerrar la oportunidad';
    end if;
    new.closed_at := case when k = 'abierta' then null else now() end;
    if k <> 'perdida' then new.lost_reason := null; end if;
    insert into public.lead_activities(organization_id, lead_id, kind, summary, outcome, created_by)
      values (new.organization_id, new.id, 'cambio_estado', o || ' → ' || n, new.lost_reason, auth.uid());
  end if;
  if new.comm_consent and not old.comm_consent then new.comm_consent_at := now();
  elsif not new.comm_consent then new.comm_consent_at := null; end if;
  return new;
end $$;
create trigger b_guard before update on public.leads for each row execute function app.lead_guard();

create function app.first_response() returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if tg_table_name = 'lead_activities' then
    if new.kind in ('llamada','email','whatsapp','visita') then
      update public.leads set first_response_at = new.occurred_at where id = new.lead_id and (first_response_at is null or first_response_at > new.occurred_at) and new.occurred_at >= created_at - interval '1 day';
    end if;
  elsif new.lead_id is not null and new.direction = 'saliente' and new.status in ('enviado','registrado')
        and (tg_op = 'INSERT' or old.status is distinct from new.status) then
    update public.leads set first_response_at = coalesce(first_response_at, now()) where id = new.lead_id;
    insert into public.lead_activities(organization_id, lead_id, kind, summary, created_by)
      values (new.organization_id, new.lead_id, case new.channel when 'telefono' then 'llamada' else new.channel end,
        coalesce(new.subject, left(new.body, 140), 'Comunicación'), coalesce(auth.uid(), new.approved_by, new.created_by));
  end if;
  return null;
end $$;
create trigger c_first_response after insert on public.lead_activities for each row execute function app.first_response();
create trigger c_first_response after insert or update on public.communications for each row execute function app.first_response();

create function public.anonymize_lead(p_lead uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare l public.leads;
begin
  select * into l from public.leads where id = p_lead;
  perform app.require_perm(l.organization_id, 'crm:delete');
  update public.leads set name = 'Contacto anonimizado', email = null, phone = null, address = null, postal_code = null, description = null,
    next_action = null, comm_consent = false, consent_source = null, source_ref = null, anonymized_at = now() where id = p_lead;
  update public.communications set address = null, subject = null, body = '[eliminado]' where lead_id = p_lead;
  update public.lead_activities set summary = '[eliminado]', outcome = null where lead_id = p_lead and kind <> 'cambio_estado';
  update public.appointments set notes = null, location = null, title = 'Cita anonimizada' where lead_id = p_lead;
end $$;

-- ============ Comunicaciones ============
create function app.comm_guard() returns trigger language plpgsql set search_path = '' as $$
begin
  if current_user = 'authenticated' then
    if tg_op = 'UPDATE' and old.status not in ('borrador','fallido') then
      raise exception 'Una comunicación en cola, enviada o registrada no se puede modificar';
    end if;
    if new.status not in ('borrador','registrado','cancelado') then
      raise exception 'El envío solo se realiza mediante la acción de envío';
    end if;
  end if;
  return new;
end $$;
create trigger b_guard before insert or update on public.communications for each row execute function app.comm_guard();

-- Única puerta de salida: valida permiso, bajas, consentimiento y límite diario antes de encolar.
create function public.queue_communication(p_id uuid) returns uuid
language plpgsql security definer set search_path = '' as $$
declare c public.communications; a text; consent boolean; sent int; lim int; v_quote public.quotes; j uuid;
begin
  select * into c from public.communications where id = p_id for update;
  perform app.require_perm(c.organization_id, 'crm:send');
  if c.direction <> 'saliente' or c.channel not in ('email','whatsapp') then raise exception 'Este canal no admite envío desde la aplicación'; end if;
  if c.status not in ('borrador','fallido') then raise exception 'La comunicación no está en borrador'; end if;
  if not exists (select 1 from public.integration_connections i where i.organization_id = c.organization_id and i.provider = c.channel and i.enabled) then
    raise exception 'Canal «%» no conectado', c.channel;
  end if;
  a := case c.channel when 'email' then app.norm_email(c.address) else app.norm_phone(c.address) end;
  if a is null then raise exception 'Falta la dirección o el teléfono de destino'; end if;
  if length(trim(c.body)) = 0 then raise exception 'El mensaje está vacío'; end if;
  if exists (select 1 from public.communication_optouts o where o.organization_id = c.organization_id and o.channel = c.channel and o.address_norm = a) then
    raise exception 'El destinatario se ha dado de baja de este canal';
  end if;
  if c.purpose = 'comercial' then
    select coalesce((select comm_consent from public.leads where id = c.lead_id), false)
        or coalesce((select comm_consent from public.customers where id = c.customer_id), false) into consent;
    if not consent then raise exception 'No consta autorización de comunicaciones comerciales'; end if;
  end if;
  if c.quote_id is not null then
    select * into v_quote from public.quotes where id = c.quote_id;
    if v_quote.status in ('borrador','pendiente_validacion') then raise exception 'El presupuesto aún no está validado; no se puede enviar'; end if;
  end if;
  select daily_message_limit into lim from public.organizations where id = c.organization_id for update;
  select count(*) into sent from public.communications where organization_id = c.organization_id and status in ('en_cola','enviando','enviado')
    and updated_at >= date_trunc('day', now() at time zone 'Europe/Madrid') at time zone 'Europe/Madrid';
  if sent >= lim then raise exception 'Se ha alcanzado el límite diario de % mensajes', lim; end if;
  update public.communications set status = 'en_cola', error = null, approved_by = auth.uid() where id = p_id;
  insert into public.scheduled_jobs(organization_id, kind, payload, idempotency_key, created_by)
    values (c.organization_id, 'enviar_comunicacion', jsonb_build_object('communication_id', p_id),
      'comm:' || p_id || ':' || (select count(*) from public.scheduled_jobs s where s.organization_id = c.organization_id and s.payload->>'communication_id' = p_id::text), auth.uid())
    returning id into j;
  return j;
end $$;

create function public.approve_campaign(p_id uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare c public.campaigns;
begin
  select * into c from public.campaigns where id = p_id for update;
  perform app.require_perm(c.organization_id, 'crm:approve_campaign');
  if c.status <> 'borrador' then raise exception 'La campaña no está en borrador'; end if;
  update public.campaigns set status = 'aprobada', approved_by = auth.uid(), approved_at = now() where id = p_id;
end $$;
create function app.campaign_guard() returns trigger language plpgsql set search_path = '' as $$
begin
  if current_user = 'authenticated' then
    if old.status in ('lanzada','cancelada') then raise exception 'La campaña ya está cerrada'; end if;
    -- Cambiar el contenido invalida la aprobación.
    if old.status = 'aprobada' then new.status := 'borrador'; new.approved_by := null; new.approved_at := null; end if;
  end if;
  return new;
end $$;
create trigger b_guard before update on public.campaigns for each row execute function app.campaign_guard();

create function public.campaign_audience(p_id uuid) returns table(lead_id uuid, name text, address text)
language sql stable set search_path = '' as $$
  select l.id, l.name, case c.channel when 'email' then l.email else l.phone end
  from public.campaigns c join public.leads l on l.organization_id = c.organization_id
  where c.id = p_id and l.closed_at is null and l.comm_consent and l.anonymized_at is null
    and (case c.channel when 'email' then l.email_norm else l.phone_norm end) is not null
    and (c.filter_stage_id is null or l.stage_id = c.filter_stage_id)
    and (nullif(c.filter_province,'') is null or lower(l.province) = lower(c.filter_province))
    and (nullif(c.filter_reform_type,'') is null or l.reform_type = c.filter_reform_type)
    and (c.filter_idle_days is null or l.updated_at < now() - make_interval(days => c.filter_idle_days))
    and not exists (select 1 from public.communication_optouts o where o.organization_id = l.organization_id and o.channel = c.channel
      and o.address_norm = case c.channel when 'email' then l.email_norm else l.phone_norm end)
  order by l.created_at limit (select max_recipients from public.campaigns where id = p_id)
$$;
-- Lanzar crea y encola un mensaje por destinatario, con las mismas comprobaciones que un envío individual.
create function public.launch_campaign(p_id uuid) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare c public.campaigns; r record; v uuid; ok int := 0; errs jsonb := '[]';
begin
  select * into c from public.campaigns where id = p_id for update;
  perform app.require_perm(c.organization_id, 'crm:send');
  if c.status <> 'aprobada' then raise exception 'La campaña debe estar aprobada'; end if;
  if not exists (select 1 from public.integration_connections i where i.organization_id = c.organization_id and i.provider = c.channel and i.enabled) then
    raise exception 'Canal «%» no conectado', c.channel;
  end if;
  for r in select * from public.campaign_audience(p_id) loop
    begin
      insert into public.communications(organization_id, lead_id, campaign_id, channel, purpose, address, subject, body, created_by)
        values (c.organization_id, r.lead_id, p_id, c.channel, 'comercial', r.address, replace(c.subject,'{{nombre}}',r.name), replace(c.body,'{{nombre}}',r.name), auth.uid())
        returning id into v;
      perform public.queue_communication(v); ok := ok + 1;
    exception when others then errs := errs || jsonb_build_object('lead_id', r.lead_id, 'error', sqlerrm);
    end;
  end loop;
  if ok = 0 then raise exception 'Ningún destinatario cumple las condiciones (%).', coalesce(errs->0->>'error', 'sin destinatarios con autorización'); end if;
  update public.campaigns set status = 'lanzada', launched_at = now() where id = p_id;
  return jsonb_build_object('encolados', ok, 'errores', errs);
end $$;

-- ============ Catálogo ============
create function app.price_guard() returns trigger language plpgsql set search_path = '' as $$
begin
  -- Un cambio de precio, coste, unidad o impuesto retira la aprobación.
  if current_user = 'authenticated' and old.approved and
     (new.unit_price, new.unit_cost, new.unit, new.tax_rate, new.name) is distinct from (old.unit_price, old.unit_cost, old.unit, old.tax_rate, old.name) then
    new.approved := false; new.approved_by := null; new.approved_at := null;
  end if;
  return new;
end $$;
create trigger b_guard before update on public.price_items for each row execute function app.price_guard();
create function public.approve_price_item(p_id uuid, p_approved boolean) returns void
language plpgsql security definer set search_path = '' as $$
declare o uuid; pr numeric;
begin
  select organization_id, unit_price into o, pr from public.price_items where id = p_id;
  perform app.require_perm(o, 'catalog:approve');
  if p_approved and pr is null then raise exception 'La partida no tiene precio'; end if;
  update public.price_items set approved = p_approved, approved_by = case when p_approved then auth.uid() end,
    approved_at = case when p_approved then now() end where id = p_id;
end $$;

-- ============ Presupuestos ============
create function app.recalc_version(v uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare d numeric; sub numeric; c numeric; base numeric; tax numeric; br jsonb; miss jsonb;
begin
  select discount_pct into d from public.quote_versions where id = v;
  if d is null then return; end if;
  select coalesce(sum(net),0), coalesce(sum(cost),0) into sub, c from public.quote_lines where version_id = v;
  -- El descuento global se aplica por tipo impositivo para que base e impuestos cuadren.
  select coalesce(sum(b),0), coalesce(sum(t),0), coalesce(jsonb_agg(jsonb_build_object('tipo', tax_rate, 'base', b::text, 'cuota', t::text) order by tax_rate), '[]')
    into base, tax, br
    from (select tax_rate, b, round(b * coalesce(tax_rate,0) / 100, 2) t from
      (select tax_rate, round(sum(net) * (1 - d/100), 2) b from public.quote_lines where version_id = v group by tax_rate) x) y;
  select coalesce(jsonb_agg(m), '[]') into miss from (
    select jsonb_build_object('linea', position, 'descripcion', description, 'faltan', array_remove(array[
      case when quantity is null then 'cantidad' end, case when unit_price is null then 'precio' end,
      case when unit_cost is null then 'coste' end, case when tax_rate is null then 'impuesto' end], null)) m
    from public.quote_lines where version_id = v and (quantity is null or unit_price is null or unit_cost is null or tax_rate is null) order by position) z;
  update public.quote_versions set subtotal = sub, discount_amount = sub - base, tax_base = base, tax_total = tax, total = base + tax,
    cost_total = c, margin_amount = base - c, margin_pct = case when base > 0 then round((base - c) / base * 100, 2) end,
    tax_breakdown = br, missing = miss where id = v;
end $$;
create function app.quote_line_guard() returns trigger language plpgsql security definer set search_path = '' as $$
declare v uuid := case when tg_op = 'DELETE' then old.version_id else new.version_id end; locked timestamptz;
begin
  if tg_op = 'UPDATE' and new.version_id <> old.version_id then raise exception 'No se puede mover una línea entre versiones'; end if;
  select locked_at into locked from public.quote_versions where id = v for update;
  if found and locked is not null then raise exception 'La versión está bloqueada; crea una revisión para modificarla'; end if;
  return case when tg_op = 'DELETE' then old else new end;
end $$;
create trigger b_guard before insert or update or delete on public.quote_lines for each row execute function app.quote_line_guard();
create function app.quote_line_recalc() returns trigger language plpgsql security definer set search_path = '' as $$
begin perform app.recalc_version(case when tg_op = 'DELETE' then old.version_id else new.version_id end); return null; end $$;
create trigger y_recalc after insert or update or delete on public.quote_lines for each row execute function app.quote_line_recalc();
create function app.version_guard() returns trigger language plpgsql set search_path = '' as $$
begin
  if current_user = 'authenticated' and old.locked_at is not null then raise exception 'La versión está bloqueada; crea una revisión para modificarla'; end if;
  return new;
end $$;
create trigger b_guard before update on public.quote_versions for each row execute function app.version_guard();
create function app.version_recalc() returns trigger language plpgsql security definer set search_path = '' as $$
begin perform app.recalc_version(new.id); return null; end $$;
create trigger y_recalc after update of discount_pct on public.quote_versions for each row when (new.discount_pct is distinct from old.discount_pct) execute function app.version_recalc();

-- Todo presupuesto nace con su versión 1.
create function app.quote_first_version() returns trigger language plpgsql security definer set search_path = '' as $$
declare v uuid; o public.organizations;
begin
  select * into o from public.organizations where id = new.organization_id;
  insert into public.quote_versions(organization_id, quote_id, version, terms, valid_until, created_by)
    values (new.organization_id, new.id, 1, o.quote_terms, (now() at time zone 'Europe/Madrid')::date + o.quote_validity_days, new.created_by) returning id into v;
  update public.quotes set current_version_id = v where id = new.id;
  return null;
end $$;
create trigger y_version after insert on public.quotes for each row execute function app.quote_first_version();
create function app.quote_guard() returns trigger language plpgsql set search_path = '' as $$
begin
  if current_user = 'authenticated' and old.status not in ('borrador') and
     (new.customer_id, new.title, new.site_address) is distinct from (old.customer_id, old.title, old.site_address) then
    raise exception 'Los datos del presupuesto solo se modifican en borrador; crea una revisión';
  end if;
  return new;
end $$;
create trigger b_guard before update on public.quotes for each row execute function app.quote_guard();
create function app.quote_delete_guard() returns trigger language plpgsql set search_path = '' as $$
begin
  if current_user = 'authenticated' and (old.status <> 'borrador' or old.approved_version_id is not null) then
    raise exception 'Solo se pueden eliminar presupuestos en borrador que nunca se hayan validado';
  end if;
  return old;
end $$;
create trigger b_del_guard before delete on public.quotes for each row execute function app.quote_delete_guard();

-- Máquina de estados.
create function public.quote_transition(p_quote uuid, p_action text, p_comment text default null) returns text
language plpgsql security definer set search_path = '' as $$
declare q public.quotes; v public.quote_versions; target text; perm text := 'quotes:write'; st uuid;
begin
  select * into q from public.quotes where id = p_quote for update;
  if p_action in ('validar','devolver') then perm := 'quotes:approve'; elsif p_action = 'enviar' then perm := 'quotes:send'; end if;
  perform app.require_perm(q.organization_id, perm);
  select * into v from public.quote_versions where id = q.current_version_id for update;
  target := case
    when p_action = 'solicitar_validacion' and q.status = 'borrador' then 'pendiente_validacion'
    when p_action = 'validar' and q.status = 'pendiente_validacion' then 'validado'
    when p_action = 'devolver' and q.status = 'pendiente_validacion' then 'borrador'
    when p_action = 'enviar' and q.status = 'validado' then 'enviado'
    when p_action = 'aceptar' and q.status = 'enviado' then 'aceptado'
    when p_action = 'rechazar' and q.status = 'enviado' then 'rechazado'
    when p_action = 'caducar' and q.status in ('validado','enviado') then 'caducado' end;
  if target is null then raise exception 'La acción «%» no es posible en estado «%»', p_action, q.status; end if;
  if p_action in ('solicitar_validacion','validar') then
    if not exists (select 1 from public.quote_lines where version_id = v.id) then raise exception 'El presupuesto no tiene partidas'; end if;
    if jsonb_array_length(v.missing) > 0 then raise exception 'Faltan datos en % partida(s): complétalos antes de validar', jsonb_array_length(v.missing); end if;
    if q.customer_id is null then raise exception 'Asigna un cliente antes de validar'; end if;
    if v.valid_until is null or v.valid_until < (now() at time zone 'Europe/Madrid')::date then raise exception 'La fecha de vigencia falta o ya ha pasado'; end if;
  end if;
  if p_action in ('devolver','rechazar') and length(trim(coalesce(p_comment,''))) = 0 then raise exception 'Indica el motivo'; end if;
  if p_action in ('enviar','aceptar') and q.approved_version_id is distinct from q.current_version_id then raise exception 'La versión actual no es la aprobada'; end if;
  if p_action = 'enviar' and v.valid_until < (now() at time zone 'Europe/Madrid')::date then raise exception 'El presupuesto ha superado su vigencia'; end if;

  update public.quote_versions set locked_at = case when p_action = 'devolver' then null else coalesce(locked_at, now()) end where id = v.id;
  update public.quotes set status = target,
    approved_version_id = case when p_action = 'validar' then q.current_version_id else approved_version_id end,
    sent_at = case when p_action = 'enviar' then now() else sent_at end,
    decided_at = case when p_action in ('aceptar','rechazar') then now() else decided_at end,
    decision_reason = case when p_action in ('aceptar','rechazar') then p_comment else decision_reason end
    where id = p_quote;
  insert into public.approval_events(organization_id, quote_id, version_id, from_status, to_status, comment, total, created_by)
    values (q.organization_id, q.id, v.id, q.status, target, p_comment, v.total, auth.uid());
  if p_action = 'aceptar' and q.lead_id is not null then
    select id into st from public.pipeline_stages where organization_id = q.organization_id and kind = 'ganada' order by position limit 1;
    if st is not null then update public.leads set stage_id = st, customer_id = coalesce(customer_id, q.customer_id) where id = q.lead_id; end if;
  end if;
  return target;
end $$;

create function public.quote_new_version(p_quote uuid) returns uuid
language plpgsql security definer set search_path = '' as $$
declare q public.quotes; v public.quote_versions; n uuid; days int;
begin
  select * into q from public.quotes where id = p_quote for update;
  perform app.require_perm(q.organization_id, 'quotes:write');
  if q.status = 'aceptado' then raise exception 'Un presupuesto aceptado no admite revisiones; crea uno nuevo'; end if;
  if q.status = 'borrador' then raise exception 'La versión actual ya se puede editar'; end if;
  select * into v from public.quote_versions where id = q.current_version_id;
  select quote_validity_days into days from public.organizations where id = q.organization_id;
  insert into public.quote_versions(organization_id, quote_id, version, terms, notes, discount_pct, valid_until, created_by)
    values (q.organization_id, q.id, (select max(version)+1 from public.quote_versions where quote_id = q.id), v.terms, v.notes, v.discount_pct,
      (now() at time zone 'Europe/Madrid')::date + days, auth.uid()) returning id into n;
  insert into public.quote_lines(organization_id, version_id, price_item_id, position, chapter, category, description, unit, quantity, unit_cost, unit_price, discount_pct, tax_rate, created_by)
    select organization_id, n, price_item_id, position, chapter, category, description, unit, quantity, unit_cost, unit_price, discount_pct, tax_rate, auth.uid()
    from public.quote_lines where version_id = v.id;
  update public.quote_versions set locked_at = coalesce(locked_at, now()) where id = v.id;
  update public.quotes set current_version_id = n, status = 'borrador', sent_at = null, decided_at = null, decision_reason = null where id = q.id;
  insert into public.approval_events(organization_id, quote_id, version_id, from_status, to_status, comment, created_by)
    values (q.organization_id, q.id, n, q.status, 'borrador', 'Nueva revisión', auth.uid());
  return n;
end $$;

-- Crea un presupuesto con líneas. Las partidas del catálogo solo aportan precio si están APROBADAS y vigentes.
create function public.create_quote_with_lines(p_org uuid, p_title text, p_customer uuid, p_lead uuid, p_lines jsonb) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare q public.quotes; l jsonb; i public.price_items; pos int := 0; usable boolean;
begin
  perform app.require_perm(p_org, 'quotes:write');
  if jsonb_typeof(p_lines) <> 'array' or jsonb_array_length(p_lines) > 300 then raise exception 'Líneas no válidas'; end if;
  insert into public.quotes(organization_id, title, customer_id, lead_id, owner_id, created_by)
    values (p_org, p_title, p_customer, p_lead, auth.uid(), auth.uid()) returning * into q;
  select * into q from public.quotes where id = q.id;
  for l in select * from jsonb_array_elements(p_lines) loop
    pos := pos + 1; i := null;
    if nullif(l->>'price_item_id','') is not null then
      select * into i from public.price_items where id = (l->>'price_item_id')::uuid and organization_id = p_org and active;
      if i.id is null then raise exception 'Partida de catálogo no encontrada'; end if;
    end if;
    usable := i.id is not null and i.approved and (i.valid_until is null or i.valid_until >= current_date);
    insert into public.quote_lines(organization_id, version_id, price_item_id, position, chapter, category, description, unit, quantity, unit_cost, unit_price, tax_rate, created_by)
      values (p_org, q.current_version_id, i.id, pos, nullif(l->>'chapter',''), coalesce(i.category, nullif(l->>'category',''), 'otros'),
        coalesce(nullif(l->>'description',''), i.name), coalesce(i.unit, nullif(l->>'unit',''), 'ud'), nullif(l->>'quantity','')::numeric,
        case when usable then i.unit_cost end, case when usable then i.unit_price end, case when usable then i.tax_rate end, auth.uid());
  end loop;
  return jsonb_build_object('id', q.id, 'code', q.code);
end $$;

create function public.create_work_from_quote(p_quote uuid, p_name text) returns uuid
language plpgsql security definer set search_path = '' as $$
declare q public.quotes; v public.quote_versions; w uuid;
begin
  select * into q from public.quotes where id = p_quote for update;
  perform app.require_perm(q.organization_id, 'works:write');
  perform app.require_perm(q.organization_id, 'quotes:read');
  if q.status <> 'aceptado' then raise exception 'Solo un presupuesto aceptado puede originar una obra'; end if;
  if exists (select 1 from public.works where quote_id = p_quote) then raise exception 'Este presupuesto ya tiene una obra'; end if;
  select * into v from public.quote_versions where id = q.approved_version_id;
  insert into public.works(organization_id, name, customer_id, quote_id, quote_version_id, address, contracted_amount, created_by)
    values (q.organization_id, coalesce(nullif(trim(p_name),''), q.title), q.customer_id, q.id, v.id, q.site_address, v.tax_base, auth.uid()) returning id into w;
  insert into public.project_costs(organization_id, work_id, kind, category, concept, amount, source, created_by)
    select q.organization_id, w, 'estimado', category, 'Coste previsto de presupuesto', sum(cost), 'Presupuesto ' || q.code || ' v' || v.version, auth.uid()
    from public.quote_lines where version_id = v.id group by category having sum(cost) > 0;
  return w;
end $$;

-- ============ Obras ============
create function app.work_guard() returns trigger language plpgsql set search_path = '' as $$
begin
  if current_user = 'authenticated' and (new.quote_id, new.quote_version_id) is distinct from
     (case when tg_op = 'UPDATE' then old.quote_id end, case when tg_op = 'UPDATE' then old.quote_version_id end) then
    raise exception 'La obra se vincula a un presupuesto aceptado desde la ficha del presupuesto';
  end if;
  if new.status = 'activa' and new.actual_start is null then new.actual_start := (now() at time zone 'Europe/Madrid')::date; end if;
  if new.status = 'finalizada' and new.actual_end is null then new.actual_end := greatest((now() at time zone 'Europe/Madrid')::date, new.actual_start); end if;
  return new;
end $$;
create trigger b_guard before insert or update on public.works for each row execute function app.work_guard();
create function app.phase_progress() returns trigger language plpgsql security definer set search_path = '' as $$
declare w uuid := case when tg_op = 'DELETE' then old.work_id else new.work_id end;
begin
  update public.works set progress = coalesce((select round(sum(progress*weight)/sum(weight), 2) from public.work_phases where work_id = w), progress) where id = w;
  return null;
end $$;
create trigger y_progress after insert or update or delete on public.work_phases for each row execute function app.phase_progress();
create function app.dependency_guard() returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if (select work_id from public.work_phases where id = new.phase_id) is distinct from (select work_id from public.work_phases where id = new.depends_on_id) then
    raise exception 'Las fases deben ser de la misma obra';
  end if;
  if exists (with recursive up(id) as (select new.depends_on_id union select d.depends_on_id from public.work_phase_dependencies d join up on d.phase_id = up.id)
             select 1 from up where id = new.phase_id) then raise exception 'La dependencia crearía un ciclo'; end if;
  return new;
end $$;
create trigger b_guard before insert or update on public.work_phase_dependencies for each row execute function app.dependency_guard();
create function app.task_guard() returns trigger language plpgsql set search_path = '' as $$
begin
  new.completed_at := case when new.status = 'hecha' then coalesce(new.completed_at, now()) end; return new;
end $$;
create trigger b_guard before insert or update on public.tasks for each row execute function app.task_guard();
create function app.incident_guard() returns trigger language plpgsql set search_path = '' as $$
begin
  new.resolved_at := case when new.status = 'resuelta' then coalesce(new.resolved_at, now()) end; return new;
end $$;
create trigger b_guard before insert or update on public.incidents for each row execute function app.incident_guard();

-- Estado de obra con reglas transparentes. SECURITY INVOKER: respeta RLS; sin costs:read el bloque de costes es null.
create function public.work_status(p_work uuid) returns jsonb
language plpgsql stable set search_path = '' as $$
declare w public.works; o public.organizations; hoy date := (now() at time zone 'Europe/Madrid')::date; exp numeric; est numeric; com numeric; rea numeric; pend numeric; can_cost boolean;
begin
  select * into w from public.works where id = p_work;
  if w.id is null then return null; end if;
  select * into o from public.organizations where id = w.organization_id;
  if w.planned_start is not null and w.planned_end is not null and w.status <> 'finalizada' then
    exp := round(least(100, greatest(0, (hoy - w.planned_start)::numeric / greatest(1, w.planned_end - w.planned_start) * 100)), 2);
  end if;
  can_cost := app.has_perm(w.organization_id, 'costs:read') or coalesce(auth.role(),'') = 'service_role';
  if can_cost then
    select coalesce(sum(amount) filter (where kind='estimado'),0), coalesce(sum(amount) filter (where kind='comprometido'),0), coalesce(sum(amount) filter (where kind='real'),0)
      into est, com, rea from public.project_costs where work_id = p_work;
    -- Comprometido pendiente: cada pedido menos lo ya registrado como real contra ese pedido.
    select coalesce(sum(greatest(0, c.amount - coalesce((select sum(r.amount) from public.project_costs r where r.purchase_order_id = c.purchase_order_id and r.kind='real'),0))),0)
      into pend from public.project_costs c where c.work_id = p_work and c.kind = 'comprometido';
  end if;
  return jsonb_build_object(
    'obra', jsonb_build_object('id', w.id, 'codigo', w.code, 'nombre', w.name, 'estado', w.status, 'inicio_previsto', w.planned_start, 'fin_previsto', w.planned_end, 'inicio_real', w.actual_start, 'fin_real', w.actual_end),
    'avance_real', w.progress, 'avance_esperado', exp,
    'retrasada', case when w.status = 'finalizada' then w.actual_end > w.planned_end when exp is null or w.status = 'pausada' then null else (exp - w.progress > o.delay_tolerance_pct) or (hoy > w.planned_end and w.progress < 100) end,
    'regla_retraso', 'Avance esperado lineal entre fechas previstas; retraso si supera al real en más de ' || o.delay_tolerance_pct || ' puntos o si venció la fecha final.',
    'costes', case when can_cost then jsonb_build_object('estimado', est::text, 'comprometido', com::text, 'comprometido_pendiente', pend::text, 'real', rea::text,
      'contratado', w.contracted_amount::text,
      'desviacion_pct', case when est > 0 then round((rea + pend - est) / est * 100, 2) end,
      'desviado', case when est > 0 then rea + pend > est * (1 + o.cost_tolerance_pct/100) end,
      'margen_provisional', (w.contracted_amount - rea - pend)::text,
      'regla_desviacion', 'Real + comprometido pendiente frente a estimado; alerta por encima del ' || o.cost_tolerance_pct || ' %.') end,
    'costes_por_categoria', case when can_cost then (select coalesce(jsonb_agg(x), '[]') from (select category as categoria, coalesce(sum(amount) filter (where kind='estimado'),0)::text estimado,
        coalesce(sum(amount) filter (where kind='comprometido'),0)::text comprometido, coalesce(sum(amount) filter (where kind='real'),0)::text "real"
        from public.project_costs where work_id = p_work group by category order by category) x) end,
    'tareas_atrasadas', (select coalesce(jsonb_agg(jsonb_build_object('id', id, 'titulo', title, 'vence', due_date) order by due_date), '[]') from public.tasks where work_id = p_work and status not in ('hecha','cancelada') and due_date < hoy),
    'proximos_hitos', (select coalesce(jsonb_agg(jsonb_build_object('id', id, 'titulo', title, 'vence', due_date) order by due_date), '[]') from public.tasks where work_id = p_work and is_milestone and status not in ('hecha','cancelada') and due_date >= hoy),
    'bloqueos', (select coalesce(jsonb_agg(jsonb_build_object('id', id, 'titulo', title, 'gravedad', severity)), '[]') from public.incidents where work_id = p_work and blocks_work and status in ('abierta','en_curso')),
    'incidencias_abiertas', (select count(*) from public.incidents where work_id = p_work and status in ('abierta','en_curso')),
    'fases_bloqueadas', (select coalesce(jsonb_agg(jsonb_build_object('id', p.id, 'nombre', p.name, 'espera_a', d.name)), '[]') from public.work_phases p join public.work_phase_dependencies x on x.phase_id = p.id join public.work_phases d on d.id = x.depends_on_id where p.work_id = p_work and p.progress < 100 and d.progress < 100));
end $$;

-- ============ Compras ============
create function app.po_line_guard() returns trigger language plpgsql security definer set search_path = '' as $$
declare po uuid := case when tg_op = 'DELETE' then old.purchase_order_id else new.purchase_order_id end; s text;
begin
  select status into s from public.purchase_orders where id = po for update;
  if s is not null and s <> 'borrador' then raise exception 'El pedido ya está emitido; no se pueden cambiar sus líneas'; end if;
  return case when tg_op = 'DELETE' then old else new end;
end $$;
create trigger b_guard before insert or update or delete on public.purchase_order_lines for each row execute function app.po_line_guard();
create function app.po_total() returns trigger language plpgsql security definer set search_path = '' as $$
declare po uuid := case when tg_op = 'DELETE' then old.purchase_order_id else new.purchase_order_id end;
begin
  update public.purchase_orders set total = coalesce((select sum(amount) from public.purchase_order_lines where purchase_order_id = po),0) where id = po; return null;
end $$;
create trigger y_total after insert or update or delete on public.purchase_order_lines for each row execute function app.po_total();
create function app.po_guard() returns trigger language plpgsql set search_path = '' as $$
begin
  if current_user = 'authenticated' then
    if tg_op = 'DELETE' and old.status <> 'borrador' then raise exception 'Cancela el pedido en lugar de eliminarlo'; end if;
    if tg_op = 'UPDATE' and old.status <> 'borrador' and (new.supplier_id, new.work_id, new.category) is distinct from (old.supplier_id, old.work_id, old.category) then
      raise exception 'El pedido ya está emitido'; end if;
  end if;
  return case when tg_op = 'DELETE' then old else new end;
end $$;
create trigger b_guard before update or delete on public.purchase_orders for each row execute function app.po_guard();
create function public.purchase_order_transition(p_id uuid, p_action text) returns text
language plpgsql security definer set search_path = '' as $$
declare o public.purchase_orders; s text; l record;
begin
  select * into o from public.purchase_orders where id = p_id for update;
  perform app.require_perm(o.organization_id, 'purchases:write');
  s := case when p_action='emitir' and o.status='borrador' then 'pedido' when p_action='recibir' and o.status='pedido' then 'recibido'
            when p_action='cancelar' and o.status in ('borrador','pedido') then 'cancelado' end;
  if s is null then raise exception 'La acción «%» no es posible en estado «%»', p_action, o.status; end if;
  if s = 'pedido' then
    if o.total <= 0 then raise exception 'El pedido no tiene líneas con importe'; end if;
    if o.work_id is not null then
      insert into public.project_costs(organization_id, work_id, kind, category, concept, amount, source, supplier_id, purchase_order_id, created_by)
        values (o.organization_id, o.work_id, 'comprometido', o.category, 'Pedido ' || o.code, o.total, 'Pedido de compra ' || o.code, o.supplier_id, o.id, auth.uid());
    end if;
  elsif s = 'cancelado' then
    delete from public.project_costs where purchase_order_id = o.id and kind = 'comprometido';
  else
    insert into public.stock_movements(organization_id, material_id, purchase_order_id, quantity, reason, created_by)
      select organization_id, material_id, o.id, quantity, 'Entrega del pedido ' || o.code, auth.uid() from public.purchase_order_lines where purchase_order_id = o.id and material_id is not null;
    update public.material_requests set status = 'entregado' where purchase_order_id = o.id and status = 'pedido';
  end if;
  update public.purchase_orders set status = s, order_date = case when s='pedido' then (now() at time zone 'Europe/Madrid')::date else order_date end,
    received_at = case when s='recibido' then now() else received_at end where id = p_id;
  return s;
end $$;
create function app.stock_apply() returns trigger language plpgsql security definer set search_path = '' as $$
declare q numeric;
begin
  update public.materials set stock_qty = stock_qty + new.quantity where id = new.material_id returning stock_qty into q;
  if q < 0 then raise exception 'La salida deja existencias negativas'; end if;
  return null;
end $$;
create trigger y_stock after insert on public.stock_movements for each row execute function app.stock_apply();

-- ============ Documentos ============
create function public.register_document_version(p_document uuid, p_path text, p_filename text, p_mime text, p_size bigint, p_sha text, p_user uuid) returns uuid
language plpgsql security definer set search_path = '' as $$
declare d public.documents; v uuid;
begin
  select * into d from public.documents where id = p_document for update;
  if d.id is null then raise exception 'Documento no encontrado'; end if;
  if split_part(p_path,'/',1) <> d.organization_id::text then raise exception 'Ruta no válida'; end if;
  insert into public.document_versions(organization_id, document_id, version, storage_path, filename, mime, size_bytes, sha256, created_by)
    values (d.organization_id, d.id, coalesce((select max(version) from public.document_versions where document_id = d.id),0)+1, p_path, p_filename, p_mime, p_size, p_sha, p_user)
    returning id into v;
  update public.documents set current_version_id = v where id = d.id;
  insert into public.scheduled_jobs(organization_id, kind, payload, idempotency_key, max_attempts, created_by)
    values (d.organization_id, 'extraer_documento', jsonb_build_object('version_id', v), 'doc:' || v, 3, p_user);
  return v;
end $$;

-- Búsqueda: texto completo + similitud + (si hay vector) semántica. INVOKER: solo devuelve lo que el usuario puede ver.
create function public.search_documents(p_org uuid, p_query text, p_embedding extensions.vector(1024) default null, p_work uuid default null, p_limit int default 10)
returns table(chunk_id uuid, document_id uuid, title text, kind text, page int, fragment text, score real, method text)
language sql stable set search_path = '' as $$
  with q as (select websearch_to_tsquery('spanish'::regconfig, p_query) t),
  hits as (
    select c.id, c.document_id, c.page, c.content, ts_rank(c.tsv, q.t) s, 'texto' m
      from public.document_chunks c, q where c.organization_id = p_org and c.tsv @@ q.t
    union all
    select null, d.id, null, coalesce(d.notes, d.title), (0.5 + extensions.similarity(d.title, p_query))::real, 'título'
      from public.documents d where d.organization_id = p_org and (d.title ilike '%' || replace(replace(p_query,'\','\\'),'%','\%') || '%' or extensions.similarity(d.title, p_query) > 0.3)
    union all
    (select c.id, c.document_id, c.page, c.content, (1 - (c.embedding operator(extensions.<=>) p_embedding))::real, 'semántica'
      from public.document_chunks c where p_embedding is not null and c.organization_id = p_org and c.embedding is not null
      order by c.embedding operator(extensions.<=>) p_embedding limit 20))
  select distinct on (score, h.document_id, h.page) h.id, h.document_id, d.title, d.kind, h.page, left(h.content, 600), h.s as score, h.m
  from hits h join public.documents d on d.id = h.document_id
    join public.document_versions dv on dv.id = d.current_version_id
  where (h.id is null or exists (select 1 from public.document_chunks x where x.id = h.id and x.version_id = d.current_version_id))
    and (p_work is null or d.work_id = p_work)
  order by score desc, h.document_id, h.page limit least(p_limit, 30)
$$;

-- ============ Automatizaciones y cola ============
create function app.rule_guard() returns trigger language plpgsql set search_path = '' as $$
begin
  if current_user = 'authenticated' then new.enabled := false; new.approved_by := null; new.approved_at := null; end if;
  return new;
end $$;
create trigger b_guard before update on public.automation_rules for each row execute function app.rule_guard();
create function public.set_rule_enabled(p_id uuid, p_enabled boolean) returns void
language plpgsql security definer set search_path = '' as $$
declare r public.automation_rules;
begin
  select * into r from public.automation_rules where id = p_id;
  perform app.require_perm(r.organization_id, case when p_enabled then 'automations:approve' else 'automations:write' end);
  if p_enabled and r.action = 'enviar_mensaje' then perform app.require_perm(r.organization_id, 'crm:send'); end if;
  if p_enabled and r.action <> 'crear_tarea' and r.template_id is null then raise exception 'La regla necesita una plantilla de mensaje'; end if;
  if p_enabled and r.action <> 'crear_tarea' and r.trigger not in ('lead_sin_respuesta','presupuesto_sin_respuesta','presupuesto_por_caducar') then
    raise exception 'Este disparador solo admite crear tareas'; end if;
  update public.automation_rules set enabled = p_enabled, approved_by = case when p_enabled then auth.uid() end, approved_at = case when p_enabled then now() end where id = p_id;
end $$;
create function public.run_rule_now(p_id uuid) returns uuid
language plpgsql security definer set search_path = '' as $$
declare r public.automation_rules; j uuid;
begin
  select * into r from public.automation_rules where id = p_id;
  perform app.require_perm(r.organization_id, 'automations:write');
  if not r.enabled then raise exception 'La regla no está aprobada y activa'; end if;
  insert into public.scheduled_jobs(organization_id, kind, rule_id, payload, idempotency_key, created_by)
    values (r.organization_id, 'evaluar_regla', r.id, '{"manual": true}', 'rule:' || r.id || ':manual:' || to_char(now(),'YYYYMMDDHH24MI'), auth.uid())
    on conflict (organization_id, idempotency_key) do nothing returning id into j;
  return j;
end $$;
create function public.retry_job(p_id uuid) returns void language plpgsql security definer set search_path = '' as $$
declare o uuid;
begin
  select organization_id into o from public.scheduled_jobs where id = p_id;
  perform app.require_perm(o, 'automations:write');
  update public.scheduled_jobs set status='pendiente', attempts=0, run_at=now(), last_error=null where id = p_id and status = 'fallido' and kind <> 'enviar_comunicacion';
  if not found then raise exception 'Solo se reintentan trabajos fallidos (los envíos se reintentan desde la comunicación)'; end if;
end $$;

-- Programa lo que toca. Idempotente por periodo: se puede llamar tantas veces como se quiera.
create function public.schedule_due_jobs() returns int
language plpgsql security definer set search_path = '' as $$
declare n int; m int; d text := to_char(now() at time zone 'Europe/Madrid','YYYY-MM-DD'); h text := to_char(now(),'YYYY-MM-DD-HH24');
begin
  insert into public.scheduled_jobs(organization_id, kind, rule_id, idempotency_key)
    select organization_id, 'evaluar_regla', id, 'rule:' || id || ':' || case frequency when 'horaria' then h else d end from public.automation_rules where enabled
    on conflict (organization_id, idempotency_key) do nothing;
  get diagnostics n = row_count;
  insert into public.scheduled_jobs(organization_id, kind, idempotency_key)
    select id, k, k || ':' || d from public.organizations, unnest(array['caducar_presupuestos','aplicar_retencion']) k
    where k <> 'aplicar_retencion' or retention_months is not null
    on conflict (organization_id, idempotency_key) do nothing;
  get diagnostics m = row_count;
  return n + m;
end $$;
create function public.claim_jobs(p_limit int) returns setof public.scheduled_jobs
language sql security definer set search_path = '' as $$
  update public.scheduled_jobs j set status='ejecutando', locked_at=now(), attempts=attempts+1
  where j.id in (select id from public.scheduled_jobs where run_at <= now() and attempts < max_attempts and
      (status='pendiente' or (status='ejecutando' and locked_at < now() - interval '10 minutes'))
    order by run_at limit p_limit for update skip locked) returning j.*;
$$;
create function public.finish_job(p_id uuid, p_ok boolean, p_error text, p_result jsonb, p_retry boolean default true) returns text
language sql security definer set search_path = '' as $$
  update public.scheduled_jobs set
    status = case when p_ok then 'completado' when p_retry and attempts < max_attempts then 'pendiente' else 'fallido' end,
    finished_at = case when p_ok or not p_retry or attempts >= max_attempts then now() end,
    -- Espera exponencial: 1, 2, 4, 8… minutos.
    run_at = case when p_ok then run_at else now() + make_interval(mins => (2 ^ least(attempts-1, 8))::int) end,
    last_error = left(p_error, 1000), result = p_result, locked_at = null
  where id = p_id returning status;
$$;

-- Registros que cumplen el disparador. Se excluyen los ya tratados en los últimos `days` días (mínimo 1).
create function public.rule_targets(p_rule uuid) returns table(entity text, entity_id uuid, label text, lead_id uuid, quote_id uuid, work_id uuid, contact_name text, email text, phone text)
language plpgsql security definer set search_path = '' as $$
declare r public.automation_rules; hoy date := (now() at time zone 'Europe/Madrid')::date;
begin
  select * into r from public.automation_rules where id = p_rule;
  return query select * from (
    select 'lead'::text, l.id, l.code || ' · ' || l.name, l.id, null::uuid, null::uuid, l.name, l.email, l.phone from public.leads l
      where r.trigger='lead_sin_respuesta' and l.organization_id=r.organization_id and l.closed_at is null and l.first_response_at is null and l.created_at < now() - make_interval(days => r.days)
    union all select 'quote', q.id, q.code || ' · ' || q.title, q.lead_id, q.id, null::uuid, coalesce(c.name, ''), c.email, c.phone from public.quotes q left join public.customers c on c.id=q.customer_id
      where r.trigger='presupuesto_sin_respuesta' and q.organization_id=r.organization_id and q.status='enviado' and q.sent_at < now() - make_interval(days => r.days)
    union all select 'quote', q.id, q.code || ' · ' || q.title, q.lead_id, q.id, null::uuid, coalesce(c.name, ''), c.email, c.phone from public.quotes q left join public.customers c on c.id=q.customer_id join public.quote_versions v on v.id=q.current_version_id
      where r.trigger='presupuesto_por_caducar' and q.organization_id=r.organization_id and q.status='enviado' and v.valid_until between hoy and hoy + r.days
    union all select 'task', t.id, t.title, t.lead_id, t.quote_id, t.work_id, null, null, null from public.tasks t
      where r.trigger='tarea_vencida' and t.organization_id=r.organization_id and t.status not in ('hecha','cancelada') and t.source <> 'automatizacion' and t.due_date <= hoy - r.days
    union all select 'invoice', i.id, i.direction || ' ' || i.number, null, null, i.work_id, null, null, null from public.invoices_metadata i
      where r.trigger='factura_por_vencer' and i.organization_id=r.organization_id and i.paid_amount < i.total_amount and i.due_date <= hoy + r.days
    union all select 'document', d.id, d.title, null, null, d.work_id, null, null, null from public.documents d
      where r.trigger='documento_por_vencer' and d.organization_id=r.organization_id and d.expires_at between hoy and hoy + r.days
    union all select 'work', w.id, w.code || ' · ' || w.name, null, null, w.id, null, null, null from public.works w
      where r.trigger='obra_retrasada' and w.organization_id=r.organization_id and w.status='activa' and (public.work_status(w.id)->>'retrasada')::boolean
  ) x(entity, entity_id, label, lead_id, quote_id, work_id, contact_name, email, phone)
  where not exists (select 1 from public.automation_hits h where h.rule_id = p_rule and h.entity_id = x.entity_id and h.bucket > hoy - greatest(r.days, 1))
  limit r.daily_limit;
end $$;

-- Ejecuta la acción de una regla sobre UN registro, de forma atómica con su marca de idempotencia.
create function public.apply_rule(p_rule uuid, p_target jsonb, p_subject text, p_body text) returns uuid
language plpgsql security definer set search_path = '' as $$
declare r public.automation_rules; hoy date := (now() at time zone 'Europe/Madrid')::date; v uuid; n int; ch text;
begin
  select * into r from public.automation_rules where id = p_rule for update;
  if not r.enabled or r.approved_at is null then raise exception 'Regla no aprobada'; end if;
  select count(*) into n from public.automation_hits where rule_id = p_rule and bucket = hoy;
  if n >= r.daily_limit then return null; end if;
  insert into public.automation_hits(organization_id, rule_id, entity_id, bucket) values (r.organization_id, p_rule, (p_target->>'entity_id')::uuid, hoy) on conflict do nothing;
  if not found then return null; end if;
  if r.action = 'crear_tarea' then
    insert into public.tasks(organization_id, title, description, lead_id, quote_id, work_id, assignee_id, due_date, source)
      values (r.organization_id, left(r.name || ': ' || (p_target->>'label'), 300), 'Creada por la regla «' || r.name || '».', nullif(p_target->>'lead_id','')::uuid,
        nullif(p_target->>'quote_id','')::uuid, nullif(p_target->>'work_id','')::uuid, r.assignee_id, hoy, 'automatizacion') returning id into v;
  else
    select channel into ch from public.message_templates where id = r.template_id;
    insert into public.communications(organization_id, lead_id, quote_id, channel, purpose, address, subject, body, created_by,
        customer_id)
      values (r.organization_id, nullif(p_target->>'lead_id','')::uuid, nullif(p_target->>'quote_id','')::uuid, ch, 'comercial',
        case ch when 'email' then p_target->>'email' else p_target->>'phone' end, p_subject, p_body, r.approved_by,
        (select customer_id from public.quotes where id = nullif(p_target->>'quote_id','')::uuid)) returning id into v;
    if r.action = 'enviar_mensaje' then
      begin perform public.queue_communication(v);
      exception when others then update public.communications set error = sqlerrm where id = v; end;
    end if;
  end if;
  perform app.audit(r.organization_id, 'automatizacion.' || r.action, 'automation_rules', p_rule::text, jsonb_build_object('registro', p_target->>'entity_id', 'resultado', v));
  return v;
end $$;
create function public.expire_quotes(p_org uuid) returns int
language plpgsql security definer set search_path = '' as $$
declare q record; n int := 0;
begin
  for q in select x.id from public.quotes x join public.quote_versions v on v.id = x.current_version_id
    where x.organization_id = p_org and x.status in ('validado','enviado') and v.valid_until < (now() at time zone 'Europe/Madrid')::date loop
    perform public.quote_transition(q.id, 'caducar', 'Vigencia superada'); n := n + 1;
  end loop; return n;
end $$;
create function public.apply_retention(p_org uuid) returns int
language plpgsql security definer set search_path = '' as $$
declare l record; n int := 0; m int;
begin
  select retention_months into m from public.organizations where id = p_org;
  if m is null then return 0; end if;
  for l in select x.id from public.leads x join public.pipeline_stages s on s.id = x.stage_id
    where x.organization_id = p_org and s.kind = 'perdida' and x.closed_at < now() - make_interval(months => m) and x.anonymized_at is null loop
    perform public.anonymize_lead(l.id); n := n + 1;
  end loop; return n;
end $$;

-- ============ Asistente: propuestas ============
create function public.claim_action(p_id uuid) returns public.action_requests
language plpgsql security definer set search_path = '' as $$
declare a public.action_requests;
begin
  update public.action_requests set status = 'ejecutando', decided_by = auth.uid(), decided_at = now()
    where id = p_id and user_id = auth.uid() and status = 'propuesta' and expires_at > now() and organization_id in (select app.my_orgs()) returning * into a;
  if a.id is null then raise exception 'La propuesta no existe, ya se ha resuelto o ha caducado'; end if;
  return a;
end $$;
create function public.reject_action(p_id uuid) returns void
language plpgsql security definer set search_path = '' as $$
begin
  update public.action_requests set status = 'rechazada', decided_by = auth.uid(), decided_at = now() where id = p_id and user_id = auth.uid() and status = 'propuesta';
  if not found then raise exception 'La propuesta ya se ha resuelto'; end if;
end $$;

-- ============ Métricas ============
create function public.dashboard_metrics(p_org uuid, p_from date, p_to date, p_owner uuid default null, p_province text default null, p_work uuid default null, p_work_status text default null)
returns jsonb language plpgsql stable set search_path = '' as $$
declare hoy date := (now() at time zone 'Europe/Madrid')::date; f timestamptz := p_from::timestamp at time zone 'Europe/Madrid'; t timestamptz := (p_to + 1)::timestamp at time zone 'Europe/Madrid';
  r jsonb := '{}'; prov text := lower(nullif(p_province,''));
begin
  if p_org not in (select app.my_orgs()) then raise exception 'Sin acceso' using errcode='42501'; end if;
  if app.has_perm(p_org,'crm:read') then
    r := r || (select jsonb_build_object('leads', jsonb_build_object('entradas', count(*), 'abiertos', count(*) filter (where closed_at is null),
        'ganados', count(*) filter (where s.kind='ganada'), 'perdidos', count(*) filter (where s.kind='perdida'),
        'respondidos', count(first_response_at), 'horas_respuesta_media', round((extract(epoch from avg(first_response_at - l.created_at) filter (where first_response_at >= l.created_at))/3600)::numeric, 1),
        'valor_potencial', coalesce(sum(budget) filter (where closed_at is null),0)::text, 'sin_importe', count(*) filter (where closed_at is null and budget is null)))
      from public.leads l join public.pipeline_stages s on s.id=l.stage_id where l.organization_id=p_org and l.created_at>=f and l.created_at<t
        and (p_owner is null or owner_id=p_owner) and (prov is null or lower(province)=prov));
    r := r || jsonb_build_object('por_canal', (select coalesce(jsonb_agg(x order by x.entradas desc),'[]') from (select channel canal, count(*) entradas, count(*) filter (where s.kind='ganada') ganados, count(first_response_at) respondidos,
        round((extract(epoch from avg(first_response_at - l.created_at) filter (where first_response_at >= l.created_at))/3600)::numeric,1) horas_respuesta, coalesce(sum(budget) filter (where closed_at is null),0)::text potencial
        from public.leads l join public.pipeline_stages s on s.id=l.stage_id where l.organization_id=p_org and l.created_at>=f and l.created_at<t and (p_owner is null or owner_id=p_owner) and (prov is null or lower(province)=prov) group by channel) x),
      'por_responsable', (select coalesce(jsonb_agg(x order by x.entradas desc),'[]') from (select owner_id responsable, count(*) entradas, count(*) filter (where s.kind='ganada') ganados, count(first_response_at) respondidos,
        round((extract(epoch from avg(first_response_at - l.created_at) filter (where first_response_at >= l.created_at))/3600)::numeric,1) horas_respuesta, coalesce(sum(budget) filter (where closed_at is null),0)::text potencial
        from public.leads l join public.pipeline_stages s on s.id=l.stage_id where l.organization_id=p_org and l.created_at>=f and l.created_at<t and (p_owner is null or owner_id=p_owner) and (prov is null or lower(province)=prov) group by owner_id) x),
      'por_fase', (select coalesce(jsonb_agg(x order by x.position),'[]') from (select s.id, s.name nombre, s.position, count(l.id) n from public.pipeline_stages s left join public.leads l on l.stage_id=s.id and l.created_at>=f and l.created_at<t and (p_owner is null or l.owner_id=p_owner) and (prov is null or lower(l.province)=prov)
        where s.organization_id=p_org group by s.id) x),
      'seguimientos', (select coalesce(jsonb_agg(x),'[]') from (select id, code, name, next_action, next_action_at from public.leads where organization_id=p_org and closed_at is null and next_action_at is not null and next_action_at < now() + interval '7 days'
        and (p_owner is null or owner_id=p_owner) and (prov is null or lower(province)=prov) order by next_action_at limit 8) x));
  end if;
  if app.has_perm(p_org,'quotes:read') then
    r := r || (select jsonb_build_object('presupuestos', jsonb_build_object(
        'pendientes_validar', count(*) filter (where q.status='pendiente_validacion'), 'enviados', count(*) filter (where q.status='enviado'),
        'aceptados', count(*) filter (where q.status='aceptado'), 'rechazados', count(*) filter (where q.status='rechazado'), 'total', count(*),
        'previsto', coalesce(sum(v.tax_base) filter (where q.status in ('validado','enviado')),0)::text,
        'contratado', coalesce(sum(v.tax_base) filter (where q.status='aceptado'),0)::text,
        'coste_previsto', coalesce(sum(v.cost_total) filter (where q.status='aceptado'),0)::text))
      from public.quotes q join public.quote_versions v on v.id=q.current_version_id left join public.leads l on l.id=q.lead_id left join public.customers c on c.id=q.customer_id
      where q.organization_id=p_org and coalesce(q.decided_at,q.created_at)>=f and coalesce(q.decided_at,q.created_at)<t and (p_owner is null or q.owner_id=p_owner) and (prov is null or lower(coalesce(l.province,c.province))=prov)
        and (p_work is null or exists (select 1 from public.works w where w.id=p_work and w.quote_id=q.id)));
  end if;
  if app.has_perm(p_org,'works:read') then
    r := r || jsonb_build_object('obras', (select jsonb_build_object('activas', count(*) filter (where status='activa'), 'pendientes', count(*) filter (where status='pendiente'), 'pausadas', count(*) filter (where status='pausada'),
        'finalizadas', count(*) filter (where status='finalizada'), 'avance_medio', round(avg(progress) filter (where status='activa'),1))
      from public.works w where organization_id=p_org and (p_owner is null or manager_id=p_owner) and (prov is null or lower(province)=prov) and (p_work is null or id=p_work) and (p_work_status is null or status=p_work_status)),
      'incidencias', (select jsonb_build_object('abiertas', count(*), 'graves', count(*) filter (where severity in ('alta','critica'))) from public.incidents i join public.works w on w.id=i.work_id
        where i.organization_id=p_org and i.status in ('abierta','en_curso') and (p_owner is null or i.assignee_id=p_owner) and (prov is null or lower(w.province)=prov) and (p_work is null or i.work_id=p_work) and (p_work_status is null or w.status=p_work_status)),
      'obras_activas', (select coalesce(jsonb_agg(x),'[]') from (select id, code, name, progress, planned_end, (public.work_status(id)->>'retrasada')::boolean retrasada from public.works
        where organization_id=p_org and status=coalesce(p_work_status,'activa') and (p_owner is null or manager_id=p_owner) and (prov is null or lower(province)=prov) and (p_work is null or id=p_work) order by planned_end nulls last limit 8) x));
  end if;
  if app.has_perm(p_org,'tasks:read') then
    r := r || (select jsonb_build_object('tareas', jsonb_build_object('abiertas', count(*), 'atrasadas', count(*) filter (where due_date<hoy))) from public.tasks tk
      where organization_id=p_org and status not in ('hecha','cancelada') and (p_owner is null or assignee_id=p_owner) and (p_work is null or work_id=p_work)
        and (prov is null or exists (select 1 from public.works w where w.id=tk.work_id and lower(w.province)=prov) or exists (select 1 from public.leads l where l.id=tk.lead_id and lower(l.province)=prov)));
  end if;
  if app.has_perm(p_org,'admin:read') then
    r := r || (select jsonb_build_object('facturas', jsonb_build_object(
        'facturado', coalesce(sum(net_amount) filter (where direction='emitida' and issue_date between p_from and p_to),0)::text,
        'cobrado', coalesce(sum(paid_amount) filter (where direction='emitida' and paid_at between p_from and p_to),0)::text,
        'pendiente_cobro', coalesce(sum(total_amount-paid_amount) filter (where direction='emitida' and issue_date between p_from and p_to),0)::text,
        'vencidas', count(*) filter (where due_date<hoy and pending_amount>0)))
      from public.invoices_metadata i left join public.works w on w.id=i.work_id where i.organization_id=p_org and (p_work is null or i.work_id=p_work) and (prov is null or lower(w.province)=prov) and (p_owner is null or w.manager_id=p_owner) and (p_work_status is null or w.status=p_work_status));
  end if;
  if app.has_perm(p_org,'costs:read') then
    r := r || (select jsonb_build_object('costes', jsonb_build_object('estimado', coalesce(sum(amount) filter (where kind='estimado'),0)::text, 'comprometido', coalesce(sum(amount) filter (where kind='comprometido'),0)::text, 'real', coalesce(sum(amount) filter (where kind='real'),0)::text))
      from public.project_costs c left join public.works w on w.id=c.work_id where c.organization_id=p_org and c.cost_date between p_from and p_to and (p_work is null or c.work_id=p_work) and (prov is null or lower(w.province)=prov) and (p_owner is null or w.manager_id=p_owner) and (p_work_status is null or w.status=p_work_status));
  end if;
  return r;
end $$;

-- ============ Alta de organización (solo servidor) ============
create function public.bootstrap_organization(p_name text, p_legal text default null, p_demo boolean default false) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare o uuid; a uuid;
begin
  insert into public.organizations(name, legal_name, is_demo) values (p_name, p_legal, p_demo) returning id into o;
  insert into public.roles(organization_id, key, name, is_system, permissions) values
    (o,'administrador','Administrador',true,'{*}'),
    (o,'comercial','Comercial',true,'{crm:read,crm:write,crm:delete,crm:send,catalog:read,quotes:read,quotes:write,quotes:send,works:read,tasks:read,tasks:write,documents:read,documents:write,reports:read,reports:export,assistant:use}'),
    (o,'jefe_obra','Jefe de obra',true,'{works:read,works:write,tasks:read,tasks:write,tasks:delete,purchases:read,purchases:write,costs:read,costs:write,quotes:read,catalog:read,documents:read,documents:write,reports:read,reports:export,assistant:use}'),
    (o,'administracion','Administración',true,'{crm:read,quotes:read,works:read,tasks:read,tasks:write,catalog:read,catalog:write,purchases:read,purchases:write,purchases:delete,costs:read,costs:write,costs:delete,admin:read,admin:write,admin:delete,documents:read,documents:write,documents:delete,documents:restricted,automations:read,reports:read,reports:export,assistant:use}'),
    (o,'lectura','Solo lectura',true,'{crm:read,quotes:read,works:read,tasks:read,catalog:read,purchases:read,costs:read,admin:read,documents:read,reports:read}');
  select id into a from public.roles where organization_id=o and key='administrador';
  insert into public.pipeline_stages(organization_id,key,name,position,kind) values
    (o,'nuevo','Nuevo',1,'abierta'),(o,'calificado','Calificado',2,'abierta'),(o,'contactado','Contactado',3,'abierta'),(o,'visita','Visita',4,'abierta'),
    (o,'presupuesto','Presupuesto',5,'abierta'),(o,'negociacion','Negociación',6,'abierta'),(o,'ganado','Ganado',7,'ganada'),(o,'perdido','Perdido',8,'perdida');
  insert into public.scoring_rules(organization_id,name,field,operator,value,points) values
    (o,'Zona de captación e importe mínimo','zona','en_zona_con_minimo',null,30),
    (o,'Urgencia alta','urgency','igual','alta',15),(o,'Interés alto confirmado','interest_level','igual','alto',25),
    (o,'Interés bajo confirmado','interest_level','igual','bajo',-20),
    (o,'Reforma integral','reform_type','igual','integral',10),(o,'Ficha completa (≥ 80 %)','completitud','mayor_igual','80',20);
  insert into public.integration_connections(organization_id,provider) select o, unnest(array['email','whatsapp','calendario','almacenamiento','facturacion','n8n']);
  perform app.audit(o,'organizacion.creada','organizations',o::text,'{}');
  return jsonb_build_object('organization_id', o, 'admin_role_id', a);
end $$;

-- ============ Permisos de ejecución ============
grant execute on function public.create_lead(uuid,jsonb,text), public.anonymize_lead(uuid), public.queue_communication(uuid), public.approve_campaign(uuid), public.campaign_audience(uuid), public.launch_campaign(uuid),
  public.approve_price_item(uuid,boolean), public.quote_transition(uuid,text,text), public.quote_new_version(uuid), public.create_quote_with_lines(uuid,text,uuid,uuid,jsonb), public.create_work_from_quote(uuid,text),
  public.work_status(uuid), public.purchase_order_transition(uuid,text), public.search_documents(uuid,text,extensions.vector,uuid,int),
  public.set_rule_enabled(uuid,boolean), public.run_rule_now(uuid), public.retry_job(uuid), public.claim_action(uuid), public.reject_action(uuid), public.dashboard_metrics(uuid,date,date,uuid,text,uuid,text)
  to authenticated, service_role;
grant execute on function public.register_document_version(uuid,text,text,text,bigint,text,uuid), public.schedule_due_jobs(), public.claim_jobs(int), public.finish_job(uuid,boolean,text,jsonb,boolean),
  public.rule_targets(uuid), public.apply_rule(uuid,jsonb,text,text), public.expire_quotes(uuid), public.apply_retention(uuid), public.bootstrap_organization(text,text,boolean) to service_role;
