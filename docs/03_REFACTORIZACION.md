# 03 – Refactorización del panel anterior a Duspine

> **Nombre anterior:** en este documento se escribe separado por guiones, **S-T-R-O-P**, para que ninguna búsqueda lo encuentre dentro de la documentación. Cuando aquí se diga "el nombre anterior", busca la palabra de cinco letras sin guiones, en mayúsculas, minúsculas o combinadas.

## 1. Objetivo de esta fase

Dejar un proyecto `duspine_web` que:

1. Arranca con `npm run dev`, y `npm run build` termina sin errores.
2. Deja el layout con el menú nuevo y un tablero vacío (iniciar sesión se verifica en la fase 2, cuando existan la base y los usuarios).
3. No contiene el nombre anterior en ningún archivo.
4. No contiene código de los módulos que quedan fuera del prototipo.

**No se construyen todavía los módulos nuevos (M2 a M6).** Solo se limpia, renombra y deja la base lista.

## 2. Pasos previos (los hace el equipo, no Claude Code)

1. Copiar la carpeta del panel anterior a `duspine_web` **sin** `.git`, `node_modules` ni `.next`.
2. `git init` y primer commit: `chore: base inicial de duspine_web`.
3. Copiar `docs/` y `CLAUDE.md` según el README.

## 3. Inventario archivo por archivo

Leyenda: **C** = conservar tal cual · **R** = conservar y renombrar/editar · **E** = eliminar · **N** = nuevo (se crea en fases posteriores).

### 3.1 Raíz y configuración

| Archivo | Acción | Detalle |
|---|---|---|
| `package.json` | R | `"name": "duspine_web"`. Quitar y agregar dependencias de §4. Scripts: `test`, `test:e2e`, `test:db`, `check:name`, `db:migrate`, `db:seed`, `db:backup`, `gen-types` (ver `02_ARQUITECTURA.md` §6.1; los scripts de base se implementan en la fase 2). |
| `package-lock.json` | R | Regenerar con `npm install` después de editar `package.json`. |
| `README.md` | R | Reescribir desde cero: qué es Duspine, requisitos, cómo arrancar (copiar §7 de `02_ARQUITECTURA.md`). Sin créditos ni textos de marketing anteriores. |
| `next.config.ts` | R | Quitar `remotePatterns` de `placehold.co` e `images.unsplash.com`; conservar solo el host del proyecto de Supabase (`<ref>.supabase.co`, tomado de `NEXT_PUBLIC_SUPABASE_URL`) para imágenes de Storage. Conservar `proxyTimeout`. |
| `components.json`, `tsconfig.json`, `eslint.config.mjs`, `postcss.config.mjs` | C | — |
| `.gitignore` | R | Asegurar `.env*` con excepción `!.env.example`, `backups/`, `node_modules`, `supabase/.temp`, `coverage/`, `playwright-report/`. |
| `.env.example` | N | Claves de `02_ARQUITECTURA.md` §6 sin valores. |
| `src/app/globals.css` | C | — |
| `public/*.svg` | E | Íconos de plantilla (`file`, `globe`, `next`, `vercel`, `window`, `placeholder`). Agregar `public/duspine-logo.svg` (puede ser texto "Duspine" en SVG simple). |
| `src/app/favicon.ico` | R | Reemplazar por uno con la "D" de Duspine (o dejar uno genérico neutro). |

### 3.2 Supabase

> La base está en un proyecto de Supabase en la nube; no se usa Docker ni `supabase start`. La configuración de Auth que sí aplica se hace en el panel del proyecto: Site URL `http://localhost:3000` y "Confirm email" desactivado.

| Archivo | Acción | Detalle |
|---|---|---|
| `supabase/config.toml` | R | Solo referencia (la CLI local no se usa): `project_id = "duspine_web"`, `site_url = "http://localhost:3000"`, `enable_confirmations = false`, `[storage]` habilitado. Debe coincidir con lo configurado en el panel. |
| `supabase/.gitignore` | C | — |
| `supabase/migrations/20260228000001_add_subscription_status.sql` | E | Suscripciones fuera de alcance. |
| `supabase/snippets/*` | E | Consultas sueltas. |
| `supabase/migrations/20261123000000_duspine_base.sql` | N | Fase 2. Ver `04_BASE_DE_DATOS.md`. |
| `scripts/db-migrate.mjs`, `scripts/seed.mjs`, `scripts/db-backup.mjs`, `scripts/gen-types.mjs` | N | Fase 2. Ver `02_ARQUITECTURA.md` §6.1. |

### 3.3 Rutas (`src/app`)

