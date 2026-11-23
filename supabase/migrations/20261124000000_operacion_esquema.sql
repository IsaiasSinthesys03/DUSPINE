-- Fase 10: esquema de operación. Fuente: docs/04b_BASE_DE_DATOS_OPERACION.md §2
-- ============================================================
-- Duspine – Operación (Fases 10–17). Esquema.
-- ============================================================

-- ---------- 2.1 Roles: claves libres para roles personalizados ----------
alter table public.roles drop constraint if exists roles_key_check;
alter table public.roles add constraint roles_key_check check (key ~ '^[a-z][a-z0-9_]{2,29}$');
alter table public.roles add column if not exists is_system boolean not null default false;
alter table public.roles add column if not exists updated_at timestamptz not null default now();
update public.roles set is_system = true where key in ('gerente','residente','cabo');

-- ---------- 2.2 Usuarios y organización ----------
alter table public.users add column if not exists phone text check (phone is null or phone ~ '^[0-9+ ()-]{7,20}$');
alter table public.users add column if not exists updated_at timestamptz not null default now();
-- Las cuentas creadas por el gerente (M11) entran con contraseña temporal y deben cambiarla
alter table public.users add column if not exists must_change_password boolean not null default false;
alter table public.organizations add column if not exists updated_at timestamptz not null default now();

-- ---------- 2.3 Obras ----------
alter table public.projects add column if not exists phase text
  check (phase is null or phase in ('PRELIMINARES','CIMENTACION','ESTRUCTURA','INSTALACIONES','ACABADOS','ENTREGA'));
alter table public.projects add column if not exists contingency_budget numeric(14,2) not null default 0
  check (contingency_budget >= 0);
alter table public.projects add column if not exists created_by uuid references public.users(id) on delete set null;
alter table public.projects add column if not exists updated_at timestamptz not null default now();
alter table public.projects add constraint projects_dates_valid
  check (start_date is null or end_date is null or end_date >= start_date);
alter table public.projects add constraint projects_code_format check (code ~ '^[A-Z0-9]{1,8}$');

create table public.project_members (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null default public.current_org_id() references public.organizations(id) on delete cascade,
  project_id uuid not null references public.projects(id) on delete cascade,
  user_id uuid not null references public.users(id) on delete cascade,
  assigned_by uuid references public.users(id) on delete set null default auth.uid(),
  assigned_at timestamptz not null default now(),
  unique (project_id, user_id)
);
create index on public.project_members (organization_id, user_id);

-- ¿El usuario actual pertenece a la obra?
create or replace function public.is_project_member(p_project uuid)
returns boolean language sql stable security definer set search_path = public as $$
  select exists (
    select 1 from public.project_members
    where project_id = p_project and user_id = auth.uid()
  )
$$;

-- ¿Puede ver las incidencias de la obra? Quien gestiona o carga datos ve todas;
-- los demás (cabo y roles sin esos permisos) solo las de obras donde es miembro.
create or replace function public.can_see_project_incidents(p_project uuid)
returns boolean language sql stable security definer set search_path = public as $$
  select public.has_capability('incidencias.gestionar')
      or public.has_capability('datos.cargar')
      or public.is_project_member(p_project)
$$;

-- ---------- 2.4 Incidencias: columnas de operación ----------
alter table public.incidents add column if not exists source text not null default 'csv'
  check (source in ('csv','panel'));
alter table public.incidents add column if not exists location_note text
  check (location_note is null or char_length(location_note) <= 120);
alter table public.incidents add column if not exists assigned_to uuid references public.users(id) on delete set null;
alter table public.incidents add column if not exists assigned_at timestamptz;
alter table public.incidents add column if not exists actual_cost numeric(12,2) check (actual_cost is null or actual_cost >= 0);
alter table public.incidents add column if not exists closed_at timestamptz;
alter table public.incidents add column if not exists closed_by uuid references public.users(id) on delete set null;
alter table public.incidents add column if not exists status_reason text
  check (status_reason is null or char_length(status_reason) between 5 and 500);
alter table public.incidents add column if not exists updated_at timestamptz not null default now();

alter table public.incidents drop constraint if exists incidents_status_check;
alter table public.incidents add constraint incidents_status_check
  check (status in ('OPEN','IN_REVIEW','CLOSED','REJECTED'));

create index on public.incidents (organization_id, assigned_to) where assigned_to is not null;
create index on public.incidents (organization_id, source);

