-- Fase 10 (ajuste): las guardias de permisos no aplican al backend de confianza.
-- El cliente admin (service_role) y la conexión directa de los scripts (sesión postgres) no tienen
-- auth.uid(), así que has_capability() es falso y las guardias los bloqueaban. Aquí solo se omiten
-- las verificaciones de PERMISO; las de integridad (transiciones, motivos, foto de solución,
-- semana existente) siguen aplicando a todos. anon no es de confianza.
-- Fuente: docs/04b_BASE_DE_DATOS_OPERACION.md §2.0

create or replace function public.is_trusted_backend()
returns boolean language sql stable as $$
  select session_user = 'postgres' or coalesce(auth.role(), '') = 'service_role'
$$;

create or replace function public.guard_incident_update()
returns trigger language plpgsql security definer set search_path = public as $$
declare
  trusted boolean := public.is_trusted_backend();
  can_manage boolean := trusted or public.has_capability('incidencias.gestionar') or public.has_capability('datos.cargar');
begin
  new.updated_at := now();

  if new.status is distinct from old.status then
    if not public.incident_transition_allowed(old.status, new.status) then
      raise exception 'Transición no permitida: % → %', old.status, new.status using errcode = 'P0001';
    end if;
    if new.status in ('REJECTED') or (new.status = 'OPEN') then
      if new.status_reason is null or new.status_reason = old.status_reason then
        raise exception 'Escribe el motivo del cambio de estado' using errcode = 'P0001';
      end if;
    end if;
    if new.status = 'IN_REVIEW' and not exists (
      select 1 from public.incident_photos where incident_id = new.id and kind = 'solucion'
    ) then
      raise exception 'Sube al menos una foto de la solución para enviar a revisión' using errcode = 'P0001';
    end if;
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

create or replace function public.guard_user_update()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  new.updated_at := now();
  if public.is_trusted_backend() then
    return new;
  end if;
  if not public.has_capability('equipo.gestionar')
     and (new.role_id is distinct from old.role_id or new.is_active is distinct from old.is_active
          or new.email is distinct from old.email or new.organization_id is distinct from old.organization_id) then
    raise exception 'No tienes permiso para cambiar esos campos' using errcode = '42501';
  end if;
  if new.id = auth.uid() and new.is_active = false then
    raise exception 'No puedes desactivar tu propia cuenta' using errcode = 'P0001';
  end if;
  return new;
end $$;

create or replace function public.apply_progress_capture()
returns trigger language plpgsql security definer set search_path = public as $$
declare prev numeric(5,2);
begin
  if not public.is_trusted_backend() and not public.has_capability('avance.capturar') then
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
