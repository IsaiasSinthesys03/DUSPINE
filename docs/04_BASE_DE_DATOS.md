# 04 – Base de datos del prototipo

El esquema anterior vivía en la nube y no estaba completo en el repositorio, por lo que **se define un esquema nuevo y limpio** en una sola migración. Toma de base las tablas que ya existían (`organizations`, `users`, `roles`, `projects`, `incidents`, `ai_usage_logs`, fragmentos con vectores) y agrega las que pide el prototipo.

Se aplica a un **proyecto nuevo de Supabase en la nube (plan gratuito)** con `npm run db:migrate` (`scripts/db-migrate.mjs`, ver `02_ARQUITECTURA.md` §6.1). Antes de cualquier migración posterior que altere datos: `npm run db:backup`. La tabla de control `public.schema_migrations` la crea el script (con RLS activada y sin políticas), no esta migración.

## 1. Diagrama de entidades

```text
organizations 1─┬─< roles
                ├─< users >─── roles
                ├─< projects 1─┬─< project_schedule     (programa de obra por semana)
                │              ├─< incidents
                │              ├─< documents 1──< document_chunks (vector 1024)
                ├─< import_batches
                └─< ai_usage_logs
```

## 2. Tablas

Convención: nombres de tablas y columnas en inglés; textos visibles en español. Todas las tablas de negocio tienen `organization_id` y RLS.

### 2.1 `organizations`
| Columna | Tipo | Reglas |
|---|---|---|
| id | uuid PK | `gen_random_uuid()` |
| name | text | no nulo |
| created_at | timestamptz | `now()` |

### 2.2 `roles`
| Columna | Tipo | Reglas |
|---|---|---|
| id | uuid PK | |
| organization_id | uuid FK → organizations | no nulo |
| key | text | `gerente` \| `residente` \| `cabo`; único por organización |
| display_name | text | "Gerente", "Residente", "Cabo" |
| capabilities | text[] | permisos de `01_SRS.md` §2.2 |

### 2.3 `users`
| Columna | Tipo | Reglas |
|---|---|---|
| id | uuid PK, FK → auth.users | |
| organization_id | uuid FK | no nulo |
| role_id | uuid FK → roles | no nulo |
| full_name | text | no nulo |
| email | text | no nulo |
| is_active | boolean | `true` |
| created_at | timestamptz | `now()` |

### 2.4 `projects` (obras)
| Columna | Tipo | Reglas |
|---|---|---|
| id | uuid PK | |
| organization_id | uuid FK | |
| code | text | `A`, `B`, `C`…; único por organización; es lo que usan los CSV |
| name | text | |
| location | text | nulo permitido |
| start_date | date | |
| end_date | date | |
| is_active | boolean | `true` |

### 2.5 `project_schedule` (programa de obra)
| Columna | Tipo | Reglas |
|---|---|---|
| id | uuid PK | |
| organization_id | uuid FK | default `current_org_id()` |
| project_id | uuid FK → projects | `on delete cascade` |
| week | int | 1 a 52 |
| week_start | date | |
| planned_progress | numeric(5,2) | 0 a 100 |
| actual_progress | numeric(5,2) | 0 a 100; **nulo** si la semana no ha ocurrido |
| updated_at | timestamptz | |
| | | **único (project_id, week)** |

### 2.6 `incidents`
| Columna | Tipo | Reglas |
|---|---|---|
| id | uuid PK | |
| organization_id | uuid FK | default `current_org_id()` |
| project_id | uuid FK | `on delete cascade` |
| folio | int | consecutivo por obra (lo asigna la importación) |
| occurred_on | date | |
| category | text | `MATERIAL`, `CLIMA`, `SEGURIDAD`, `CALIDAD`, `PROYECTO`, `MANO_DE_OBRA` |
| priority | text | `NORMAL` \| `CRITICAL` |
| status | text | `OPEN` \| `IN_REVIEW` \| `CLOSED` |
| title | text | 3 a 120 caracteres |
| description | text | hasta 1000 caracteres |
| estimated_cost | numeric(12,2) | ≥ 0 |
| created_by | uuid FK → users | |
| created_at | timestamptz | |
| | | **único (project_id, occurred_on, title)** |

