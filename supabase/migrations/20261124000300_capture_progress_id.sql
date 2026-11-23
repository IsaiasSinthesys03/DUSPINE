-- Fase 10 (ajuste): capture_progress recibe el id de la captura.
-- Las fotos de avance se suben a {org}/{obra}/avance/{semana}/{captura}/… ANTES de llamar a la RPC,
-- así que el navegador genera el id (crypto.randomUUID()) y lo usa en la ruta y en la llamada.
-- Fuente: docs/04b_BASE_DE_DATOS_OPERACION.md §2.8
drop function if exists public.capture_progress(uuid, int, numeric, text, jsonb);

create or replace function public.capture_progress(
  p_capture uuid, p_project uuid, p_week int, p_actual numeric, p_note text, p_photos jsonb
) returns uuid language plpgsql security invoker set search_path = public as $$
declare ph jsonb;
begin
  if jsonb_array_length(coalesce(p_photos, '[]'::jsonb)) not between 1 and 5 then
    raise exception 'Agrega de 1 a 5 fotos de avance' using errcode = 'P0001';
  end if;
  insert into public.progress_captures (id, project_id, week, actual_progress, note)
  values (p_capture, p_project, p_week, p_actual, nullif(btrim(p_note), ''));
  for ph in select * from jsonb_array_elements(p_photos) loop
    insert into public.progress_photos (capture_id, project_id, week, storage_path, mime_type, size_bytes, width, height, caption)
    values (p_capture, p_project, p_week, ph->>'path', ph->>'mime', (ph->>'size')::int,
            (ph->>'width')::int, (ph->>'height')::int, nullif(ph->>'caption', ''));
  end loop;
  return p_capture;
end $$;
