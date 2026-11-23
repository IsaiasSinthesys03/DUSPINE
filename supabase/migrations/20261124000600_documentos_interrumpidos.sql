-- Recuperación de documentos interrumpidos (investigación de la falla de documentos.spec.ts).
-- Si la petición se corta a mitad de un documento (la laptop entra en espera, el servidor se
-- reinicia o se cierra la pestaña), el documento quedaba en 'procesando' para siempre y
-- "Procesar documentos pendientes" no lo volvía a tomar. Con la hora de inicio, uno que lleve
-- más de 3 minutos en 'procesando' se considera interrumpido y se vuelve a reservar.
alter table public.documents add column if not exists processing_started_at timestamptz;
