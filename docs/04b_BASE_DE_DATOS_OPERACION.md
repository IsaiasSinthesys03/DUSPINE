# 04b – Base de datos de operación (Fases 10–17)

Complementa a `04_BASE_DE_DATOS.md` (esquema de los hitos). Aquí está el SQL de las funciones operativas recuperadas y nuevas: obras y equipo, incidencias con flujo, evidencia con fotos, avance semanal con fotos, usuarios y roles, tiempo real y notificaciones.

## 0. Reglas que no se rompen

| Regla | Cómo se cumple |
|---|---|
| Los 3 hitos siguen pasando (`tests/e2e/demo.spec.ts`) | No se modifica `evaluateRisk`, `match_document_chunks_timed` ni el formato de los CSV. |
| El Hito 1 cuenta solo lo cargado por CSV | `incidents.source` (`csv` \| `panel`); el resumen cuenta `source = 'csv'`. `project_schedule` no recibe filas nuevas desde el panel, solo cambios de `actual_progress`, así que siempre cuenta 36. |
| "Reiniciar datos de demostración" limpia lo nuevo | Borra también `progress_captures` (y en cascada `progress_photos`), `notifications`, y en cascada desde `incidents`: `incident_events`, `incident_comments`, `incident_photos`. Borra los objetos del bucket `evidencias` de la organización. Conserva obras, usuarios, roles y `project_members`. |
| Toda tabla nueva tiene `organization_id` y RLS | Ver §3. Ninguna política usa `true` sin filtro de organización. |
| El CSV no borra lo capturado en el panel | Al recargar `programa_obra.csv`, las semanas con `actual_source = 'panel'` conservan su `actual_progress` (y su origen); `planned_progress` y `week_start` sí se actualizan siempre. El resultado agrega "Se conservaron X semanas capturadas en el panel" cuando X > 0. |
| El cabo solo ve las incidencias de sus obras | Quien no tiene `incidencias.gestionar` ni `datos.cargar` ve las incidencias (y su historial, comentarios y fotos) solo de obras donde está en `project_members`. Función `can_see_project_incidents`. |
| Se respalda antes de migrar | `npm run db:backup` antes de cada `npm run db:migrate`. |

Archivos de migración (en orden):

| Archivo | Contenido |
|---|---|
| `supabase/migrations/20261124000000_operacion_esquema.sql` | §2: columnas y tablas nuevas, funciones auxiliares, triggers |
| `supabase/migrations/20261124000100_operacion_rls.sql` | §3: RLS de tablas y de Storage, bucket `evidencias` |
| `supabase/migrations/20261124000200_operacion_realtime.sql` | §4: publicación de Realtime |
| `supabase/migrations/20261124000400_guardias_backend.sql` | Ajuste de la Fase 10: `is_trusted_backend()` (§2.0) y las guardias de permiso lo respetan |
| `supabase/migrations/20261124001000_costos_privados.sql` | Fase 15: privilegios por columna en `incidents` y función `incident_costs` (§3.1) |
| `supabase/migrations/20261124000800_capacidad_costos.sql` | Fase 15: capacidad `incidencias.costos` separada de `incidencias.gestionar` (trigger de costos al editar y al registrar) |
| `supabase/migrations/20261124000900_borrado_de_usuarios.sql` | Fase 15: `ai_usage_logs.user_id`, `incidents.created_by`, `documents.uploaded_by` e `import_batches.created_by` con `ON DELETE SET NULL` (borrar una cuenta de prueba no falla) |
| `supabase/migrations/20261124000700_programa_restaurable.sql` | Ajuste de la Fase 14: el backend de confianza puede regresar una semana capturada a su valor del CSV (los usuarios no) |
| `supabase/migrations/20261124000500_revocar_funciones_internas.sql` | Ajuste de seguridad de la Fase 10: revoca EXECUTE de funciones internas (§2.0) |
| `supabase/migrations/20261124000300_capture_progress_id.sql` | Ajuste de la Fase 10: `capture_progress` recibe el id de la captura (`p_capture`) para que las fotos se suban antes a su carpeta |

Las capacidades nuevas (§5) se aplican con `npm run db:seed` (idempotente) y no con migración, porque los roles son datos.

## 1. Diagrama (solo lo nuevo y lo que cambia)

```text
organizations 1─* projects 1─* project_members *─1 users
                    │
                    ├─* project_schedule ◄── (trigger) progress_captures 1─* progress_photos
                    │
                    └─* incidents 1─* incident_events
                                  1─* incident_comments
                                  1─* incident_photos
users 1─* notifications (destinatario)
Storage: bucket privado "evidencias"
  {org}/{obra}/incidencias/{incidencia}/{uuid}.jpg
  {org}/{obra}/avance/{semana}/{captura}/{uuid}.jpg
```

## 2.0 Backend de confianza (ajuste de la Fase 10, `20261124000400_guardias_backend.sql`)

El cliente admin (`service_role`) y la conexión directa de los scripts (sesión `postgres`) no tienen `auth.uid()`, así que `has_capability()` es falso para ellos. Las guardias de **permiso** de `guard_incident_update`, `guard_user_update` y `apply_progress_capture` se omiten cuando `is_trusted_backend()` es verdadero. Las guardias de **integridad** (transiciones, motivo, foto de solución, semana existente en el programa, límites de fotos, roles del sistema) aplican a todos. `anon` no es de confianza.

```text
create or replace function public.is_trusted_backend() returns boolean language sql stable as $$
  select session_user = 'postgres' or coalesce(auth.role(), '') = 'service_role'
$$;
```
(Las versiones finales de las tres funciones están en esa migración; el §2 conserva la versión original para leer la lógica completa.)