### 2.7 `documents`
| Columna | Tipo | Reglas |
|---|---|---|
| id | uuid PK | |
| organization_id | uuid FK | default `current_org_id()` |
| project_id | uuid FK | nulo permitido |
| file_name | text | único por organización |
| storage_path | text | `{organization_id}/{code}/{file_name}` |
| mime_type | text | `application/pdf` \| `text/plain` |
| size_bytes | int | ≤ 10 485 760 |
| status | text | `pendiente` \| `procesando` \| `listo` \| `error` |
| pages | int | nulo hasta procesar |
| chunk_count | int | 0 |
| processing_ms | numeric(10,2) | |
| error_message | text | |
| uploaded_by | uuid FK → users | |
| created_at, processed_at | timestamptz | |

### 2.8 `document_chunks`
| Columna | Tipo | Reglas |
|---|---|---|
| id | uuid PK | |
| organization_id | uuid FK | |
| document_id | uuid FK → documents | `on delete cascade` |
| project_id | uuid FK | copia del documento (para filtrar rápido) |
| chunk_index | int | 0..n |
| page_number | int | ≥ 1 |
| content | text | |
| embedding | vector(1024) | no nulo; índice HNSW coseno |

### 2.9 `import_batches`
| Columna | Tipo | Reglas |
|---|---|---|
| id | uuid PK | |
| organization_id | uuid FK | default `current_org_id()` |
| kind | text | `programa` \| `incidencias` \| `documentos` |
| file_name | text | |
| total_rows, ok_rows, error_rows | int | |
| errors | jsonb | `[{ "fila": 7, "columna": "avance_real", "motivo": "Debe estar entre 0 y 100" }]` |
| created_by | uuid FK → users | |
| created_at | timestamptz | |

### 2.10 `ai_usage_logs`
| Columna | Tipo | Reglas |
|---|---|---|
| id | uuid PK | |
| organization_id | uuid FK | default `current_org_id()` |
| user_id | uuid FK | nulo permitido |
| task_type | text | `risk_rule`, `query_embedding`, `vector_search`, `chat`, `document_processing` |
| model | text | `regla`, `qwen3:1.7b`, `qwen3-embedding:0.6b`, `pgvector`, `respaldo-json` |
| latency_ms | numeric(10,2) | |
| tokens_in, tokens_out | int | nulo permitido |
| success | boolean | |
| used_fallback | boolean | `false` |
| error_message | text | |
| metadata | jsonb | p. ej. `{ "documento": "...", "fragmentos": 12 }` |
| created_at | timestamptz | |

## 3. Migración completa

Archivo: `supabase/migrations/20261123000000_duspine_base.sql`

```sql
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
```

## 4. Datos semilla (`scripts/seed.mjs`, `npm run db:seed`)

Crea la organización, los 3 roles, los 3 usuarios (con su cuenta de Auth) y las 3 obras. **No** carga programa, incidencias ni documentos: eso se hace en la demostración (Hito 1).

El script usa supabase-js con `SUPABASE_SERVICE_ROLE_KEY` (leída de `.env.local`) y es **idempotente**:

1. `upsert` de la organización y los roles (ids fijos de abajo) y de las obras (`onConflict: 'organization_id,code'`).
2. Por cada usuario: `auth.admin.createUser({ email, password: 'Duspine2026!', email_confirm: true, user_metadata: { full_name } })`. Si responde que el correo ya existe, se busca su id con `auth.admin.listUsers` y se reutiliza.
3. `upsert` en `public.users` con el id de Auth, la organización y el rol.
4. Imprime un resumen: "Organización: 1 · Roles: 3 · Usuarios: 3 · Obras: 3".

Los ids de los usuarios los asigna Auth (ya no son fijos). Valores de referencia (el SQL de organización, roles y obras también puede ir en `supabase/seed/base.sql` y ejecutarse desde el script):

