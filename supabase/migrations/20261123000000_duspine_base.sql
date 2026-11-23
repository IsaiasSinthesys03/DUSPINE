-- ============================================================
-- Duspine – esquema base del prototipo (PoC frugal)
-- ============================================================
create extension if not exists vector with schema extensions;
create extension if not exists pgcrypto with schema extensions;

-- ---------- Tablas ----------
create table public.organizations (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  created_at timestamptz not null default now()
);

create table public.roles (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations(id) on delete cascade,
  key text not null check (key in ('gerente','residente','cabo')),
  display_name text not null,
  capabilities text[] not null default '{}',
  unique (organization_id, key)
);

create table public.users (
  id uuid primary key references auth.users(id) on delete cascade,
  organization_id uuid not null references public.organizations(id) on delete cascade,
  role_id uuid not null references public.roles(id),
  full_name text not null,
  email text not null,
  is_active boolean not null default true,
  created_at timestamptz not null default now()
);

-- Funciones auxiliares (después de users, antes de los defaults que las usan)
create or replace function public.current_org_id()
returns uuid language sql stable security definer set search_path = public as $$
  select organization_id from public.users where id = auth.uid()
$$;

create or replace function public.has_capability(cap text)
returns boolean language sql stable security definer set search_path = public as $$
  select exists (
    select 1 from public.users u join public.roles r on r.id = u.role_id
    where u.id = auth.uid() and u.is_active and cap = any(r.capabilities)
  )
$$;

create table public.projects (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations(id) on delete cascade,
  code text not null,
  name text not null,
  location text,
  start_date date,
  end_date date,
  is_active boolean not null default true,
  created_at timestamptz not null default now(),
  unique (organization_id, code)
);

create table public.project_schedule (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null default public.current_org_id() references public.organizations(id) on delete cascade,
  project_id uuid not null references public.projects(id) on delete cascade,
  week int not null check (week between 1 and 52),
  week_start date not null,
  planned_progress numeric(5,2) not null check (planned_progress between 0 and 100),
  actual_progress numeric(5,2) check (actual_progress between 0 and 100),
  updated_at timestamptz not null default now(),
  unique (project_id, week)
);

create table public.incidents (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null default public.current_org_id() references public.organizations(id) on delete cascade,
  project_id uuid not null references public.projects(id) on delete cascade,
  folio int not null,
  occurred_on date not null,
  category text not null check (category in ('MATERIAL','CLIMA','SEGURIDAD','CALIDAD','PROYECTO','MANO_DE_OBRA')),
  priority text not null check (priority in ('NORMAL','CRITICAL')),
  status text not null check (status in ('OPEN','IN_REVIEW','CLOSED')),
  title text not null check (char_length(title) between 3 and 120),
  description text not null check (char_length(description) <= 1000),
  estimated_cost numeric(12,2) not null default 0 check (estimated_cost >= 0),
  created_by uuid references public.users(id),
  created_at timestamptz not null default now(),
  unique (project_id, occurred_on, title)
);

create table public.documents (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null default public.current_org_id() references public.organizations(id) on delete cascade,
  project_id uuid references public.projects(id) on delete set null,
  file_name text not null,
  storage_path text not null,
  mime_type text not null check (mime_type in ('application/pdf','text/plain')),
  size_bytes int not null check (size_bytes <= 10485760),
  status text not null default 'pendiente' check (status in ('pendiente','procesando','listo','error')),
  pages int,
  chunk_count int not null default 0,
  processing_ms numeric(10,2),
  error_message text,
  uploaded_by uuid references public.users(id),
  created_at timestamptz not null default now(),
  processed_at timestamptz,
  unique (organization_id, file_name)
);

create table public.document_chunks (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations(id) on delete cascade,
  document_id uuid not null references public.documents(id) on delete cascade,
  project_id uuid references public.projects(id) on delete set null,
  chunk_index int not null,
  page_number int not null check (page_number >= 1),
  content text not null,
  embedding extensions.vector(1024) not null,
  created_at timestamptz not null default now(),
  unique (document_id, chunk_index)
);

create table public.import_batches (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null default public.current_org_id() references public.organizations(id) on delete cascade,
  kind text not null check (kind in ('programa','incidencias','documentos')),
  file_name text not null,
  total_rows int not null,
  ok_rows int not null,
  error_rows int not null,
  errors jsonb not null default '[]',
  created_by uuid references public.users(id),
  created_at timestamptz not null default now()
);

create table public.ai_usage_logs (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null default public.current_org_id() references public.organizations(id) on delete cascade,
  user_id uuid references public.users(id),
  task_type text not null check (task_type in ('risk_rule','query_embedding','vector_search','chat','document_processing')),
  model text not null,
  latency_ms numeric(10,2) not null,
  tokens_in int,
  tokens_out int,
  success boolean not null,
  used_fallback boolean not null default false,
  error_message text,
  metadata jsonb not null default '{}',
  created_at timestamptz not null default now()
);