**Por qué no se puede falsificar:**
- `session_user` es el rol con el que se abrió la conexión. Por la API, PostgREST se conecta como `authenticator` y luego hace `SET ROLE anon|authenticated`; `session_user` sigue siendo `authenticator`. Solo los scripts con `DATABASE_URL` (fuera del alcance de los usuarios) tienen `session_user = 'postgres'`.
- `auth.role()` lee `request.jwt.claim.role` / `request.jwt.claims`, que PostgREST fija al inicio de cada petición a partir del JWT **verificado con la clave del proyecto**. Los encabezados del cliente van a `request.headers`, no a los claims. `set_config` está en `pg_catalog`, que no se expone por RPC, y ninguna función de `public` llama `set_config` con datos del usuario.
- `is_trusted_backend()` no es `SECURITY DEFINER` y su EXECUTE está revocado para `public`, `anon` y `authenticated`; solo la llaman los triggers (que corren como `postgres`).

**Funciones revocadas** (`20261124000500_revocar_funciones_internas.sql`): `is_trusted_backend`, `notify_incident` (era `SECURITY DEFINER` y por RPC permitía crear notificaciones con texto libre para cualquier usuario) y todas las funciones de trigger. `capture_progress` queda solo para `authenticated`. Siguen ejecutables por todos las que evalúan las políticas RLS: `current_org_id`, `has_capability`, `is_project_member`, `can_see_project_incidents` e `incident_transition_allowed`.

Prueba: `tests/db/operacion.test.ts` caso 22 (RPC prohibidas, inserción directa en `notifications`, `set_config` por RPC, encabezados con rol falso y `anon`).

## 2. Esquema – `20261124000000_operacion_esquema.sql`

