-- Fase 10: Realtime. Fuente: docs/04b_BASE_DE_DATOS_OPERACION.md §4
-- Realtime respeta la RLS de select: cada usuario solo recibe filas de su organización
-- (y en notifications, solo las suyas).
alter publication supabase_realtime add table public.incidents;
alter publication supabase_realtime add table public.incident_comments;
alter publication supabase_realtime add table public.notifications;
alter publication supabase_realtime add table public.progress_captures;
-- Para recibir la fila anterior en UPDATE (cambio de estado):
alter table public.incidents replica identity full;
