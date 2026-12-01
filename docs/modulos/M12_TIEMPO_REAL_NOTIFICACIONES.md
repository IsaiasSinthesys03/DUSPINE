# M12 – Tiempo real y notificaciones

**Requisitos:** RF-M12-01 a RF-M12-06 · **Rutas:** campana en el encabezado (todas las páginas) y `/dashboard/notificaciones` · **Permiso:** cualquier usuario con sesión (solo ve las suyas) · **Fase:** 16 · **SQL:** `04b` §2.9 y §4

## 1. Objetivo
Que el panel se actualice solo cuando cambian incidencias o el avance, y que cada usuario reciba avisos dentro del panel cuando le asignan una incidencia, cambia el estado de una en la que participa o alguien comenta. Sin correo, sin WhatsApp y sin notificaciones push.

## 2. Reglas
- **Tiempo real:** Supabase Realtime (`postgres_changes`) con el cliente del navegador y la sesión del usuario; la RLS filtra lo que recibe. Es parte de Supabase en la nube (plan gratuito): costo $0.
- Suscripciones:
  | Página | Tabla y evento | Efecto |
  |---|---|---|
  | Tablero | `incidents` (*), `progress_captures` (INSERT) | banda "Hay cambios nuevos · Actualizar" (espera de 1 s para agrupar cambios); el botón recarga la página y vuelve a medir la regla |
  | Lista de incidencias | `incidents` (*) | la misma banda |
  | Detalle de incidencia | `incidents` UPDATE de ese id, `incident_comments` INSERT de ese id | la misma banda |
  | Detalle de obra | `incidents` de esa obra, `progress_captures` INSERT de esa obra | la misma banda |
  | Encabezado (campana) | `notifications` INSERT/UPDATE del usuario | contador y lista **en vivo**, sin recargar la página |
- **Notificaciones** (las crean triggers en la base, `04b` §2.9):
  | Tipo | Cuándo | Para quién |
  |---|---|---|
  | `asignada` | Se asigna una incidencia | El asignado |
  | `estado` | Cambia el estado | Creador, asignado y quienes comentaron |
  | `comentario` | Nuevo comentario | Creador, asignado y quienes comentaron |
  Nunca se notifica a quien hizo el cambio ni a usuarios desactivados.
- Se conservan 90 días; la página muestra las últimas 50.
- **Decisión de la Fase 17:** las páginas no se refrescan solas. En `npm start`, `router.refresh()` disparado por un evento no siempre aplicaba la página nueva (se quedaba la anterior hasta la siguiente acción, o recargaba completa); un intento con `startTransition` tampoco lo corrigió. La banda avisa en ≤ 3 s y el botón "Actualizar" recarga la página, que siempre se aplica. La campana sí es en vivo porque actualiza su propio estado.
- Si Realtime se desconecta, se muestra un punto gris "Sin actualización en vivo" en el encabezado y se reintenta; al volver la red aparece la banda (pudo haber cambios). La página sigue funcionando con recargas normales.

## 3. Interfaz
```text
Encabezado: … [🔔 3]  ● En vivo   [IA local activa]  Mariana López ▾

┌ Notificaciones ───────────────── [Marcar todas como leídas] ┐
│ ● Incidencia B-15 asignada a ti · Fuga en cimbra · hace 2 min │
│ ● Comentario en incidencia B-15 · "Ya pedí el material"       │
│   Incidencia C-9: Cerrada · hace 1 h                          │
│                                   [Ver todas]                  │
└───────────────────────────────────────────────────────────────┘
```
- Clic en una notificación → la marca como leída y abre la incidencia.
- La etiqueta del estado se muestra en español ("Cerrada"), aunque se guarde el código.
- En 375 px la lista se abre como hoja inferior (`sheet`).

## 4. Funciones
```ts
// lib/realtime/use-realtime-refresh.ts (cliente): suscripción, agrupación y estado `live`; llama onEvent (no refresca la página)
export function useRealtimeRefresh(subs: { table: string; event?: '*' | 'INSERT' | 'UPDATE' | 'DELETE'; filter?: string }[], opts?: { debounceMs?: number; onEvent?: () => void }): { live: boolean }

// lib/realtime/realtime-refresh.tsx (cliente): <RealtimeRefresh subs debounceMs /> muestra la banda data-testid="realtime-banner" con el botón "Actualizar" (window.location.reload())
// lib/realtime/debounce.ts (pura)
export function createBatcher(ms: number, flush: (n: number) => void): { push(): void; cancel(): void }

// features/notificaciones/actions.ts ('use server'; la RLS limita a las del usuario)
export async function listNotifications(limit = 50): Promise<{ rows: NotificationRow[]; unread: number }>
export async function markRead(id: string): Promise<Result>
export async function markAllRead(): Promise<Result<{ updated: number }>>
export async function purgeOldNotifications(): Promise<void> // más de 90 días

// features/notificaciones/format.ts (pura)
export function notificationText(n: NotificationRow): { title: string; body: string; href: string }
export function relativeTime(iso: string, now?: Date): string
```
- El canal se crea en un `useEffect` y se elimina al desmontar (`supabase.removeChannel`).
- Limpieza de 90 días: `delete from notifications where created_at < now() - interval '90 days'` al abrir la página de notificaciones (sin cron). Política `notifications_delete` (migración `20261124001200`): cada usuario borra solo las suyas.
- Realtime usa el token de la sesión (`realtime.setAuth`): la RLS y los privilegios por columna deciden qué eventos llegan. Los eventos de `incidents` no traen `estimated_cost` ni `actual_cost`.
- Reconexión: si el canal queda en error, cerrado o sin respuesta, se vuelve a crear a los 3 s; al volver el evento `online` del navegador se resuscribe y refresca. El indicador `data-testid="live-indicator"` está en la campana.
- Páginas con la banda: tablero (incidencias y capturas de avance), lista de incidencias, detalle de incidencia (la incidencia y sus comentarios), detalle de obra y notificaciones.

