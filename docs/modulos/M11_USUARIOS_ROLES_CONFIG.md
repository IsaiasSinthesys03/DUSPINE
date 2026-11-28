# M11 – Usuarios, roles y configuración

**Requisitos:** RF-M11-01 a RF-M11-09 · **Rutas:** `/dashboard/equipo`, `/dashboard/configuracion/roles`, `/dashboard/configuracion/organizacion`, `/dashboard/perfil` · **Permisos:** `equipo.gestionar`, `roles.gestionar`, `config.editar`; el perfil lo edita cada usuario · **Fase:** 15 · **SQL:** `04b` §2.1–2.2 y §3

## 1. Objetivo
Recuperar la administración del equipo (altas, roles, desactivación), los roles con capacidades configurables, los datos de la organización y el perfil, sin registro público ni facturación.

## 2. Reglas
- **Alta de usuario:** el gerente captura nombre, correo, rol y obras. El servidor crea la cuenta con `auth.admin.createUser` (cliente admin, `email_confirm: true`) con una **contraseña temporal** generada (12 caracteres, letras, números y símbolo) que se muestra **una sola vez** en pantalla para entregarla en persona. No se envían correos.
  - En el primer inicio de sesión el proxy lo lleva a `/dashboard/perfil?cambiar=1` hasta que la cambie (`users.must_change_password`, `04b` §2.2).
- **Correo único**: "Ya existe un usuario con ese correo".
- **Desactivar** (`is_active = false`): no puede iniciar sesión (el proxy lo saca con "Tu cuenta está desactivada") y deja de recibir notificaciones; sus datos se conservan. No puedes desactivarte a ti mismo. No se borran usuarios.
- Desactivar a alguien con incidencias asignadas abiertas pide confirmar y las deja sin asignar.
- **Roles del sistema** (Gerente, Residente, Cabo): no se borran ni cambian de clave; sus capacidades sí se pueden ajustar, excepto que Gerente siempre conserva `roles.gestionar` y `equipo.gestionar`.
- **Roles personalizados:** clave `^[a-z][a-z0-9_]{2,29}$`, nombre visible, capacidades del catálogo. Solo se borran si nadie los usa.
- **Costos (decisión de la Fase 15):** ver y editar costos es la capacidad `incidencias.costos`, separada de `incidencias.gestionar`, para poder tener roles como "Supervisor" que gestionan incidencias sin costos. La edición la valida la base (trigger); la lectura se oculta en la interfaz (la RLS no restringe columnas).
- **Catálogo de capacidades** (fuente única en `lib/auth/capabilities.ts`), agrupadas para la UI: Obras, Incidencias, Avance, Datos e IA, Administración.
- **Organización:** solo el nombre (sin logo, sin facturación).
- **Perfil:** nombre completo, teléfono y cambio de contraseña (con la actual).

## 3. Interfaz

### 3.1 Equipo (`/dashboard/equipo`)
```text
Equipo                                              [+ Agregar persona]
[Buscar…]  Rol (Todos ▾)  Estado (Activos ▾)
Nombre          Correo                    Rol        Obras    Estado    
Mariana López   gerente@duspine.test      Gerente    A B C    Activo    [⋯]
Juan Pérez      cabo@duspine.test         Cabo       B        Activo    [⋯]  → Cambiar rol · Obras · Desactivar
```
Diálogo "Agregar persona" → al guardar:
```text
Se creó la cuenta de Pedro Díaz
Contraseña temporal: K7#mPq2v!xR4    [Copiar]
Entrégala en persona. No se volverá a mostrar.
```

### 3.2 Roles (`/dashboard/configuracion/roles`)
```text
Roles                                               [+ Nuevo rol]
Gerente (sistema)    3 usuarios   14 permisos   [Editar]
Residente (sistema)  1 usuario     9 permisos   [Editar]
Cabo (sistema)       1 usuario     4 permisos   [Editar]
Supervisor de calidad 0 usuarios   5 permisos   [Editar] [Borrar]
```
Editor en 3 pasos (recuperado del asistente de roles anterior): Identidad (nombre, clave) → Permisos (casillas por grupo, con descripción) → Vista previa (qué menús verá).

