-- Fase 14 (ajuste): el backend de confianza puede regresar una semana capturada a su valor del CSV.
-- guard_schedule_update conserva el avance capturado en el panel cuando el CSV intenta
-- sobrescribirlo (decisión de la Fase 10). Eso debe valer para los usuarios, pero el backend
-- (service_role: reinicio, pruebas, mantenimiento) necesita poder restaurar una semana.
-- Fuente: docs/04b_BASE_DE_DATOS_OPERACION.md §2.0 y §2.8
create or replace function public.guard_schedule_update()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  if old.actual_source = 'panel' and new.actual_source = 'csv' and not public.is_trusted_backend() then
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
revoke execute on function public.guard_schedule_update() from public, anon, authenticated;