| Ruta / archivo | Acción | Detalle |
|---|---|---|
| `layout.tsx` | R | `metadata.title = "Duspine"`, `description = "Panel de control de obra con IA"`, `lang="es-MX"`. |
| `page.tsx` (landing) | R | Reemplazar la landing por una redirección: con sesión → `/dashboard`, sin sesión → `/login`. |
| `robots.ts`, `sitemap.ts` | E | No aplica a un prototipo local. |
| `login/*` | R | Cambiar marca y textos. Quitar enlace a "Crear cuenta". |
| `signup/*`, `signup/verify/*` | E | Sin registro público (RF fuera de alcance). |
| `forgot-password/*`, `reset-password/*` | R | Solo marca y textos. |
| `auth/actions.ts` | R | Conservar `login` y `signout`. Quitar cualquier lógica de registro u organización nueva. |
| `auth/callback/route.ts` | C | — |
| `suspended/*` | E | Era el bloqueo por suscripción. |
| `r/*` (enlace público) | E | Fuera de alcance. |
| `actions/billing.ts` | E | — |
| `actions/roles.ts` | E | La gestión de roles no está en el prototipo (los roles vienen del seed). |
| `actions/team.ts` | E | — |
| `actions/projects.ts` | R | Conservar solo lectura de obras (`listProjects`, `getProject`). Mover a `src/features/obras/queries.ts`. La regla de riesgo y `getProjectRiskBoard` van en `src/features/riesgo/` (fase 6). |
| `actions/dashboard.ts` | E | Sus KPIs dependían de columnas y RPC que ya no existen. El tablero nuevo se escribe en M4. |
| `dashboard/layout.tsx` | R | Conservar estructura de sidebar + header; ver M1. |
| `dashboard/page.tsx` | R | Reemplazar contenido por un tablero vacío con texto "Carga el programa de obra para ver el estado de las obras" (M4 lo completa). |
| `dashboard/error.tsx`, `dashboard/loading.tsx` | R | Textos en español sin marca anterior. |
| `dashboard/incidents/*` | E | La lista de incidencias se ve en el detalle de obra (M4). |
| `dashboard/projects/*` | E | Se reemplaza por `dashboard/obras/[id]` en M4. |
| `dashboard/settings/*` | E | Facturación, organización, perfil y roles fuera de alcance. |
| `dashboard/team/*` | E | — |

### 3.4 Componentes (`src/components`)

| Carpeta / archivo | Acción | Detalle |
|---|---|---|
| `ui/*` (shadcn) | C | Excepto `map.tsx` y `address-autocomplete.tsx` → **E**. |
| `ui/status-badge.tsx`, `ui/kpi-card.tsx`, `ui/page-header.tsx`, `ui/empty-state.tsx`, `ui/confirm-dialog.tsx` | C | Se reutilizan en M2–M6. |
| `auth/auth-card.tsx` | R | Marca Duspine. |
| `dashboard/app-sidebar.tsx` | R | Logo/nombre Duspine; mover a `components/layout/app-sidebar.tsx`. |
| `dashboard/nav-main.tsx` | R | Reemplazar los ítems por los de M1 con sus permisos. Mover a `components/layout/`. |
| `dashboard/nav-user.tsx` | R | Mostrar nombre y rol; mover a `components/layout/`. |
| `dashboard/nav-secondary.tsx` | E | Tenía enlaces de soporte y marca anterior. |
| `dashboard/dynamic-breadcrumb.tsx` | R | Traducir segmentos: `carga`→"Carga de datos", `documentos`→"Documentos", `asistente`→"Asistente IA", `metricas`→"Métricas", `obras`→"Obras". Mover a `components/layout/`. |
| `dashboard/sidebar-nav.tsx`, `dashboard/settings-nav.tsx` | E | — |
| `dashboard/panic-room.tsx`, `project-map-view.tsx`, `onboarding-checklist.tsx`, `project-setup-drawer.tsx`, `create-project-button.tsx`, `project-grid.tsx`, `projects-table.tsx`, `dashboard-client.tsx` | E | Dependían de RPC y columnas que no existen en el esquema nuevo. |
| `incidents/*` | E | Se reescribe una tabla simple en M4. |
| `landing/*` | E | Contiene precios viejos ($49/$199) y la marca anterior. |
| `projects/*` | E | — |
| `public-link/*` | E | — |
| `roles/*` | E | — |
| `settings/*` | E | — |
| `team/*` | E | — |

### 3.5 Lógica (`src/hooks`, `src/lib`, `src/services`)