```sql
-- ============================================================
-- Duspine – Operación (Fases 10–17). Esquema.
-- ============================================================

-- ---------- 2.1 Roles: claves libres para roles personalizados ----------
alter table public.roles drop constraint if exists roles_key_check;
alter table public.roles add constraint roles_key_check check (key ~ '^[a-z][a-z0-9_]{2,29}$');
alter table public.roles add column if not exists is_system boolean not null default false;
alter table public.roles add column if not exists updated_at timestamptz not null default now();
update public.roles set is_system = true where key in ('gerente','residente','cabo');

-- ---------- 2.2 Usuarios y organización ----------
alter table public.users add column if not exists phone text check (phone is null or phone ~ '^[0-9+ ()-]{7,20}$');
alter table public.users add column if not exists updated_at timestamptz not null default now();
-- Las cuentas creadas por el gerente (M11) entran con contraseña temporal y deben cambiarla
alter table public.users add column if not exists must_change_password boolean not null default false;
alter table public.organizations add column if not exists updated_at timestamptz not null default now();

-- ---------- 2.3 Obras ----------
alter table public.projects add column if not exists phase text
  check (phase is null or phase in ('PRELIMINARES','CIMENTACION','ESTRUCTURA','INSTALACIONES','ACABADOS','ENTREGA'));
alter table public.projects add column if not exists contingency_budget numeric(14,2) not null default 0
  check (contingency_budget >= 0);
alter table public.projects add column if not exists created_by uuid references public.users(id) on delete set null;
alter table public.projects add column if not exists updated_at timestamptz not null default now();
alter table public.projects add constraint projects_dates_valid
  check (start_date is null or end_date is null or end_date >= start_date);
alter table public.projects add constraint projects_code_format check (code ~ '^[A-Z0-9]{1,8}$');

create table public.project_members (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null default public.current_org_id() references public.organizations(id) on delete cascade,
  project_id uuid not null references public.projects(id) on delete cascade,
  user_id uuid not null references public.users(id) on delete cascade,
  assigned_by uuid references public.users(id) on delete set null default auth.uid(),
  assigned_at timestamptz not null default now(),
  unique (project_id, user_id)
);
create index on public.project_members (organization_id, user_id);

-- ¿El usuario actual pertenece a la obra?
create or replace function public.is_project_member(p_project uuid)
returns boolean language sql stable security definer set search_path = public as $$
  select exists (
    select 1 from public.project_members
    where project_id = p_project and user_id = auth.uid()
  )
$$;

-- ¿Puede ver las incidencias de la obra? Quien gestiona o carga datos ve todas;
-- los demás (cabo y roles sin esos permisos) solo las de obras donde es miembro.
create or replace function public.can_see_project_incidents(p_project uuid)
returns boolean language sql stable security definer set search_path = public as $$
  select public.has_capability('incidencias.gestionar')
      or public.has_capability('datos.cargar')
      or public.is_project_member(p_project)
$$;

-- ---------- 2.4 Incidencias: columnas de operación ----------
alter table public.incidents add column if not exists source text not null default 'csv'
  check (source in ('csv','panel'));
alter table public.incidents add column if not exists location_note text
  check (location_note is null or char_length(location_note) <= 120);
alter table public.incidents add column if not exists assigned_to uuid references public.users(id) on delete set null;
alter table public.incidents add column if not exists assigned_at timestamptz;
alter table public.incidents add column if not exists actual_cost numeric(12,2) check (actual_cost is null or actual_cost >= 0);
alter table public.incidents add column if not exists closed_at timestamptz;
alter table public.incidents add column if not exists closed_by uuid references public.users(id) on delete set null;
alter table public.incidents add column if not exists status_reason text
  check (status_reason is null or char_length(status_reason) between 5 and 500);
alter table public.incidents add column if not exists updated_at timestamptz not null default now();

alter table public.incidents drop constraint if exists incidents_status_check;
alter table public.incidents add constraint incidents_status_check
  check (status in ('OPEN','IN_REVIEW','CLOSED','REJECTED'));

create index on public.incidents (organization_id, assigned_to) where assigned_to is not null;
create index on public.incidents (organization_id, source);

-- Folio por obra para incidencias del panel (las del CSV ya traen el suyo).
-- Bloqueo por obra para que dos registros simultáneos no tomen el mismo folio.
create or replace function public.set_incident_folio()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  if new.folio is null then
    perform pg_advisory_xact_lock(hashtext(new.project_id::text));
    select coalesce(max(folio), 0) + 1 into new.folio from public.incidents where project_id = new.project_id;
  end if;
  return new;
end $$;
alter table public.incidents alter column folio drop not null;
create trigger incidents_set_folio before insert on public.incidents
  for each row execute function public.set_incident_folio();
-- folio sigue siendo obligatorio después del trigger:
alter table public.incidents add constraint incidents_folio_required check (folio is not null) not valid;
alter table public.incidents validate constraint incidents_folio_required;

-- Transiciones válidas (misma tabla que features/incidencias/transitions.ts)
create or replace function public.incident_transition_allowed(p_from text, p_to text)
returns boolean language sql immutable as $$
  select (p_from, p_to) in (
    ('OPEN','IN_REVIEW'), ('OPEN','REJECTED'),
    ('IN_REVIEW','CLOSED'), ('IN_REVIEW','OPEN'), ('IN_REVIEW','REJECTED'),
    ('CLOSED','OPEN'), ('REJECTED','OPEN')
  )
$$;

-- Guardia de cambios: transiciones, motivos y columnas que solo cambia quien gestiona
create or replace function public.guard_incident_update()
returns trigger language plpgsql security definer set search_path = public as $$
declare
  can_manage boolean := public.has_capability('incidencias.gestionar') or public.has_capability('datos.cargar');
begin
  new.updated_at := now();

  if new.status is distinct from old.status then
    if not public.incident_transition_allowed(old.status, new.status) then
      raise exception 'Transición no permitida: % → %', old.status, new.status using errcode = 'P0001';
    end if;
    -- Rechazar, devolver a abierta o reabrir exige motivo
    if new.status in ('REJECTED') or (new.status = 'OPEN') then
      if new.status_reason is null or new.status_reason = old.status_reason then
        raise exception 'Escribe el motivo del cambio de estado' using errcode = 'P0001';
      end if;
    end if;
    -- Pasar a revisión exige al menos una foto de solución
    if new.status = 'IN_REVIEW' and not exists (
      select 1 from public.incident_photos where incident_id = new.id and kind = 'solucion'
    ) then
      raise exception 'Sube al menos una foto de la solución para enviar a revisión' using errcode = 'P0001';
    end if;
    -- Solo quien gestiona cierra, rechaza o reabre; el asignado solo envía a revisión
    if not can_manage and not (new.status = 'IN_REVIEW' and old.assigned_to = auth.uid()) then
      raise exception 'No tienes permiso para cambiar el estado' using errcode = '42501';
    end if;
    if new.status in ('CLOSED','REJECTED') then
      new.closed_at := now(); new.closed_by := auth.uid();
    elsif new.status = 'OPEN' then
      new.closed_at := null; new.closed_by := null;
    end if;
  end if;

  if not can_manage then
    if new.assigned_to is distinct from old.assigned_to
       or new.actual_cost is distinct from old.actual_cost
       or new.estimated_cost is distinct from old.estimated_cost
       or new.project_id is distinct from old.project_id
       or new.source is distinct from old.source
       or new.folio is distinct from old.folio then
      raise exception 'No tienes permiso para cambiar esos campos' using errcode = '42501';
    end if;
  end if;

  if new.assigned_to is distinct from old.assigned_to then
    new.assigned_at := case when new.assigned_to is null then null else now() end;
  end if;
  return new;
end $$;
create trigger incidents_guard_update before update on public.incidents
  for each row execute function public.guard_incident_update();

-- ---------- 2.5 Historial de la incidencia ----------
create table public.incident_events (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations(id) on delete cascade,
  incident_id uuid not null references public.incidents(id) on delete cascade,
  event_type text not null check (event_type in ('creada','estado','asignada','costo','editada','foto','comentario')),
  from_value jsonb,
  to_value jsonb,
  note text,
  actor_id uuid references public.users(id) on delete set null,
  created_at timestamptz not null default now()
);
create index on public.incident_events (incident_id, created_at);

create or replace function public.log_incident_events()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  if tg_op = 'INSERT' then
    if new.source = 'panel' then
      insert into public.incident_events (organization_id, incident_id, event_type, to_value, actor_id)
      values (new.organization_id, new.id, 'creada', jsonb_build_object('status', new.status), auth.uid());
    end if;
    return new;
  end if;
  if new.status is distinct from old.status then
    insert into public.incident_events (organization_id, incident_id, event_type, from_value, to_value, note, actor_id)
    values (new.organization_id, new.id, 'estado', to_jsonb(old.status), to_jsonb(new.status),
            case when new.status_reason is distinct from old.status_reason then new.status_reason end, auth.uid());
  end if;
  if new.assigned_to is distinct from old.assigned_to then
    insert into public.incident_events (organization_id, incident_id, event_type, from_value, to_value, actor_id)
    values (new.organization_id, new.id, 'asignada', to_jsonb(old.assigned_to), to_jsonb(new.assigned_to), auth.uid());
  end if;
  if new.actual_cost is distinct from old.actual_cost or new.estimated_cost is distinct from old.estimated_cost then
    insert into public.incident_events (organization_id, incident_id, event_type, from_value, to_value, actor_id)
    values (new.organization_id, new.id, 'costo',
            jsonb_build_object('estimado', old.estimated_cost, 'real', old.actual_cost),
            jsonb_build_object('estimado', new.estimated_cost, 'real', new.actual_cost), auth.uid());
  end if;
  if (new.title, new.description, new.category, new.priority, new.location_note)
     is distinct from (old.title, old.description, old.category, old.priority, old.location_note) then
    insert into public.incident_events (organization_id, incident_id, event_type, actor_id)
    values (new.organization_id, new.id, 'editada', auth.uid());
  end if;
  return new;
end $$;
create trigger incidents_log_events after insert or update on public.incidents
  for each row execute function public.log_incident_events();

-- ---------- 2.6 Comentarios ----------
create table public.incident_comments (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null default public.current_org_id() references public.organizations(id) on delete cascade,
  incident_id uuid not null references public.incidents(id) on delete cascade,
  author_id uuid not null default auth.uid() references public.users(id) on delete cascade,
  body text not null check (char_length(btrim(body)) between 1 and 1000),
  created_at timestamptz not null default now()
);
create index on public.incident_comments (incident_id, created_at);

-- ---------- 2.7 Fotos de incidencias ----------
create table public.incident_photos (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null default public.current_org_id() references public.organizations(id) on delete cascade,
  incident_id uuid not null references public.incidents(id) on delete cascade,
  kind text not null check (kind in ('problema','solucion')),
  storage_path text not null unique,
  mime_type text not null check (mime_type in ('image/jpeg','image/png','image/webp')),
  size_bytes int not null check (size_bytes between 1 and 5242880),
  width int check (width is null or width between 1 and 4000),
  height int check (height is null or height between 1 and 4000),
  uploaded_by uuid not null default auth.uid() references public.users(id) on delete cascade,
  created_at timestamptz not null default now()
);
create index on public.incident_photos (incident_id, kind);

-- Máximo 5 fotos por tipo y la ruta debe estar en la carpeta de la organización y de la incidencia
create or replace function public.guard_incident_photo()
returns trigger language plpgsql security definer set search_path = public as $$
declare inc record;
begin
  select organization_id, project_id into inc from public.incidents where id = new.incident_id;
  if new.storage_path not like inc.organization_id || '/' || inc.project_id || '/incidencias/' || new.incident_id || '/%' then
    raise exception 'Ruta de foto inválida' using errcode = 'P0001';
  end if;
  if (select count(*) from public.incident_photos where incident_id = new.incident_id and kind = new.kind) >= 5 then
    raise exception 'Máximo 5 fotos de % por incidencia', new.kind using errcode = 'P0001';
  end if;
  insert into public.incident_events (organization_id, incident_id, event_type, to_value, actor_id)
  values (inc.organization_id, new.incident_id, 'foto', jsonb_build_object('tipo', new.kind), auth.uid());
  return new;
end $$;
create trigger incident_photos_guard before insert on public.incident_photos
  for each row execute function public.guard_incident_photo();

-- ---------- 2.8 Avance semanal: capturas, fotos y trigger sobre project_schedule ----------
alter table public.project_schedule add column if not exists actual_source text not null default 'csv'
  check (actual_source in ('csv','panel'));
alter table public.project_schedule add column if not exists captured_by uuid references public.users(id) on delete set null;
alter table public.project_schedule add column if not exists captured_at timestamptz;

create table public.progress_captures (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null default public.current_org_id() references public.organizations(id) on delete cascade,
  project_id uuid not null references public.projects(id) on delete cascade,
  week int not null check (week between 1 and 52),
  actual_progress numeric(5,2) not null check (actual_progress between 0 and 100),
  previous_progress numeric(5,2),
  note text check (note is null or char_length(note) <= 500),
  captured_by uuid not null default auth.uid() references public.users(id) on delete cascade,
  captured_at timestamptz not null default now()
);
create index on public.progress_captures (organization_id, project_id, week, captured_at desc);

create table public.progress_photos (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null default public.current_org_id() references public.organizations(id) on delete cascade,
  capture_id uuid not null references public.progress_captures(id) on delete cascade,
  project_id uuid not null references public.projects(id) on delete cascade,
  week int not null check (week between 1 and 52),
  storage_path text not null unique,
  mime_type text not null check (mime_type in ('image/jpeg','image/png','image/webp')),
  size_bytes int not null check (size_bytes between 1 and 5242880),
  width int, height int,
  caption text check (caption is null or char_length(caption) <= 120),
  uploaded_by uuid not null default auth.uid() references public.users(id) on delete cascade,
  created_at timestamptz not null default now()
);
create index on public.progress_photos (project_id, week);

-- Al registrar una captura se actualiza el avance real de esa semana (solo filas existentes).
-- Es la única vía del panel para tocar project_schedule; alimenta la regla de riesgo sin cambiarla.
create or replace function public.apply_progress_capture()
returns trigger language plpgsql security definer set search_path = public as $$
declare prev numeric(5,2);
begin
  if not public.has_capability('avance.capturar') then
    raise exception 'No tienes permiso para capturar avance' using errcode = '42501';
  end if;
  select actual_progress into prev from public.project_schedule
   where project_id = new.project_id and week = new.week and organization_id = new.organization_id
   for update;
  if not found then
    raise exception 'La semana % no está en el programa de la obra', new.week using errcode = 'P0001';
  end if;
  new.previous_progress := prev;
  update public.project_schedule
     set actual_progress = new.actual_progress, actual_source = 'panel',
         captured_by = new.captured_by, captured_at = new.captured_at, updated_at = now()
   where project_id = new.project_id and week = new.week;
  return new;
end $$;
create trigger progress_captures_apply before insert on public.progress_captures
  for each row execute function public.apply_progress_capture();

-- Guardia sobre project_schedule:
-- (a) una captura del panel (cambia actual_progress con origen panel) no puede cambiar semana, fecha ni planeado;
-- (b) una vez capturada en el panel, la semana conserva su avance real y su origen ante la recarga del CSV
--     (el CSV sí actualiza planned_progress y week_start). Si el CSV intenta cambiar actual_progress o
--     regresar el origen a 'csv', se conservan los valores del panel en silencio.
create or replace function public.guard_schedule_update()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  if old.actual_source = 'panel' and new.actual_source = 'csv' then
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
create trigger project_schedule_guard before update on public.project_schedule
  for each row execute function public.guard_schedule_update();

-- Fotos de avance: de 1 a 5 por captura, en la carpeta correcta
create or replace function public.guard_progress_photo()
returns trigger language plpgsql security definer set search_path = public as $$
declare cap record;
begin
  select organization_id, project_id, week into cap from public.progress_captures where id = new.capture_id;
  if cap.project_id <> new.project_id or cap.week <> new.week then
    raise exception 'La foto no corresponde a la captura' using errcode = 'P0001';
  end if;
  if new.storage_path not like cap.organization_id || '/' || cap.project_id || '/avance/' || cap.week || '/' || new.capture_id || '/%' then
    raise exception 'Ruta de foto inválida' using errcode = 'P0001';
  end if;
  if (select count(*) from public.progress_photos where capture_id = new.capture_id) >= 5 then
    raise exception 'Máximo 5 fotos por captura de avance' using errcode = 'P0001';
  end if;
  return new;
end $$;
create trigger progress_photos_guard before insert on public.progress_photos
  for each row execute function public.guard_progress_photo();

-- Captura y fotos en una sola transacción (el mínimo de 1 foto se valida aquí).
-- Las imágenes ya se subieron a Storage en {org}/{obra}/avance/{semana}/{p_capture}/…, por eso el
-- navegador genera el id de la captura (crypto.randomUUID()) antes de subir y lo pasa aquí.
-- Si esta función falla, la acción borra esos objetos.
-- (Versión aplicada en 20261124000300_capture_progress_id.sql; la primera versión generaba el id
--  dentro de la función y no permitía construir la ruta de las fotos.)
create or replace function public.capture_progress(
  p_capture uuid, p_project uuid, p_week int, p_actual numeric, p_note text, p_photos jsonb
) returns uuid language plpgsql security invoker set search_path = public as $$
declare cap_id uuid := p_capture; ph jsonb;
begin
  if jsonb_array_length(coalesce(p_photos, '[]'::jsonb)) not between 1 and 5 then
    raise exception 'Agrega de 1 a 5 fotos de avance' using errcode = 'P0001';
  end if;
  insert into public.progress_captures (id, project_id, week, actual_progress, note)
  values (cap_id, p_project, p_week, p_actual, nullif(btrim(p_note), ''));
  for ph in select * from jsonb_array_elements(p_photos) loop
    insert into public.progress_photos (capture_id, project_id, week, storage_path, mime_type, size_bytes, width, height, caption)
    values (cap_id, p_project, p_week, ph->>'path', ph->>'mime', (ph->>'size')::int,
            (ph->>'width')::int, (ph->>'height')::int, nullif(ph->>'caption', ''));
  end loop;
  return cap_id;
end $$;

-- ---------- 2.9 Notificaciones ----------
create table public.notifications (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations(id) on delete cascade,
  user_id uuid not null references public.users(id) on delete cascade,
  type text not null check (type in ('asignada','estado','comentario')),
  incident_id uuid references public.incidents(id) on delete cascade,
  project_id uuid references public.projects(id) on delete cascade,
  title text not null check (char_length(title) <= 140),
  body text check (body is null or char_length(body) <= 280),
  read_at timestamptz,
  created_at timestamptz not null default now()
);
create index on public.notifications (user_id, read_at, created_at desc);

-- Destinatarios: creador, asignado y quienes comentaron, sin incluir a quien hizo el cambio
create or replace function public.notify_incident(p_incident uuid, p_type text, p_title text, p_body text, p_only uuid default null)
returns void language plpgsql security definer set search_path = public as $$
declare inc record;
begin
  select id, organization_id, project_id, created_by, assigned_to into inc from public.incidents where id = p_incident;
  insert into public.notifications (organization_id, user_id, type, incident_id, project_id, title, body)
  select inc.organization_id, u, p_type, inc.id, inc.project_id, p_title, p_body
  from (
    select p_only as u where p_only is not null
    union select inc.created_by where p_only is null
    union select inc.assigned_to where p_only is null
    union select author_id from public.incident_comments where incident_id = inc.id and p_only is null
  ) d
  where u is not null and u <> coalesce(auth.uid(), '00000000-0000-0000-0000-000000000000'::uuid)
    and exists (select 1 from public.users x where x.id = u and x.is_active);
end $$;

create or replace function public.notify_incident_changes()
returns trigger language plpgsql security definer set search_path = public as $$
declare lbl text := format('Incidencia %s-%s', (select code from public.projects where id = new.project_id), new.folio);
begin
  if new.assigned_to is distinct from old.assigned_to and new.assigned_to is not null then
    perform public.notify_incident(new.id, 'asignada', lbl || ' asignada a ti', new.title, new.assigned_to);
  end if;
  if new.status is distinct from old.status then
    perform public.notify_incident(new.id, 'estado', lbl || ': ' || new.status, coalesce(new.status_reason, new.title));
  end if;
  return new;
end $$;
create trigger incidents_notify after update on public.incidents
  for each row execute function public.notify_incident_changes();

create or replace function public.notify_new_comment()
returns trigger language plpgsql security definer set search_path = public as $$
declare inc record;
begin
  select i.id, i.folio, p.code into inc from public.incidents i join public.projects p on p.id = i.project_id where i.id = new.incident_id;
  insert into public.incident_events (organization_id, incident_id, event_type, actor_id)
  values (new.organization_id, new.incident_id, 'comentario', new.author_id);
  perform public.notify_incident(new.incident_id, 'comentario',
    format('Comentario en incidencia %s-%s', inc.code, inc.folio), left(new.body, 280));
  return new;
end $$;
create trigger incident_comments_notify after insert on public.incident_comments
  for each row execute function public.notify_new_comment();
```