-- Folio por obra para incidencias del panel (las del CSV ya traen el suyo).
-- Bloqueo por obra para que dos registros simultáneos no tomen el mismo folio.
create or replace function public.set_incident_folio()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  if new.folio is null then
    perform pg_advisory_xact_lock(hashtext(new.project_id::text));
    select coalesce(max(folio), 0) + 1 into new.folio from public.incidents where project_id = new.project_id;
  end if;
  return new;
end $$;
alter table public.incidents alter column folio drop not null;
create trigger incidents_set_folio before insert on public.incidents
  for each row execute function public.set_incident_folio();
-- folio sigue siendo obligatorio después del trigger:
alter table public.incidents add constraint incidents_folio_required check (folio is not null) not valid;
alter table public.incidents validate constraint incidents_folio_required;

-- Transiciones válidas (misma tabla que features/incidencias/transitions.ts)
create or replace function public.incident_transition_allowed(p_from text, p_to text)
returns boolean language sql immutable as $$
  select (p_from, p_to) in (
    ('OPEN','IN_REVIEW'), ('OPEN','REJECTED'),
    ('IN_REVIEW','CLOSED'), ('IN_REVIEW','OPEN'), ('IN_REVIEW','REJECTED'),
    ('CLOSED','OPEN'), ('REJECTED','OPEN')
  )
$$;

-- Guardia de cambios: transiciones, motivos y columnas que solo cambia quien gestiona
create or replace function public.guard_incident_update()
returns trigger language plpgsql security definer set search_path = public as $$
declare
  can_manage boolean := public.has_capability('incidencias.gestionar') or public.has_capability('datos.cargar');
begin
  new.updated_at := now();

  if new.status is distinct from old.status then
    if not public.incident_transition_allowed(old.status, new.status) then
      raise exception 'Transición no permitida: % → %', old.status, new.status using errcode = 'P0001';
    end if;
    -- Rechazar, devolver a abierta o reabrir exige motivo
    if new.status in ('REJECTED') or (new.status = 'OPEN') then
      if new.status_reason is null or new.status_reason = old.status_reason then
        raise exception 'Escribe el motivo del cambio de estado' using errcode = 'P0001';
      end if;
    end if;
    -- Pasar a revisión exige al menos una foto de solución
    if new.status = 'IN_REVIEW' and not exists (
      select 1 from public.incident_photos where incident_id = new.id and kind = 'solucion'
    ) then
      raise exception 'Sube al menos una foto de la solución para enviar a revisión' using errcode = 'P0001';
    end if;
    -- Solo quien gestiona cierra, rechaza o reabre; el asignado solo envía a revisión
    if not can_manage and not (new.status = 'IN_REVIEW' and old.assigned_to = auth.uid()) then
      raise exception 'No tienes permiso para cambiar el estado' using errcode = '42501';
    end if;
    if new.status in ('CLOSED','REJECTED') then
      new.closed_at := now(); new.closed_by := auth.uid();
    elsif new.status = 'OPEN' then
      new.closed_at := null; new.closed_by := null;
    end if;
  end if;

  if not can_manage then
    if new.assigned_to is distinct from old.assigned_to
       or new.actual_cost is distinct from old.actual_cost
       or new.estimated_cost is distinct from old.estimated_cost
       or new.project_id is distinct from old.project_id
       or new.source is distinct from old.source
       or new.folio is distinct from old.folio then
      raise exception 'No tienes permiso para cambiar esos campos' using errcode = '42501';
    end if;
  end if;

  if new.assigned_to is distinct from old.assigned_to then
    new.assigned_at := case when new.assigned_to is null then null else now() end;
  end if;
  return new;
end $$;
create trigger incidents_guard_update before update on public.incidents
  for each row execute function public.guard_incident_update();

-- ---------- 2.5 Historial de la incidencia ----------
create table public.incident_events (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations(id) on delete cascade,
  incident_id uuid not null references public.incidents(id) on delete cascade,
  event_type text not null check (event_type in ('creada','estado','asignada','costo','editada','foto','comentario')),
  from_value jsonb,
  to_value jsonb,
  note text,
  actor_id uuid references public.users(id) on delete set null,
  created_at timestamptz not null default now()
);
create index on public.incident_events (incident_id, created_at);

