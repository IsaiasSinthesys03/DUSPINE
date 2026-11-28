-- Fase 15 (decisión): la base también bloquea la LECTURA de costos de incidencias.
-- La RLS filtra filas, no columnas; por eso se usan privilegios por columna:
--   • authenticated (y anon) pueden leer todas las columnas de incidents excepto estimated_cost y
--     actual_cost. Un select directo de esas columnas falla con "permission denied".
--   • Los costos se sirven con public.incident_costs(), SECURITY DEFINER con search_path fijo, que
--     exige incidencias.costos, la organización del usuario y que pueda ver la incidencia.
-- Escribir costos sigue igual (privilegio de INSERT/UPDATE de tabla + guard_incident_update).
-- Los triggers y el backend de confianza (service_role) no se ven afectados.
-- Solo incidents tiene columnas de costo; los totales de obra se calculan en el servidor con esta
-- función. Fuente: docs/04b_BASE_DE_DATOS_OPERACION.md §3.1 y docs/modulos/M8_INCIDENCIAS.md §3.5

revoke select on public.incidents from anon, authenticated;
grant select (
  id, organization_id, project_id, folio, occurred_on, category, priority, status, title, description,
  created_by, created_at, source, location_note, assigned_to, assigned_at, closed_at, closed_by,
  status_reason, updated_at
) on public.incidents to authenticated;

create or replace function public.incident_costs(p_incident_ids uuid[] default null, p_project uuid default null)
returns table (incident_id uuid, project_id uuid, status text, estimated_cost numeric, actual_cost numeric)
language plpgsql stable security definer set search_path = public as $$
begin
  if not public.has_capability('incidencias.costos') then
    raise exception 'No tienes permiso para ver costos' using errcode = '42501';
  end if;
  return query
    select i.id, i.project_id, i.status, i.estimated_cost, i.actual_cost
      from public.incidents i
     where i.organization_id = public.current_org_id()
       and public.can_see_project_incidents(i.project_id)
       and (p_incident_ids is null or i.id = any(p_incident_ids))
       and (p_project is null or i.project_id = p_project);
end $$;

revoke execute on function public.incident_costs(uuid[], uuid) from public, anon;
grant execute on function public.incident_costs(uuid[], uuid) to authenticated;
