-- Fase 15 (ajuste): la carga de incidencias por CSV con los costos protegidos (001000).
-- INSERT ... ON CONFLICT DO UPDATE exige SELECT sobre las columnas que actualiza; como
-- estimated_cost ya no se puede leer, el upsert directo de PostgREST falla con
-- "permission denied for table incidents". Esta función hace el upsert como su dueño, con las
-- mismas reglas que la RLS de incidents_insert para el CSV: datos.cargar, organización del usuario,
-- obras de la organización y source = 'csv'. Los triggers (folio, historial, guardias) siguen corriendo.
-- Fuente: docs/04b_BASE_DE_DATOS_OPERACION.md §3.1 y docs/modulos/M2_CARGA_DE_DATOS.md
create or replace function public.import_incidents_csv(p_rows jsonb)
returns integer language plpgsql security definer set search_path = public as $$
declare
  org uuid := public.current_org_id();
  n integer;
begin
  if org is null or not public.has_capability('datos.cargar') then
    raise exception 'No tienes permiso para cargar datos' using errcode = '42501';
  end if;
  if jsonb_typeof(p_rows) <> 'array' or jsonb_array_length(p_rows) > 1000 then
    raise exception 'Filas no válidas' using errcode = 'P0001';
  end if;
  if exists (
    select 1 from jsonb_array_elements(p_rows) r
     where not exists (select 1 from public.projects p where p.id = (r->>'project_id')::uuid and p.organization_id = org)
  ) then
    raise exception 'Alguna obra no pertenece a la organización' using errcode = '42501';
  end if;

  insert into public.incidents (organization_id, project_id, folio, occurred_on, category, priority, status,
                                title, description, estimated_cost, source, created_by)
  select org, (r->>'project_id')::uuid, (r->>'folio')::int, (r->>'occurred_on')::date, r->>'category',
         r->>'priority', r->>'status', r->>'title', r->>'description', coalesce((r->>'estimated_cost')::numeric, 0),
         'csv', auth.uid()
    from jsonb_array_elements(p_rows) r
  on conflict (project_id, occurred_on, title) do update
     set category = excluded.category,
         priority = excluded.priority,
         status = excluded.status,
         description = excluded.description,
         estimated_cost = excluded.estimated_cost,
         folio = public.incidents.folio  -- el folio de una incidencia existente no cambia
   where public.incidents.source = 'csv'  -- nunca convierte ni toca una incidencia del panel
  ;
  get diagnostics n = row_count;
  return n;
end $$;
revoke execute on function public.import_incidents_csv(jsonb) from public, anon;
grant execute on function public.import_incidents_csv(jsonb) to authenticated;
