-- Fase 10 (ajuste de seguridad): funciones internas que no deben poder llamarse por RPC.
-- Supabase da EXECUTE a anon y authenticated en toda función nueva de public.
-- Fuente: docs/04b_BASE_DE_DATOS_OPERACION.md §2.0
--
-- • is_trusted_backend: solo la usan los triggers (que corren como su dueño, postgres).
-- • notify_incident: SECURITY DEFINER; por RPC permitiría crear notificaciones con texto libre
--   para usuarios de cualquier organización. Solo la llaman los triggers.
-- • Funciones de trigger: no se pueden ejecutar fuera de un trigger, pero se revoca por higiene
--   (el disparo del trigger no revisa EXECUTE).
-- • capture_progress: solo usuarios autenticados.
-- Se conservan para anon y authenticated: current_org_id, has_capability, is_project_member,
-- can_see_project_incidents (las evalúan las políticas RLS) e incident_transition_allowed (pura).

revoke execute on function public.is_trusted_backend() from public, anon, authenticated;
revoke execute on function public.notify_incident(uuid, text, text, text, uuid) from public, anon, authenticated;

revoke execute on function public.apply_progress_capture()  from public, anon, authenticated;
revoke execute on function public.guard_incident_photo()    from public, anon, authenticated;
revoke execute on function public.guard_incident_update()   from public, anon, authenticated;
revoke execute on function public.guard_progress_photo()    from public, anon, authenticated;
revoke execute on function public.guard_role_update()       from public, anon, authenticated;
revoke execute on function public.guard_schedule_update()   from public, anon, authenticated;
revoke execute on function public.guard_user_update()       from public, anon, authenticated;
revoke execute on function public.log_incident_events()     from public, anon, authenticated;
revoke execute on function public.notify_incident_changes() from public, anon, authenticated;
revoke execute on function public.notify_new_comment()      from public, anon, authenticated;
revoke execute on function public.set_incident_folio()      from public, anon, authenticated;

revoke execute on function public.capture_progress(uuid, uuid, int, numeric, text, jsonb) from public, anon;
grant execute on function public.capture_progress(uuid, uuid, int, numeric, text, jsonb) to authenticated;
