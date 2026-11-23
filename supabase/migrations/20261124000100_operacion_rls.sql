-- Fase 10: RLS de operación y bucket evidencias. Fuente: docs/04b_BASE_DE_DATOS_OPERACION.md §3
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
