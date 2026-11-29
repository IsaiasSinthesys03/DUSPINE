-- Fase 16: cada usuario puede borrar sus propias notificaciones (limpieza de las de más de 90 días al
-- abrir la página de notificaciones, docs/modulos/M12_TIEMPO_REAL_NOTIFICACIONES.md §2).
create policy notifications_delete on public.notifications for delete using (user_id = auth.uid());