```sql
-- Organización
insert into public.organizations (id, name) values
  ('00000000-0000-0000-0000-000000000001', 'Constructora Demo Duspine');

-- Roles
insert into public.roles (id, organization_id, key, display_name, capabilities) values
  ('00000000-0000-0000-0000-0000000000a1', '00000000-0000-0000-0000-000000000001', 'gerente', 'Gerente',
   array['obras.ver','datos.cargar','datos.eliminar','documentos.procesar','asistente.usar','metricas.ver']),
  ('00000000-0000-0000-0000-0000000000a2', '00000000-0000-0000-0000-000000000001', 'residente', 'Residente',
   array['obras.ver','datos.cargar','documentos.procesar','asistente.usar','metricas.ver']),
  ('00000000-0000-0000-0000-0000000000a3', '00000000-0000-0000-0000-000000000001', 'cabo', 'Cabo',
   array['obras.ver','asistente.usar']);

-- Cuentas de Auth: NO se crean con SQL. Las crea scripts/seed.mjs con auth.admin.createUser.
-- Datos de los 3 usuarios (correo, nombre, rol):
--   gerente@duspine.test   · Mariana López (Gerente)  · rol ...a1
--   residente@duspine.test · Carlos Pérez (Residente) · rol ...a2
--   cabo@duspine.test      · Luis Canul (Cabo)        · rol ...a3

-- (bloque anterior, solo histórico, no se ejecuta)
/*
do $$
declare
  u record;
begin
  for u in select * from (values
    ('00000000-0000-0000-0000-0000000000b1'::uuid, 'gerente@duspine.test',   'Mariana López (Gerente)',   '00000000-0000-0000-0000-0000000000a1'::uuid),
    ('00000000-0000-0000-0000-0000000000b2'::uuid, 'residente@duspine.test', 'Carlos Pérez (Residente)',  '00000000-0000-0000-0000-0000000000a2'::uuid),
    ('00000000-0000-0000-0000-0000000000b3'::uuid, 'cabo@duspine.test',      'Luis Canul (Cabo)',         '00000000-0000-0000-0000-0000000000a3'::uuid)
  ) as t(id, email, full_name, role_id)
  loop
    insert into auth.users (instance_id, id, aud, role, email, encrypted_password, email_confirmed_at,
      raw_app_meta_data, raw_user_meta_data, created_at, updated_at,
      confirmation_token, email_change, email_change_token_new, recovery_token)
    values ('00000000-0000-0000-0000-000000000000', u.id, 'authenticated', 'authenticated', u.email,
      extensions.crypt('Duspine2026!', extensions.gen_salt('bf')), now(),
      '{"provider":"email","providers":["email"]}', jsonb_build_object('full_name', u.full_name),
      now(), now(), '', '', '', '');

    insert into auth.identities (id, user_id, provider_id, identity_data, provider, last_sign_in_at, created_at, updated_at)
    values (gen_random_uuid(), u.id, u.id::text,
      jsonb_build_object('sub', u.id::text, 'email', u.email, 'email_verified', true),
      'email', now(), now(), now());

    insert into public.users (id, organization_id, role_id, full_name, email)
    values (u.id, '00000000-0000-0000-0000-000000000001', u.role_id, u.full_name, u.email);
  end loop;
end $$;
*/

-- Obras (deben coincidir con 05_DATASET_PRUEBA.md)
insert into public.projects (organization_id, code, name, location, start_date, end_date) values
  ('00000000-0000-0000-0000-000000000001', 'A', 'Residencial Los Almendros', 'Mérida, Yucatán', '2026-08-03', '2026-11-27'),
  ('00000000-0000-0000-0000-000000000001', 'B', 'Puente vehicular Periférico km 12', 'Mérida, Yucatán', '2026-08-03', '2026-11-27'),
  ('00000000-0000-0000-0000-000000000001', 'C', 'Nave industrial Umán', 'Umán, Yucatán', '2026-08-03', '2026-11-27');
```

> Con `auth.admin.createUser`, Supabase crea por sí mismo las filas de `auth.users` y `auth.identities`; no se escribe en el esquema `auth` directamente.

## 5. Pruebas de la base

| Prueba | Cómo | Resultado esperado |
|---|---|---|
| RLS por organización | Crear una segunda organización y usuario en una prueba; consultar `incidents` con su sesión | 0 filas de la organización demo |
| Permiso de carga | Con la sesión de `cabo@duspine.test`, intentar insertar en `incidents` | Error de RLS |
| Búsqueda vectorial | Insertar 3 fragmentos con vectores conocidos y llamar `match_document_chunks` | Orden por similitud correcto |
| Unicidad del programa | Insertar dos veces (obra A, semana 3) con `upsert` | 1 sola fila, con el último valor |

> `npm run test:db` corre contra la base en la nube: todo lo que crea (2.ª organización, usuario de prueba, fragmentos) se borra al terminar, aunque la prueba falle.