> Notas: los estados se guardan en inglés (`OPEN`, …) igual que en el esquema de los hitos; la interfaz los muestra en español (`lib/enum-labels.ts`). El título de la notificación de estado usa la etiqueta en español al mostrarse (el valor guardado es el código).

## 3. RLS – `20261124000100_operacion_rls.sql`

```sql
-- ---------- Tablas existentes: políticas que cambian ----------

-- Obras: crear y editar con obras.editar (borrar no existe; se desactiva con is_active = false)
create policy projects_insert on public.projects for insert
  with check (organization_id = public.current_org_id() and public.has_capability('obras.editar'));
create policy projects_update on public.projects for update
  using (organization_id = public.current_org_id() and public.has_capability('obras.editar'))
  with check (organization_id = public.current_org_id());

-- Incidencias: el CSV (datos.cargar) o el panel (incidencias.registrar).
-- Desde el panel: source = 'panel', created_by = usuario actual y, si no gestiona, debe ser miembro de la obra.
drop policy incidents_insert on public.incidents;
create policy incidents_insert on public.incidents for insert with check (
  organization_id = public.current_org_id() and (
    (public.has_capability('datos.cargar') and source = 'csv')
    or (public.has_capability('incidencias.registrar') and source = 'panel' and created_by = auth.uid()
        and status = 'OPEN'
        and (public.has_capability('incidencias.gestionar') or public.is_project_member(project_id)))
  )
);
-- Editar: quien gestiona o carga datos; el creador mientras esté abierta; el asignado.
-- Las columnas permitidas a cada uno las controla guard_incident_update().
drop policy incidents_update on public.incidents;
create policy incidents_update on public.incidents for update using (
  organization_id = public.current_org_id() and (
    public.has_capability('incidencias.gestionar') or public.has_capability('datos.cargar')
    or (created_by = auth.uid() and status = 'OPEN')
    or assigned_to = auth.uid()
  )
) with check (organization_id = public.current_org_id());
-- Ver: el cabo (sin gestionar ni cargar datos) solo las de obras donde es miembro
drop policy incidents_select on public.incidents;
create policy incidents_select on public.incidents for select
  using (organization_id = public.current_org_id() and public.can_see_project_incidents(project_id));
-- incidents_delete no cambia.

-- Usuarios: la gestión de equipo y el perfil propio
create policy users_update_self on public.users for update
  using (id = auth.uid()) with check (id = auth.uid() and organization_id = public.current_org_id());
create policy users_update_team on public.users for update
  using (organization_id = public.current_org_id() and public.has_capability('equipo.gestionar'))
  with check (organization_id = public.current_org_id());
-- Las altas de usuarios las hace el servidor con el cliente admin (auth.admin.createUser) tras requirePermission('equipo.gestionar').
-- guard_user_update (abajo) impide que alguien sin equipo.gestionar cambie su propio role_id o is_active.

create or replace function public.guard_user_update()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  new.updated_at := now();
  if not public.has_capability('equipo.gestionar')
     and (new.role_id is distinct from old.role_id or new.is_active is distinct from old.is_active
          or new.email is distinct from old.email or new.organization_id is distinct from old.organization_id) then
    raise exception 'No tienes permiso para cambiar esos campos' using errcode = '42501';
  end if;
  if new.id = auth.uid() and new.is_active = false then
    raise exception 'No puedes desactivar tu propia cuenta' using errcode = 'P0001';
  end if;
  return new;
end $$;
create trigger users_guard_update before update on public.users
  for each row execute function public.guard_user_update();

-- Roles
create policy roles_insert on public.roles for insert
  with check (organization_id = public.current_org_id() and public.has_capability('roles.gestionar') and not is_system);
create policy roles_update on public.roles for update
  using (organization_id = public.current_org_id() and public.has_capability('roles.gestionar'))
  with check (organization_id = public.current_org_id());
create policy roles_delete on public.roles for delete
  using (organization_id = public.current_org_id() and public.has_capability('roles.gestionar') and not is_system
         and not exists (select 1 from public.users u where u.role_id = roles.id));

-- Evita quedarse sin administración: el rol gerente siempre conserva roles.gestionar y equipo.gestionar
create or replace function public.guard_role_update()
returns trigger language plpgsql as $$
begin
  new.updated_at := now();
  if old.is_system and (new.key is distinct from old.key or new.is_system is distinct from old.is_system) then
    raise exception 'Los roles del sistema no cambian de clave' using errcode = 'P0001';
  end if;
  if old.key = 'gerente' and not (new.capabilities @> array['roles.gestionar','equipo.gestionar']) then
    raise exception 'El rol Gerente debe conservar roles.gestionar y equipo.gestionar' using errcode = 'P0001';
  end if;
  return new;
end $$;
create trigger roles_guard_update before update on public.roles
  for each row execute function public.guard_role_update();

-- Organización: nombre
create policy organizations_update on public.organizations for update
  using (id = public.current_org_id() and public.has_capability('config.editar'))
  with check (id = public.current_org_id());

-- ---------- Tablas nuevas ----------
alter table public.project_members  enable row level security;
alter table public.incident_events  enable row level security;
alter table public.incident_comments enable row level security;
alter table public.incident_photos  enable row level security;
alter table public.progress_captures enable row level security;
alter table public.progress_photos  enable row level security;
alter table public.notifications    enable row level security;

create policy members_select on public.project_members for select using (organization_id = public.current_org_id());
create policy members_insert on public.project_members for insert
  with check (organization_id = public.current_org_id() and public.has_capability('equipo.gestionar'));
create policy members_delete on public.project_members for delete
  using (organization_id = public.current_org_id() and public.has_capability('equipo.gestionar'));

-- El historial solo lo escriben los triggers (security definer): sin política de insert
-- Historial, comentarios y fotos se ven solo si se ve la incidencia (el exists aplica la RLS de incidents)
create policy events_select on public.incident_events for select using (
  organization_id = public.current_org_id() and exists (select 1 from public.incidents i where i.id = incident_id));

create policy comments_select on public.incident_comments for select using (
  organization_id = public.current_org_id() and exists (select 1 from public.incidents i where i.id = incident_id));
create policy comments_insert on public.incident_comments for insert
  with check (organization_id = public.current_org_id() and author_id = auth.uid()
              and public.has_capability('incidencias.comentar')
              and exists (select 1 from public.incidents i where i.id = incident_id));
-- Sin update ni delete: los comentarios no se editan (son parte del historial)

create policy iphotos_select on public.incident_photos for select using (
  organization_id = public.current_org_id() and exists (select 1 from public.incidents i where i.id = incident_id));
create policy iphotos_insert on public.incident_photos for insert with check (
  organization_id = public.current_org_id() and uploaded_by = auth.uid() and exists (
    select 1 from public.incidents i where i.id = incident_id and (
      public.has_capability('incidencias.gestionar')
      or (kind = 'problema' and i.created_by = auth.uid() and i.status = 'OPEN')
      or (kind = 'solucion' and i.assigned_to = auth.uid() and i.status = 'OPEN')
    )
  )
);
create policy iphotos_delete on public.incident_photos for delete using (
  organization_id = public.current_org_id() and (
    public.has_capability('incidencias.gestionar')
    or (uploaded_by = auth.uid() and exists (select 1 from public.incidents i where i.id = incident_id and i.status = 'OPEN'))
  )
);

create policy captures_select on public.progress_captures for select using (organization_id = public.current_org_id());
create policy captures_insert on public.progress_captures for insert
  with check (organization_id = public.current_org_id() and captured_by = auth.uid() and public.has_capability('avance.capturar'));
-- Sin update/delete: una corrección es una captura nueva (queda el historial)

create policy pphotos_select on public.progress_photos for select using (organization_id = public.current_org_id());
create policy pphotos_insert on public.progress_photos for insert
  with check (organization_id = public.current_org_id() and uploaded_by = auth.uid() and public.has_capability('avance.capturar'));
create policy pphotos_delete on public.progress_photos for delete
  using (organization_id = public.current_org_id() and public.has_capability('datos.eliminar'));

create policy notifications_select on public.notifications for select using (user_id = auth.uid());
create policy notifications_update on public.notifications for update
  using (user_id = auth.uid()) with check (user_id = auth.uid());
-- Sin insert para usuarios: solo los triggers crean notificaciones

-- ---------- Storage: bucket privado "evidencias" ----------
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('evidencias', 'evidencias', false, 5242880, array['image/jpeg','image/png','image/webp'])
on conflict (id) do update set public = false, file_size_limit = excluded.file_size_limit,
  allowed_mime_types = excluded.allowed_mime_types;

-- Ruta: {org}/{obra}/{incidencias|avance}/...
create policy evid_select on storage.objects for select using (
  bucket_id = 'evidencias' and (storage.foldername(name))[1] = public.current_org_id()::text and (
    (storage.foldername(name))[3] = 'avance'
    or ((storage.foldername(name))[3] = 'incidencias'
        and public.can_see_project_incidents(((storage.foldername(name))[2])::uuid))
  )
);
create policy evid_insert on storage.objects for insert with check (
  bucket_id = 'evidencias' and (storage.foldername(name))[1] = public.current_org_id()::text and (
    ((storage.foldername(name))[3] = 'incidencias' and
       (public.has_capability('incidencias.registrar') or public.has_capability('incidencias.gestionar')))
    or ((storage.foldername(name))[3] = 'avance' and public.has_capability('avance.capturar'))
  )
);
create policy evid_delete on storage.objects for delete using (
  bucket_id = 'evidencias' and (storage.foldername(name))[1] = public.current_org_id()::text
  and (owner = auth.uid() or public.has_capability('datos.eliminar'))
);
```

