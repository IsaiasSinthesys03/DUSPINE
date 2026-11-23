-- ============================================================
-- Duspine – medición del Hito 2 (decisión del 2026-11-23)
-- docs/02_ARQUITECTURA.md §4.5
-- ============================================================

-- 1. Nuevo tipo de registro: ida y vuelta de red hacia Supabase (sin meta de 200 ms)
alter table public.ai_usage_logs drop constraint ai_usage_logs_task_type_check;
alter table public.ai_usage_logs add constraint ai_usage_logs_task_type_check
  check (task_type in ('risk_rule','query_embedding','vector_search','chat','document_processing','network_roundtrip'));

-- 2. Envolvente de match_document_chunks que mide el tiempo dentro de PostgreSQL.
--    match_document_chunks conserva su firma y su nombre.
--    Devuelve: { "search_ms": 12.34, "chunks": [ {chunk_id, document_id, file_name, project_id,
--                page_number, content, similarity}, ... ] }
create or replace function public.match_document_chunks_timed(
  query_embedding extensions.vector(1024),
  match_count int default 3,
  filter_project_id uuid default null
)
returns jsonb
language plpgsql volatile security invoker set search_path = public, extensions as $$
declare
  t0 timestamptz;
  chunks jsonb;
begin
  -- clock_timestamp() avanza durante la transacción (now() no)
  t0 := clock_timestamp();
  select coalesce(jsonb_agg(to_jsonb(m) order by m.similarity desc), '[]'::jsonb)
    into chunks
    from public.match_document_chunks(query_embedding, match_count, filter_project_id) as m;
  return jsonb_build_object(
    'search_ms', round((extract(epoch from (clock_timestamp() - t0)) * 1000)::numeric, 2),
    'chunks', chunks
  );
end;
$$;