create or replace function public.log_incident_events()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  if tg_op = 'INSERT' then
    if new.source = 'panel' then
      insert into public.incident_events (organization_id, incident_id, event_type, to_value, actor_id)
      values (new.organization_id, new.id, 'creada', jsonb_build_object('status', new.status), auth.uid());
    end if;
    return new;
  end if;
  if new.status is distinct from old.status then
    insert into public.incident_events (organization_id, incident_id, event_type, from_value, to_value, note, actor_id)
    values (new.organization_id, new.id, 'estado', to_jsonb(old.status), to_jsonb(new.status),
            case when new.status_reason is distinct from old.status_reason then new.status_reason end, auth.uid());
  end if;
  if new.assigned_to is distinct from old.assigned_to then
    insert into public.incident_events (organization_id, incident_id, event_type, from_value, to_value, actor_id)
    values (new.organization_id, new.id, 'asignada', to_jsonb(old.assigned_to), to_jsonb(new.assigned_to), auth.uid());
  end if;
  if new.actual_cost is distinct from old.actual_cost or new.estimated_cost is distinct from old.estimated_cost then
    insert into public.incident_events (organization_id, incident_id, event_type, from_value, to_value, actor_id)
    values (new.organization_id, new.id, 'costo',
            jsonb_build_object('estimado', old.estimated_cost, 'real', old.actual_cost),
            jsonb_build_object('estimado', new.estimated_cost, 'real', new.actual_cost), auth.uid());
  end if;
  if (new.title, new.description, new.category, new.priority, new.location_note)
     is distinct from (old.title, old.description, old.category, old.priority, old.location_note) then
    insert into public.incident_events (organization_id, incident_id, event_type, actor_id)
    values (new.organization_id, new.id, 'editada', auth.uid());
  end if;
  return new;
end $$;
create trigger incidents_log_events after insert or update on public.incidents
  for each row execute function public.log_incident_events();

-- ---------- 2.6 Comentarios ----------
create table public.incident_comments (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null default public.current_org_id() references public.organizations(id) on delete cascade,
  incident_id uuid not null references public.incidents(id) on delete cascade,
  author_id uuid not null default auth.uid() references public.users(id) on delete cascade,
  body text not null check (char_length(btrim(body)) between 1 and 1000),
  created_at timestamptz not null default now()
);
create index on public.incident_comments (incident_id, created_at);

-- ---------- 2.7 Fotos de incidencias ----------
create table public.incident_photos (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null default public.current_org_id() references public.organizations(id) on delete cascade,
  incident_id uuid not null references public.incidents(id) on delete cascade,
  kind text not null check (kind in ('problema','solucion')),
  storage_path text not null unique,
  mime_type text not null check (mime_type in ('image/jpeg','image/png','image/webp')),
  size_bytes int not null check (size_bytes between 1 and 5242880),
  width int check (width is null or width between 1 and 4000),
  height int check (height is null or height between 1 and 4000),
  uploaded_by uuid not null default auth.uid() references public.users(id) on delete cascade,
  created_at timestamptz not null default now()
);
create index on public.incident_photos (incident_id, kind);

-- Máximo 5 fotos por tipo y la ruta debe estar en la carpeta de la organización y de la incidencia
create or replace function public.guard_incident_photo()
returns trigger language plpgsql security definer set search_path = public as $$
declare inc record;
begin
  select organization_id, project_id into inc from public.incidents where id = new.incident_id;
  if new.storage_path not like inc.organization_id || '/' || inc.project_id || '/incidencias/' || new.incident_id || '/%' then
    raise exception 'Ruta de foto inválida' using errcode = 'P0001';
  end if;
  if (select count(*) from public.incident_photos where incident_id = new.incident_id and kind = new.kind) >= 5 then
    raise exception 'Máximo 5 fotos de % por incidencia', new.kind using errcode = 'P0001';
  end if;
  insert into public.incident_events (organization_id, incident_id, event_type, to_value, actor_id)
  values (inc.organization_id, new.incident_id, 'foto', jsonb_build_object('tipo', new.kind), auth.uid());
  return new;
end $$;
create trigger incident_photos_guard before insert on public.incident_photos
  for each row execute function public.guard_incident_photo();

-- ---------- 2.8 Avance semanal: capturas, fotos y trigger sobre project_schedule ----------
alter table public.project_schedule add column if not exists actual_source text not null default 'csv'
  check (actual_source in ('csv','panel'));
alter table public.project_schedule add column if not exists captured_by uuid references public.users(id) on delete set null;
alter table public.project_schedule add column if not exists captured_at timestamptz;