### 3.1 Costos: privilegios por columna (`20261124001000_costos_privados.sql`)

La RLS filtra filas, no columnas. Para que la base también bloquee la **lectura** de costos:

```sql
revoke select on public.incidents from anon, authenticated;
grant select (id, organization_id, project_id, folio, occurred_on, category, priority, status, title, description,
  created_by, created_at, source, location_note, assigned_to, assigned_at, closed_at, closed_by, status_reason, updated_at)
  on public.incidents to authenticated;            -- todas menos estimated_cost y actual_cost
-- incident_costs(p_incident_ids uuid[], p_project uuid): SECURITY DEFINER, search_path fijo, exige
-- has_capability('incidencias.costos'), organization_id = current_org_id() y can_see_project_incidents.
-- EXECUTE: authenticated (revocado a public y anon).
```

- Un `select` de `estimated_cost`/`actual_cost` falla para todos los usuarios; las consultas del panel nunca piden `*` en `incidents` (los conteos usan `select('id', { head: true })`).
- Solo `incidents` tiene columnas de costo; los totales de obra se calculan en el servidor con la función.
- Pruebas: `tests/db/roles.test.ts` (cabo y Supervisor fallan con select directo y con la función; residente y gerente leen con la función; anon no la ejecuta; no devuelve otra organización).