| Archivo | Acción | Detalle |
|---|---|---|
| `hooks/use-mobile.ts` | C | Lo usa el sidebar de shadcn. |
| `hooks/use-user.tsx` | R | Debe leer `users` + `roles` del esquema nuevo (nombre, rol, permisos). |
| `hooks/use-capabilities.ts` | R | Usar los permisos nuevos (`obras.ver`, `datos.cargar`…). |
| `hooks/use-evidence-persistence.ts`, `use-realtime-incidents.ts` | E | — |
| `lib/supabase/{server,client}.ts` | C | — |
| `lib/supabase/admin.ts` | R | Agregar `import 'server-only'` en la primera línea (fase 1). |
| `lib/supabase/middleware.ts` | E | Duplica a `proxy.ts`. |
| `lib/auth/permissions.ts` | R | Conservar `checkPermission`/`requirePermission`; leer `roles.capabilities` como `text[]`. Agregar `getCurrentUserContext()` que devuelva `{ userId, organizationId, role, capabilities }`. |
| `lib/enum-labels.ts` | R | Quitar planes y suscripciones. Dejar estados (`OPEN`→"Abierta", `IN_REVIEW`→"En revisión", `CLOSED`→"Cerrada") y prioridades (`NORMAL`→"Normal", `CRITICAL`→"Crítica"). Agregar tipos de incidencia de `05_DATASET_PRUEBA.md`. |
| `lib/geoapify.ts`, `lib/offline-storage.ts`, `lib/subscription.ts` | E | — |
| `lib/validations/roles.ts` | E | — |
| `lib/utils.ts` | C | — |
| `src/actions/incidents.ts`, `src/actions/storage.ts` | E | Carpeta `src/actions/` (distinta de `src/app/actions/`), fuera de alcance. |
| `services/*` | E | Se reemplazan por `src/features/*`. Antes de borrar `services/base.ts`, revisar si su manejo de errores sirve; si sí, moverlo a `lib/result.ts`. |
| `proxy.ts` | R | Conservar la protección de rutas. Quitar la "Subscription Gate" completa y las rutas públicas `/signup`, `/suspended`, `/r/`. Rutas públicas finales: `/login`, `/forgot-password`, `/reset-password`, `/auth`. |
| `types/supabase.ts` | R | Regenerar con `npm run gen-types` después de la migración nueva. |

## 4. Dependencias

| Paquete | Acción |
|---|---|
| `maplibre-gl` | Quitar |
| `idb`, `idb-keyval` | Quitar |
| `react-day-picker` | Quitar si `ui/calendar.tsx` ya no se usa (en ese caso borrar también `calendar.tsx`) |
| `unpdf`, `papaparse`, `@types/papaparse` | Agregar |
| `@supabase/supabase-js`, `server-only` | Agregar |
| `vitest`, `@vitest/coverage-v8`, `@playwright/test` | Agregar (desarrollo) |
| `pdf-lib` | Agregar (desarrollo, se usa en la fase 5) |
| `pg` | Conservar (desarrollo; lo usa `db:migrate`) |
| Supabase CLI | **No** se instala; `gen-types` la invoca con `npx` |

## 5. Script de verificación del nombre

Crear `scripts/check-name.mjs`. Debe construir la palabra a buscar sin escribirla literal, para no encontrarse a sí mismo:

```js
// scripts/check-name.mjs
import { execSync } from 'node:child_process'
const old = ['s', 't', 'r', 'o', 'p'].join('')
const cmd = `git grep -n -i -I "${old}" -- . ":(exclude)package-lock.json"`
try {
  const out = execSync(cmd, { encoding: 'utf8' })
  console.error(out)
  console.error(`✘ Se encontraron apariciones del nombre anterior.`)
  process.exit(1)
} catch (e) {
  if (e.status === 1) { console.log('✔ 0 apariciones del nombre anterior'); process.exit(0) }
  throw e
}
```

Script en `package.json`: `"check:name": "node scripts/check-name.mjs"`.

También revisar fuera de git: nombre de la carpeta, `supabase/config.toml` (`project_id`), metadatos (`layout.tsx`), `README.md` y el nombre del bucket de Storage.

## 6. Criterios de aceptación de la fase

- [ ] `npm run check:name` imprime "0 apariciones".
- [ ] `npm run build`, `npm run lint` y `npx tsc --noEmit` sin errores.
- [ ] No existe ningún archivo marcado **E** en §3.
- [ ] `admin.ts` empieza con `import 'server-only'` y `config.toml` tiene `site_url = "http://localhost:3000"`.
- [ ] `.gitignore` incluye `.env*` (con `!.env.example`), `backups/` y `node_modules`; existe `.env.example` sin valores.