create table public.progress_captures (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null default public.current_org_id() references public.organizations(id) on delete cascade,
  project_id uuid not null references public.projects(id) on delete cascade,
  week int not null check (week between 1 and 52),
  actual_progress numeric(5,2) not null check (actual_progress between 0 and 100),
  previous_progress numeric(5,2),
  note text check (note is null or char_length(note) <= 500),
  captured_by uuid not null default auth.uid() references public.users(id) on delete cascade,
  captured_at timestamptz not null default now()
);
create index on public.progress_captures (organization_id, project_id, week, captured_at desc);

create table public.progress_photos (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null default public.current_org_id() references public.organizations(id) on delete cascade,
  capture_id uuid not null references public.progress_captures(id) on delete cascade,
  project_id uuid not null references public.projects(id) on delete cascade,
  week int not null check (week between 1 and 52),
  storage_path text not null unique,
  mime_type text not null check (mime_type in ('image/jpeg','image/png','image/webp')),
  size_bytes int not null check (size_bytes between 1 and 5242880),
  width int, height int,
  caption text check (caption is null or char_length(caption) <= 120),
  uploaded_by uuid not null default auth.uid() references public.users(id) on delete cascade,
  created_at timestamptz not null default now()
);
create index on public.progress_photos (project_id, week);

-- Al registrar una captura se actualiza el avance real de esa semana (solo filas existentes).
-- Es la única vía del panel para tocar project_schedule; alimenta la regla de riesgo sin cambiarla.
create or replace function public.apply_progress_capture()
returns trigger language plpgsql security definer set search_path = public as $$
declare prev numeric(5,2);
begin
  if not public.has_capability('avance.capturar') then
    raise exception 'No tienes permiso para capturar avance' using errcode = '42501';
  end if;
  select actual_progress into prev from public.project_schedule
   where project_id = new.project_id and week = new.week and organization_id = new.organization_id
   for update;
  if not found then
    raise exception 'La semana % no está en el programa de la obra', new.week using errcode = 'P0001';
  end if;
  new.previous_progress := prev;
  update public.project_schedule
     set actual_progress = new.actual_progress, actual_source = 'panel',
         captured_by = new.captured_by, captured_at = new.captured_at, updated_at = now()
   where project_id = new.project_id and week = new.week;
  return new;
end $$;
create trigger progress_captures_apply before insert on public.progress_captures
  for each row execute function public.apply_progress_capture();

-- Guardia sobre project_schedule:
-- (a) una captura del panel (cambia actual_progress con origen panel) no puede cambiar semana, fecha ni planeado;
-- (b) una vez capturada en el panel, la semana conserva su avance real y su origen ante la recarga del CSV
--     (el CSV sí actualiza planned_progress y week_start). Si el CSV intenta cambiar actual_progress o
--     regresar el origen a 'csv', se conservan los valores del panel en silencio.
create or replace function public.guard_schedule_update()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  if old.actual_source = 'panel' and new.actual_source = 'csv' then
    new.actual_progress := old.actual_progress;
    new.actual_source   := 'panel';
    new.captured_by     := old.captured_by;
    new.captured_at     := old.captured_at;
  end if;
  if new.actual_source = 'panel' and new.actual_progress is distinct from old.actual_progress and (
       new.week is distinct from old.week
    or new.week_start is distinct from old.week_start
    or new.planned_progress is distinct from old.planned_progress
    or new.project_id is distinct from old.project_id) then
    raise exception 'La captura de avance solo cambia el avance real' using errcode = 'P0001';
  end if;
  return new;
end $$;
create trigger project_schedule_guard before update on public.project_schedule
  for each row execute function public.guard_schedule_update();

-- Fotos de avance: de 1 a 5 por captura, en la carpeta correcta
create or replace function public.guard_progress_photo()
returns trigger language plpgsql security definer set search_path = public as $$
declare cap record;
begin
  select organization_id, project_id, week into cap from public.progress_captures where id = new.capture_id;
  if cap.project_id <> new.project_id or cap.week <> new.week then
    raise exception 'La foto no corresponde a la captura' using errcode = 'P0001';
  end if;
  if new.storage_path not like cap.organization_id || '/' || cap.project_id || '/avance/' || cap.week || '/' || new.capture_id || '/%' then
    raise exception 'Ruta de foto inválida' using errcode = 'P0001';
  end if;
  if (select count(*) from public.progress_photos where capture_id = new.capture_id) >= 5 then
    raise exception 'Máximo 5 fotos por captura de avance' using errcode = 'P0001';
  end if;
  return new;