## 4. Tiempo real – `20261124000200_operacion_realtime.sql`

```sql
-- Realtime respeta la RLS de select: cada usuario solo recibe filas de su organización
-- (y en notifications, solo las suyas).
alter publication supabase_realtime add table public.incidents;
alter publication supabase_realtime add table public.incident_comments;
alter publication supabase_realtime add table public.notifications;
alter publication supabase_realtime add table public.progress_captures;
-- Para recibir la fila anterior en UPDATE (cambio de estado):
alter table public.incidents replica identity full;
```

## 5. Capacidades nuevas (en `scripts/seed.mjs`)

| Capacidad | Qué permite | Gerente | Residente | Cabo |
|---|---|---|---|---|
| `obras.ver` *(existente)* | Tablero, obras, incidencias, galería | ✔ | ✔ | ✔ |
| `obras.editar` | Crear y editar obras | ✔ | | |
| `incidencias.registrar` | Registrar incidencias desde el panel y subir fotos del problema | ✔ | ✔ | ✔ |
| `incidencias.gestionar` | Asignar, cambiar estado, editar cualquier incidencia | ✔ | ✔ | |
| `incidencias.costos` *(Fase 15)* | Ver y editar costo estimado y real (la edición la valida `guard_incident_update`) | ✔ | ✔ | |
| `incidencias.comentar` | Comentar en incidencias | ✔ | ✔ | ✔ |
| `avance.capturar` | Capturar avance semanal con fotos | ✔ | ✔ | |
| `equipo.gestionar` | Alta, rol, desactivar usuarios; equipo por obra | ✔ | | |
| `roles.gestionar` | Crear y editar roles y sus capacidades | ✔ | | |
| `config.editar` | Datos de la organización | ✔ | | |
| `datos.cargar`, `datos.eliminar`, `documentos.procesar`, `asistente.usar`, `metricas.ver` *(existentes)* | Sin cambio | | | |