> Pasan a la fase 2: "`npm run db:migrate` y `npm run db:seed` sin errores" e "iniciar sesión como `gerente@duspine.test` y ver el layout con el menú nuevo".
- [ ] No queda ninguna referencia a `subscription_status`, `whatsapp`, `geoapify`, `stripe`, `public_token` ni `panic` en `src/` (`git grep -i` de cada una devuelve 0).

---

## 7. Recuperación (Fases 10–17)

En la Fase 1 se eliminaron las funciones operativas del panel anterior porque no intervenían en los hitos. Tras la auditoría del 2026-11-23 se recuperan, adaptadas a Duspine, según `01_SRS.md` §3.7–3.12. El código de referencia está en el commit **`5914715`** de este repositorio (`git show 5914715:<ruta>`).

### 7.1 Reglas de reutilización

1. **Nada se copia tal cual.** Se lee el archivo viejo con `git show 5914715:<ruta>`, se toma la lógica útil y se escribe en la ruta nueva de `src/features/*`.
2. **Nombre:** el nombre anterior no puede aparecer en rutas, identificadores, textos, comentarios ni commits. Los nombres nuevos están en la tabla de §7.2. `npm run check:name` debe seguir en 0.
3. **Siguen prohibidos en `src/`** (criterio de §6): `subscription_status`, `whatsapp`, `geoapify`, `stripe`, `public_token` y `panic`. Por eso el bloque de críticas se llama `critical-incidents`.
4. **Esquema:** el código viejo usaba columnas y RPC que ya no existen (`gps_coords`, `public_token`, `folio_number`, `assign_incident`, `create_incident`, `update_incident_status`, `photo_url`, `photo_type`, `user_type`, `location_gps`, `cover_photo_url`). Se reescriben contra `04b_BASE_DE_DATOS_OPERACION.md`.
5. **Convenciones actuales:** Server Actions con `requirePermission` y zod; cliente de `lib/supabase/server.ts`; el cliente admin solo en servidor; textos en español de México; sin adjetivos en los mensajes.
6. **Se quita:** mapas, GPS, geocerca, portada de obra, enlace público, cámara en vivo, guardado sin conexión, invitaciones por correo, invitación de cuadrilla, facturación, arquetipos de roles ligados a planes, "aprobación por WhatsApp" y costos facturables.

### 7.2 Archivos del commit `5914715` que se reutilizan

