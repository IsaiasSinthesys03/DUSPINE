-- Fase 15: capacidad propia para costos de incidencias (incidencias.costos).
-- Antes los costos iban ligados a incidencias.gestionar; un rol personalizado como "Supervisor"
-- necesita gestionar incidencias (asignar, cambiar estado) sin ver ni editar costos.
-- Gerente y Residente reciben incidencias.costos en el seed: para ellos nada cambia.
-- La edición de costos (estimado y real) la valida este trigger; la carga por CSV (datos.cargar)
-- y el backend de confianza siguen pudiendo escribirlos.
-- Fuente: docs/04b_BASE_DE_DATOS_OPERACION.md §5 y docs/modulos/M11_USUARIOS_ROLES_CONFIG.md
create or replace function public.guard_incident_update()
returns trigger language plpgsql security definer set search_path = public as $$
declare
  trusted boolean := public.is_trusted_backend();
  can_manage boolean := trusted or public.has_capability('incidencias.gestionar') or public.has_capability('datos.cargar');
  can_costs boolean := trusted or public.has_capability('incidencias.costos') or public.has_capability('datos.cargar');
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

  if not can_costs and (new.actual_cost is distinct from old.actual_cost or new.estimated_cost is distinct from old.estimated_cost) then
    raise exception 'No tienes permiso para cambiar los costos' using errcode = '42501';
  end if;

  if not can_manage then
    if new.assigned_to is distinct from old.assigned_to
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
revoke execute on function public.guard_incident_update() from public, anon, authenticated;

-- Al registrar desde el panel, quien no tiene incidencias.costos no fija costo estimado
create or replace function public.guard_incident_insert_costs()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  if new.source = 'panel' and new.estimated_cost <> 0
     and not public.is_trusted_backend() and not public.has_capability('incidencias.costos') then
    raise exception 'No tienes permiso para fijar costos' using errcode = '42501';
  end if;
  return new;
end $$;
revoke execute on function public.guard_incident_insert_costs() from public, anon, authenticated;
create trigger incidents_guard_insert_costs before insert on public.incidents
  for each row execute function public.guard_incident_insert_costs();