El seed además asigna los 3 usuarios a las 3 obras en `project_members`, para que el cabo vea y registre en las 3 (así el tablero del cabo sigue mostrando las mismas cifras). Las pruebas de visibilidad usan un cabo temporal miembro de una sola obra.

## 6. Cambios en código que exige este esquema

| Lugar | Cambio |
|---|---|
| `features/carga/actions.ts` → `getHitoUnoSummary` | Contar `incidents` con `.eq('source', 'csv')`. |
| `features/carga/actions.ts` → `resetDemoData` | Agregar `notifications` y `progress_captures` a la lista de tablas (antes de `incidents`); borrar objetos de `evidencias/{org}/`. |
| `features/carga/actions.ts` → carga de programa | El `upsert` escribe `actual_source = 'csv'`. Antes de guardar lee las semanas con `actual_source = 'panel'` de las obras del archivo; esas conservan su avance real (lo garantiza también `guard_schedule_update`). El resultado agrega " · Se conservaron X semanas capturadas en el panel" solo si X > 0, así que tras un reinicio el texto sigue siendo "Se cargaron 36 de 36 filas · 0 errores". La lógica de qué semanas se conservan es pura (`features/carga/preserve-captured.ts`) con pruebas. |
| `features/carga/actions.ts` → carga de incidencias | Escribe `source = 'csv'` explícito. |
| `features/riesgo/queries.ts` | Sin cambio (ya cuenta `OPEN` e `IN_REVIEW`; `REJECTED` no cuenta como abierta). |
| `lib/auth/capabilities.ts` | Agregar las 7 capacidades nuevas al tipo `Capability`. |
| `src/types/supabase.ts` | `npm run gen-types` después de migrar. |
| `tests/db/*` | Casos de §7. |