| Archivo anterior (`5914715`) | Archivo nuevo en Duspine | Fase | Qué se toma / qué cambia |
|---|---|---|---|
| `src/app/actions/projects.ts` | `src/features/obras/actions.ts`, `src/features/obras/queries.ts` | 11 | Alta, edición y lista de obras. Sin portada, GPS ni geocerca; `code` en lugar de nombre como clave; `getProjectFinancials` → `projectCostSummary` (pura). |
| `src/services/projects-service.ts` | `src/features/obras/queries.ts` | 11 | Conteos por obra; se unen con `getProjectRiskBoard()` para el semáforo. |
| `src/components/dashboard/project-setup-drawer.tsx` | `src/features/obras/components/project-form.tsx` | 11 | Formulario de obra con react-hook-form + zod; sin pasos de mapa ni equipo. |
| `src/components/dashboard/projects-table.tsx`, `project-grid.tsx` | `src/features/obras/components/projects-table.tsx` | 11 | Tabla con búsqueda y vista de tarjetas en celular. |
| `src/components/projects/financial-header.tsx` | `src/features/obras/components/cost-cards.tsx` | 11 | Tarjetas de contingencia, en riesgo, ejercido y disponible. |
| `src/components/projects/project-client.tsx` | `src/app/dashboard/obras/[id]/page.tsx` (pestañas) | 11 | Estructura de pestañas; se integra con el detalle actual de M4. |
| `src/app/actions/team.ts` (`assignToProjects`) | `src/features/obras/actions.ts` (`addProjectMembers`, `removeProjectMember`) | 11 | Equipo por obra. |
| `src/actions/incidents.ts`, `src/services/incidents-service.ts` | `src/features/incidencias/actions.ts`, `src/features/incidencias/queries.ts` | 12 | Crear, asignar, cambiar estado, costos. Sin enlace público ni RPC viejas; las transiciones salen de `transitions.ts`. |
| `src/components/incidents/create-incident-modal.tsx` | `src/features/incidencias/components/incident-form.tsx` | 12 | Pasa de modal a página de registro diseñada para 375 px. |
| `src/components/incidents/global-incidents-client.tsx`, `global-incidents-table.tsx` | `src/features/incidencias/components/incidents-table.tsx` | 12 | Lista con filtros en la URL y tarjetas en celular. |
| `src/components/incidents/global-financial-header.tsx` | `src/features/incidencias/components/incident-totals.tsx` | 12 | Totales de costo estimado y real (solo gestión). |
| `src/components/incidents/incident-detail-drawer.tsx`, `src/components/projects/incident-drawer.tsx` | `src/app/dashboard/incidencias/[id]/page.tsx` y `src/features/incidencias/components/incident-detail.tsx` | 12 | De panel lateral a página propia (enlazable desde notificaciones). |
| `src/components/incidents/incident-audit-log.tsx`, `src/services/audit-service.ts` | `src/features/incidencias/components/incident-history.tsx`, `queries.ts` | 12 | Lee `incident_events` en vez de `audit_logs`. |
| `src/components/dashboard/panic-room.tsx` | `src/features/incidencias/components/critical-incidents.tsx` | 12 | Bloque de críticas abiertas en el tablero. |
| `src/components/projects/incident-table.tsx`, `incident-table-client.tsx` | `src/features/incidencias/components/incidents-table.tsx` (modo obra) | 12 | La pestaña Incidencias de la obra reutiliza la misma tabla. |
| `src/lib/enum-labels.ts` *(ya existe)* | `src/lib/enum-labels.ts` | 12 | Se agregan REJECTED, categorías y tipos de notificación. |
| `src/actions/storage.ts` | `src/features/evidencias/actions.ts` | 13 | Registro de foto y URLs firmadas; bucket `evidencias`; tipos `problema`/`solucion`. |
| `src/lib/offline-storage.ts` (`compressImage`) | `src/features/evidencias/compress.ts` | 13 | Solo la compresión con canvas; nada de guardado sin conexión. |
| — | `src/features/avance/*` | 14 | **Nuevo** (no existía en el sistema anterior). |
| `src/app/actions/team.ts` | `src/features/equipo/actions.ts` | 15 | Listar, alta con contraseña temporal, cambio de rol, desactivar/reactivar. Sin invitación por correo ni cuadrilla. |
| `src/components/team/team-client.tsx`, `staff-dialog.tsx` | `src/features/equipo/components/team-table.tsx`, `new-user-dialog.tsx` | 15 | `crew-invite-dialog.tsx` no se reutiliza. |
| `src/app/actions/roles.ts`, `src/lib/validations/roles.ts` | `src/features/roles/actions.ts`, `src/features/roles/schemas.ts` | 15 | Capacidades del catálogo de Duspine; sin arquetipos ligados a planes. |
| `src/components/roles/role-wizard.tsx`, `role-card.tsx`, `roles-client.tsx`, `steps/*` | `src/features/roles/components/*` (mismos nombres) | 15 | Asistente de 3 pasos; la vista previa usa `menuFor()`. |
| `src/components/settings/organization-form.tsx`, `profile-form.tsx` | `src/features/configuracion/components/organization-form.tsx`, `profile-form.tsx` | 15 | Sin logo ni avatar; perfil con cambio de contraseña. |
| `src/hooks/use-capabilities.ts` | `src/lib/auth/use-capabilities.ts` | 15 | Lee las capacidades del contexto actual (sin consultas extra). |
| `src/hooks/use-realtime-incidents.ts` | `src/lib/realtime/use-realtime-refresh.ts` | 16 | Generalizado a varias tablas, con agrupación de eventos y estado "En vivo". |

### 7.3 Archivos del commit `5914715` que **no** se recuperan

`signup/*`, `suspended/*`, `r/*`, `public-link/*` (incluye `camera-capture.tsx`), `billing.ts`, `billing-client.tsx`, `user-billing-client.tsx`, `lib/subscription.ts`, `lib/geoapify.ts`, `project-map-view.tsx`, `use-evidence-persistence.ts`, `crew-invite-dialog.tsx`, `onboarding-checklist.tsx`, `landing/*`, `robots.ts`, `sitemap.ts`, `supabase/migrations/20260228000001_add_subscription_status.sql`. Motivos en `01_SRS.md` §1.3.

### 7.4 Criterios de aceptación de la recuperación

- [ ] `npm run check:name` en 0 al final de cada fase.
- [ ] `git grep -i` de `subscription_status`, `whatsapp`, `geoapify`, `stripe`, `public_token` y `panic` en `src/` devuelve 0.
- [ ] Ningún archivo nuevo usa columnas o RPC de la lista de §7.1 punto 4.
- [ ] `tests/e2e/demo.spec.ts` pasa al final de cada fase.