-- ---------- Índices ----------
create index on public.project_schedule (organization_id, project_id, week);
create index on public.incidents (organization_id, project_id, status);
create index on public.documents (organization_id, status);
create index on public.document_chunks (organization_id, project_id);
create index document_chunks_embedding_hnsw on public.document_chunks
  using hnsw (embedding extensions.vector_cosine_ops);
create index on public.ai_usage_logs (organization_id, task_type, created_at desc);

-- ---------- Búsqueda vectorial ----------
create or replace function public.match_document_chunks(
  query_embedding extensions.vector(1024),
  match_count int default 3,
  filter_project_id uuid default null
)
returns table (
  chunk_id uuid, document_id uuid, file_name text, project_id uuid,
  page_number int, content text, similarity float
)
language sql stable security invoker set search_path = public, extensions as $$
  select c.id, c.document_id, d.file_name, c.project_id, c.page_number, c.content,
         1 - (c.embedding <=> query_embedding) as similarity
  from public.document_chunks c
  join public.documents d on d.id = c.document_id
  where c.organization_id = public.current_org_id()
    and (filter_project_id is null or c.project_id = filter_project_id)
  order by c.embedding <=> query_embedding
  limit match_count
$$;

-- ---------- RLS ----------
alter table public.organizations     enable row level security;
alter table public.roles             enable row level security;
alter table public.users             enable row level security;
alter table public.projects          enable row level security;
alter table public.project_schedule  enable row level security;
alter table public.incidents         enable row level security;
alter table public.documents         enable row level security;
alter table public.document_chunks   enable row level security;
alter table public.import_batches    enable row level security;
alter table public.ai_usage_logs     enable row level security;

create policy org_select on public.organizations for select using (id = public.current_org_id());
create policy roles_select on public.roles for select using (organization_id = public.current_org_id());
create policy users_select on public.users for select using (organization_id = public.current_org_id());
create policy projects_select on public.projects for select using (organization_id = public.current_org_id());

-- Datos cargables: leer = misma organización; escribir = permiso datos.cargar; borrar = datos.eliminar
create policy schedule_select on public.project_schedule for select using (organization_id = public.current_org_id());
create policy schedule_insert on public.project_schedule for insert with check (organization_id = public.current_org_id() and public.has_capability('datos.cargar'));
create policy schedule_update on public.project_schedule for update using (organization_id = public.current_org_id() and public.has_capability('datos.cargar'));
create policy schedule_delete on public.project_schedule for delete using (organization_id = public.current_org_id() and public.has_capability('datos.eliminar'));

create policy incidents_select on public.incidents for select using (organization_id = public.current_org_id());
create policy incidents_insert on public.incidents for insert with check (organization_id = public.current_org_id() and public.has_capability('datos.cargar'));
create policy incidents_update on public.incidents for update using (organization_id = public.current_org_id() and public.has_capability('datos.cargar'));
create policy incidents_delete on public.incidents for delete using (organization_id = public.current_org_id() and public.has_capability('datos.eliminar'));

create policy documents_select on public.documents for select using (organization_id = public.current_org_id());
create policy documents_insert on public.documents for insert with check (organization_id = public.current_org_id() and public.has_capability('datos.cargar'));
create policy documents_update on public.documents for update using (organization_id = public.current_org_id() and public.has_capability('documentos.procesar'));
create policy documents_delete on public.documents for delete using (organization_id = public.current_org_id() and public.has_capability('datos.eliminar'));

-- Los fragmentos los escribe el servidor con service_role (omite RLS); los usuarios solo leen
create policy chunks_select on public.document_chunks for select using (organization_id = public.current_org_id());

create policy batches_select on public.import_batches for select using (organization_id = public.current_org_id());
create policy batches_insert on public.import_batches for insert with check (organization_id = public.current_org_id() and public.has_capability('datos.cargar'));

create policy usage_select on public.ai_usage_logs for select using (organization_id = public.current_org_id() and public.has_capability('metricas.ver'));
create policy usage_insert on public.ai_usage_logs for insert with check (organization_id = public.current_org_id());

-- ---------- Storage ----------
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('documentos', 'documentos', false, 10485760, array['application/pdf','text/plain'])
on conflict (id) do nothing;

create policy docs_storage_select on storage.objects for select
  using (bucket_id = 'documentos' and (storage.foldername(name))[1] = public.current_org_id()::text);
create policy docs_storage_insert on storage.objects for insert
  with check (bucket_id = 'documentos' and (storage.foldername(name))[1] = public.current_org_id()::text
              and public.has_capability('datos.cargar'));
create policy docs_storage_delete on storage.objects for delete
  using (bucket_id = 'documentos' and (storage.foldername(name))[1] = public.current_org_id()::text
         and public.has_capability('datos.eliminar'));