## 7. Pruebas de base de datos (`npm run test:db`)

| Caso | Esperado |
|---|---|
| Usuario de otra organización lee `incident_comments`, `incident_photos`, `progress_captures`, `notifications`, `project_members` | 0 filas |
| Cabo inserta incidencia `source='panel'` en obra donde es miembro | OK, folio = máximo + 1 |
| Cabo inserta en obra donde no es miembro | rechazado por RLS |
| Cabo inserta con `source='csv'` | rechazado |
| Cabo cambia `assigned_to` | error "No tienes permiso para cambiar esos campos" |
| `OPEN → CLOSED` directo | error "Transición no permitida" |
| `OPEN → IN_REVIEW` sin foto de solución | error |
| `IN_REVIEW → REJECTED` sin motivo | error |
| Sexta foto de problema | error "Máximo 5…" |
| `capture_progress` con 0 o 6 fotos | error "Agrega de 1 a 5…" |
| `capture_progress` en semana inexistente | error, sin filas creadas |
| `capture_progress` válido | `project_schedule.actual_progress` cambia y `actual_source = 'panel'` |
| Un `update` que cambia a la vez `actual_progress` y `planned_progress` con `actual_source='panel'` | error de la guardia |
| Recarga del CSV (upsert con `actual_source='csv'`) sobre una semana capturada en el panel | `actual_progress` y `actual_source='panel'` se conservan; `planned_progress` se actualiza |
| Cabo miembro solo de B lee `incidents` | solo filas de B |
| Ese cabo lee `incident_comments`, `incident_events` e `incident_photos` de una incidencia de A | 0 filas |
| Ese cabo comenta en una incidencia de A | rechazado |
| Residente (con `incidencias.gestionar`) lee `incidents` | las 3 obras |
| Usuario lee notificaciones de otro usuario | 0 filas |
| Gerente quita `roles.gestionar` al rol gerente | error |
| Dos inserciones simultáneas de incidencias en la misma obra | folios distintos |
