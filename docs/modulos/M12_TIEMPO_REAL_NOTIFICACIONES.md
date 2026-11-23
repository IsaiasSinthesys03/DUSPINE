# M12 – Tiempo real y notificaciones

**Requisitos:** RF-M12-01 a RF-M12-06 · **Rutas:** campana en el encabezado (todas las páginas) y `/dashboard/notificaciones` · **Permiso:** cualquier usuario con sesión (solo ve las suyas) · **Fase:** 16 · **SQL:** `04b` §2.9 y §4

## 1. Objetivo
Que el panel se actualice solo cuando cambian incidencias o el avance, y que cada usuario reciba avisos dentro del panel cuando le asignan una incidencia, cambia el estado de una en la que participa o alguien comenta. Sin correo, sin WhatsApp y sin notificaciones push.

## 2. Reglas
- **Tiempo real:** Supabase Realtime (`postgres_changes`) con el cliente del navegador y la sesión del usuario; la RLS filtra lo que recibe. Es parte de Supabase en la nube (plan gratuito): costo $0.
- Suscripciones:
  | Página | Tabla y evento | Efecto |
  |---|---|---|
  | Tablero | `incidents` (*), `progress_captures` (INSERT) | `router.refresh()` con espera de 1 s para agrupar cambios; vuelve a medir la regla (registra `risk_rule` como cualquier recarga) |
  | Lista de incidencias | `incidents` (*) | `router.refresh()` agrupado; banda "Hay N cambios nuevos" si el usuario está escribiendo en un filtro |
  | Detalle de incidencia | `incidents` UPDATE de ese id, `incident_comments` INSERT de ese id | refresca detalle, historial y comentarios |
  | Detalle de obra (Avance) | `progress_captures` INSERT de esa obra | refresca la galería |
  | Encabezado (campana) | `notifications` INSERT/UPDATE del usuario | contador y lista |
- **Notificaciones** (las crean triggers en la base, `04b` §2.9):
  | Tipo | Cuándo | Para quién |
  |---|---|---|
  | `asignada` | Se asigna una incidencia | El asignado |
  | `estado` | Cambia el estado | Creador, asignado y quienes comentaron |
  | `comentario` | Nuevo comentario | Creador, asignado y quienes comentaron |
  Nunca se notifica a quien hizo el cambio ni a usuarios desactivados.
- Se conservan 90 días; la página muestra las últimas 50.
- Si Realtime se desconecta, se muestra un punto gris "Sin actualización en vivo" en el encabezado y se reintenta; la página sigue funcionando con recargas normales.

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
// lib/realtime/use-realtime-refresh.ts (cliente)
export function useRealtimeRefresh(subs: { table: string; event?: '*' | 'INSERT' | 'UPDATE'; filter?: string }[], opts?: { debounceMs?: number }): { live: boolean }

// lib/realtime/debounce.ts (pura)
export function createBatcher(ms: number, flush: (n: number) => void): { push(): void; cancel(): void }

// features/notificaciones/queries.ts
export async function listNotifications(limit = 50): Promise<NotificationRow[]>
export async function unreadCount(): Promise<number>

// features/notificaciones/actions.ts
export async function markRead(id: string): Promise<Result>
export async function markAllRead(): Promise<Result<{ updated: number }>>

// features/notificaciones/format.ts (pura)
export function notificationText(n: NotificationRow): { title: string; body: string; href: string }
```
- El canal se crea en un `useEffect` y se elimina al desmontar (`supabase.removeChannel`).
- Limpieza de 90 días: `delete from notifications where created_at < now() - interval '90 days'` al abrir la página de notificaciones (sin cron).

### Reutilización (ver `03_REFACTORIZACION.md` §7)
`hooks/use-realtime-incidents.ts` → `lib/realtime/use-realtime-refresh.ts` (genérico, con agrupación y estado `live`).

## 5. Criterios de aceptación
- [ ] Con dos navegadores (gerente en el tablero, cabo registrando en celular), el tablero actualiza "Incidencias abiertas" de B en ≤ 3 s sin recargar.
- [ ] Una captura de avance actualiza el semáforo del tablero abierto en ≤ 3 s.
- [ ] Al asignar una incidencia al cabo, su campana sube a 1 en ≤ 3 s; al abrirla, baja a 0.
- [ ] Quien hace el cambio no recibe notificación de su propio cambio.
- [ ] Un usuario no recibe por Realtime filas de otra organización ni notificaciones de otro usuario.
- [ ] Al cortar la red, aparece "Sin actualización en vivo"; al volver, "En vivo".
- [ ] `demo.spec.ts` sigue pasando (las métricas de la regla siguen < 200 ms aunque haya refrescos en vivo).

## 6. Pruebas
| Tipo | Caso |
|---|---|
| Unitaria | `createBatcher`: 5 eventos en 200 ms → un solo `flush(5)`; `cancel` evita el flush |
| Unitaria | `notificationText` para los 3 tipos y estados en español |
| DB | Destinatarios de `notify_incident` (excluye actor y desactivados); RLS de `notifications` |
| E2E | Dos contextos de Playwright (gerente y cabo): asignar → campana del cabo = 1; registrar como cabo → tablero del gerente cambia sin recargar |
