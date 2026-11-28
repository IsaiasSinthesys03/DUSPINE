-- Fase 15: borrar un usuario de Auth no debe fallar por registros históricos que lo mencionan.
-- En el panel los usuarios no se borran (se desactivan), pero las pruebas y el mantenimiento sí
-- borran cuentas temporales. Estas 4 llaves no tenían ON DELETE y bloqueaban el borrado
-- ("Database error deleting user"): el historial se conserva sin el autor (set null).
alter table public.ai_usage_logs drop constraint ai_usage_logs_user_id_fkey,
  add constraint ai_usage_logs_user_id_fkey foreign key (user_id) references public.users(id) on delete set null;
alter table public.incidents drop constraint incidents_created_by_fkey,
  add constraint incidents_created_by_fkey foreign key (created_by) references public.users(id) on delete set null;
alter table public.documents drop constraint documents_uploaded_by_fkey,
  add constraint documents_uploaded_by_fkey foreign key (uploaded_by) references public.users(id) on delete set null;
alter table public.import_batches drop constraint import_batches_created_by_fkey,
  add constraint import_batches_created_by_fkey foreign key (created_by) references public.users(id) on delete set null;