end $$;
create trigger progress_photos_guard before insert on public.progress_photos
  for each row execute function public.guard_progress_photo();

-- Captura y fotos en una sola transacción (el mínimo de 1 foto se valida aquí).
-- Las imágenes ya se subieron a Storage; si esta función falla, la acción borra esos objetos.
create or replace function public.capture_progress(
  p_project uuid, p_week int, p_actual numeric, p_note text, p_photos jsonb
) returns uuid language plpgsql security invoker set search_path = public as $$
declare cap_id uuid := gen_random_uuid(); ph jsonb;
begin
  if jsonb_array_length(coalesce(p_photos, '[]'::jsonb)) not between 1 and 5 then
    raise exception 'Agrega de 1 a 5 fotos de avance' using errcode = 'P0001';
  end if;
  insert into public.progress_captures (id, project_id, week, actual_progress, note)
  values (cap_id, p_project, p_week, p_actual, nullif(btrim(p_note), ''));
  for ph in select * from jsonb_array_elements(p_photos) loop
    insert into public.progress_photos (capture_id, project_id, week, storage_path, mime_type, size_bytes, width, height, caption)
    values (cap_id, p_project, p_week, ph->>'path', ph->>'mime', (ph->>'size')::int,
            (ph->>'width')::int, (ph->>'height')::int, nullif(ph->>'caption', ''));
  end loop;
  return cap_id;
end $$;

-- ---------- 2.9 Notificaciones ----------
create table public.notifications (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations(id) on delete cascade,
  user_id uuid not null references public.users(id) on delete cascade,
  type text not null check (type in ('asignada','estado','comentario')),
  incident_id uuid references public.incidents(id) on delete cascade,
  project_id uuid references public.projects(id) on delete cascade,
  title text not null check (char_length(title) <= 140),
  body text check (body is null or char_length(body) <= 280),
  read_at timestamptz,
  created_at timestamptz not null default now()
);
create index on public.notifications (user_id, read_at, created_at desc);

-- Destinatarios: creador, asignado y quienes comentaron, sin incluir a quien hizo el cambio
create or replace function public.notify_incident(p_incident uuid, p_type text, p_title text, p_body text, p_only uuid default null)
returns void language plpgsql security definer set search_path = public as $$
declare inc record;
begin
  select id, organization_id, project_id, created_by, assigned_to into inc from public.incidents where id = p_incident;
  insert into public.notifications (organization_id, user_id, type, incident_id, project_id, title, body)
  select inc.organization_id, u, p_type, inc.id, inc.project_id, p_title, p_body
  from (
    select p_only as u where p_only is not null
    union select inc.created_by where p_only is null
    union select inc.assigned_to where p_only is null
    union select author_id from public.incident_comments where incident_id = inc.id and p_only is null
  ) d
  where u is not null and u <> coalesce(auth.uid(), '00000000-0000-0000-0000-000000000000'::uuid)
    and exists (select 1 from public.users x where x.id = u and x.is_active);
end $$;

create or replace function public.notify_incident_changes()
returns trigger language plpgsql security definer set search_path = public as $$
declare lbl text := format('Incidencia %s-%s', (select code from public.projects where id = new.project_id), new.folio);
begin
  if new.assigned_to is distinct from old.assigned_to and new.assigned_to is not null then
    perform public.notify_incident(new.id, 'asignada', lbl || ' asignada a ti', new.title, new.assigned_to);
  end if;
  if new.status is distinct from old.status then
    perform public.notify_incident(new.id, 'estado', lbl || ': ' || new.status, coalesce(new.status_reason, new.title));
  end if;
  return new;
end $$;
create trigger incidents_notify after update on public.incidents
  for each row execute function public.notify_incident_changes();

create or replace function public.notify_new_comment()
returns trigger language plpgsql security definer set search_path = public as $$
declare inc record;
begin
  select i.id, i.folio, p.code into inc from public.incidents i join public.projects p on p.id = i.project_id where i.id = new.incident_id;
  insert into public.incident_events (organization_id, incident_id, event_type, actor_id)
  values (new.organization_id, new.incident_id, 'comentario', new.author_id);
  perform public.notify_incident(new.incident_id, 'comentario',
    format('Comentario en incidencia %s-%s', inc.code, inc.folio), left(new.body, 280));
  return new;
end $$;
create trigger incident_comments_notify after insert on public.incident_comments
  for each row execute function public.notify_new_comment();