### Reutilización (ver `03_REFACTORIZACION.md` §7)
`hooks/use-realtime-incidents.ts` → `lib/realtime/use-realtime-refresh.ts` (genérico, con agrupación y estado `live`).

## 5. Criterios de aceptación
- [x] Con dos navegadores (gerente en el tablero, otro usuario registrando), al tablero le aparece "Hay cambios nuevos" en ≤ 3 s (medido: 1.4–1.9 s) y al pulsar "Actualizar" "Incidencias abiertas" de B sube en 1; al rechazarla, otra banda y baja en 1.
- [ ] Una captura de avance muestra la banda en el tablero abierto en ≤ 3 s. Usa la misma suscripción que la del tablero, pero no tiene prueba E2E propia.
- [x] Al asignar una incidencia al cabo, su campana sube en ≤ 3 s (medido: 0.8–1.9 s); al abrirla, baja.
- [x] Quien hace el cambio no recibe notificación de su propio cambio.
- [x] Un usuario no recibe por Realtime filas de obras donde no es miembro (probado con la obra temporal Z5) ni costos en los eventos. La notificación de otro usuario queda fuera por el filtro `user_id` y la RLS; no hay prueba con una segunda organización.
- [x] Al cortar la red, aparece "Sin actualización en vivo"; al volver, "En vivo" sin recargar, y un cambio nuevo vuelve a mostrar la banda.
- [x] `demo.spec.ts` sigue pasando (las métricas de la regla siguen < 200 ms aunque haya refrescos en vivo).

## 6. Pruebas
| Tipo | Caso |
|---|---|
| Unitaria | `createBatcher`: 5 eventos en 200 ms → un solo `flush(5)`; `cancel` evita el flush |
| Unitaria | `notificationText` para los 3 tipos y estados en español |
| DB | Destinatarios de `notify_incident` (excluye actor y desactivados); RLS de `notifications` |
| E2E | Dos contextos de Playwright (gerente y cabo): asignar → campana del cabo sube; registrar → banda en el tablero del gerente y, al actualizar, el contador cambia |
| E2E | `tiempo-real.spec.ts`: residente y cabo en dos contextos (banda en ≤ 3 s en la lista y el detalle, y el cambio al actualizar); destinatarios de asignación, estado y comentario; campana y "Marcar todas como leídas"; RLS de Realtime con la obra Z5; tablero (banda, alta y rechazo); corte y vuelta de red |

### Notas de la Fase 16
- Las pruebas E2E cierran los contextos que abren: cada página abierta queda suscrita y se refresca con cada cambio, y las que se acumulaban saturaban el servidor de desarrollo (acciones de 11 s).
- `tests/e2e/calentar.spec.ts` corre antes que todo y compila las rutas del panel: en `npm run dev` la primera visita a una ruta recarga en caliente todas las pestañas abiertas.

### Notas de la Fase 17 (regresión contra `npm start`)
- **Por qué la banda:** en `npm start` el evento de Realtime llegaba y el servidor renderizaba la página nueva en ~0.6 s, pero `router.refresh()` disparado desde el evento no siempre la aplicaba. Lo que más ocurría: se quedaba la página anterior hasta la siguiente Server Action (el sondeo de Ollama, cada 30 s); a veces Next.js recargaba la página completa. Con el ciclo de `AuthProvider` corregido y `startTransition` siguió igual (la lista dejó de mostrar la incidencia nueva), así que se cambió a la banda.
- Descartado durante el diagnóstico: caché de la página (todas son `force-dynamic` y el RSC trae el dato nuevo), redirección en `proxy.ts`, hojas de estilo, precarga de enlaces, refresco con una Server Action (`refresh()` de `next/cache`) y actualizar un estado local al terminar.
- **Corregido: `AuthProvider` consultaba `users` cada ~125 ms en cada pestaña** (`src/hooks/use-user.tsx`: el `useEffect` dependía del perfil que él mismo actualizaba). Ahora lee el contexto una vez al cargar y lo vuelve a leer solo con `onAuthStateChange` (entrar, salir, cambio de usuario) o con `refreshProfile()` al guardar "Mi perfil". Medido con una pestaña abierta en el tablero: **479 consultas por minuto antes; 0 por minuto en reposo después** (14 en el primer minuto, contado desde 3 s después de cargar).
- Las pruebas E2E eligen archivos con `tests/e2e/helpers/files.ts` (`setFiles`), que espera a que React haya hidratado el `<input>`: en `npm start` el evento `load` llega antes que la hidratación y el `change` se perdía.
- Se quitó `src/app/dashboard/loading.tsx` (esqueleto de carga de todo `/dashboard`): en `npm start`, al abrir una página por URL justo después de iniciar sesión, a veces el contenido aparecía dos veces (dos áreas de pregunta, dos "No tienes permiso"). Con el esqueleto falló 1 de 55 ejecuciones repetidas; sin él, 0 de 110. Al navegar ya no se ve el esqueleto: se queda la página anterior hasta que llega la nueva.