### 3.3 Organización y perfil
Formularios simples con "Guardar" y toast con el resultado.

### 3.4 Menú
"Equipo" (`equipo.gestionar`) y "Configuración" (`roles.gestionar` o `config.editar`) al final del menú; "Mi perfil" en el menú del usuario (pie del sidebar).

## 4. Funciones
```ts
// lib/auth/capabilities.ts (puro) – se amplía
export const CAPABILITY_CATALOG: { key: Capability; group: string; label: string; description: string }[]
export function menuFor(capabilities: string[]): NavItem[]        // usada por el menú y por la vista previa del rol

// features/equipo/password.ts (puro)
export function generateTempPassword(rng?: () => number): string // 12 caracteres, cumple la política

// features/equipo/schemas.ts, features/roles/schemas.ts (puros)
export const newUserSchema, updateUserSchema, roleSchema, orgSchema, profileSchema, passwordChangeSchema

// features/equipo/actions.ts
export async function createUser(input: unknown): Promise<Result<{ id: string; tempPassword: string }>>   // equipo.gestionar; usa admin
export async function updateUserRole(userId: string, roleId: string): Promise<Result>
export async function setUserActive(userId: string, active: boolean): Promise<Result<{ unassigned: number }>>
export async function setUserProjects(userId: string, projectIds: string[]): Promise<Result>

// features/roles/actions.ts
export async function createRole(input: unknown): Promise<Result<{ id: string }>>
export async function updateRole(id: string, input: unknown): Promise<Result>
export async function deleteRole(id: string): Promise<Result>

// features/configuracion/actions.ts
export async function updateOrganization(input: unknown): Promise<Result>
export async function updateProfile(input: unknown): Promise<Result>
export async function changePassword(input: unknown): Promise<Result>
```
- El cliente admin solo se importa en `features/equipo/actions.ts` (servidor, `'server-only'`) y únicamente después de `requirePermission('equipo.gestionar')`.

### Reutilización (ver `03_REFACTORIZACION.md` §7)
`app/actions/team.ts` → `features/equipo/actions.ts` (sin invitación por correo ni cuadrilla); `team-client.tsx`, `staff-dialog.tsx` → `features/equipo/components/*`; `app/actions/roles.ts`, `roles/*`, `lib/validations/roles.ts` → `features/roles/*` (sin arquetipos de facturación); `organization-form.tsx`, `profile-form.tsx` → `features/configuracion/components/*` (sin logo).

## 5. Criterios de aceptación
- [ ] El gerente da de alta a "Pedro Díaz" como Cabo en la obra B; la contraseña temporal se ve una vez; Pedro inicia sesión y ve solo Tablero, Incidencias y Asistente.
- [ ] Correo repetido → "Ya existe un usuario con ese correo".
- [ ] Desactivar a Pedro: su sesión se cierra en la siguiente navegación y no puede volver a entrar.
- [ ] El gerente no puede desactivarse a sí mismo.
- [ ] Crear el rol "Supervisor de calidad" con `obras.ver` e `incidencias.comentar`; asignarlo cambia el menú del usuario.
- [ ] No se puede borrar un rol en uso ni un rol del sistema; quitar `roles.gestionar` a Gerente muestra el error.
- [ ] Residente y cabo no ven "Equipo" ni "Configuración"; por URL ven "No tienes permiso…".
- [ ] Cambiar el nombre de la organización se refleja en el encabezado.
- [ ] Cada usuario cambia su nombre y su contraseña desde "Mi perfil".
- [ ] `demo.spec.ts` sigue pasando; los 3 usuarios semilla conservan su contraseña.

## 6. Pruebas
| Tipo | Caso |
|---|---|
| Unitaria | `generateTempPassword`: longitud, clases de caracteres, sin caracteres ambiguos (0/O, 1/l) |
| Unitaria | `menuFor` por rol; `roleSchema` con clave inválida |
| DB | `guard_user_update` (cambiar su propio rol), `guard_role_update`, borrar rol en uso |
| E2E | Alta, inicio de sesión del nuevo usuario y desactivación de un usuario temporal `e2e+<fecha>@duspine.test` (queda desactivado) |
