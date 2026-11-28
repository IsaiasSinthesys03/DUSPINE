# M8 – Incidencias operativas

**Requisitos:** RF-M8-01 a RF-M8-12 · **Rutas:** `/dashboard/incidencias`, `/dashboard/incidencias/nueva`, `/dashboard/incidencias/[id]` · **Permisos:** `obras.ver` (ver), `incidencias.registrar`, `incidencias.gestionar`, `incidencias.comentar` · **Fase:** 12 · **SQL:** `04b` §2.4–2.6

## 1. Objetivo
Que las incidencias se registren, asignen, comenten y cierren desde el panel —el cabo desde su celular— y que cada una cuente de inmediato en el tablero de riesgo.

## 2. Integración con los hitos
- Las incidencias del panel se guardan en la **misma tabla** `incidents` con `source = 'panel'`. El tablero ya cuenta `status in ('OPEN','IN_REVIEW')`, así que una incidencia nueva aumenta "Incidencias abiertas" de su obra en la siguiente carga del tablero (o al instante con M12).
- El resumen del Hito 1 cuenta **solo** `source = 'csv'`: registrar incidencias en el panel no cambia "50/50".
- El reinicio de datos borra todas las incidencias (de ambos orígenes) y, en cascada, su historial, comentarios y fotos.

## 3. Reglas

### 3.1 Campos
| Campo | Regla |
|---|---|
| Obra* | Obras activas. El cabo solo ve las obras donde es miembro (ver §3.4). |
| Categoría* | MATERIAL, CLIMA, SEGURIDAD, CALIDAD, PROYECTO, MANO_DE_OBRA (las del CSV) |
| Prioridad* | NORMAL o CRITICAL ("Crítica") |
| Título* | 3 a 120 caracteres |
| Descripción* | 1 a 1000 caracteres |
| Fecha* | `occurred_on`, hoy por omisión; no futura |
| Ubicación en obra | hasta 120 caracteres ("Eje 4, nivel 2") |
| Costo estimado | ≥ 0; solo lo ve y edita quien tiene `incidencias.gestionar` |
| Fotos del problema | 0 a 5 (M9) |
- Folio: lo asigna la base (máximo de la obra + 1). Se muestra como `B-15`.
- Duplicado (misma obra, fecha y título) → "Ya existe una incidencia con ese título en esa fecha".

### 3.2 Estados y transiciones (pura: `features/incidencias/transitions.ts`)
```text
           enviar a revisión (asignado o gestión; requiere ≥1 foto de solución)
  OPEN ─────────────────────────────► IN_REVIEW ──── cerrar (gestión; costo real opcional) ──► CLOSED
   │  ◄──────── devolver (gestión; motivo) ──┘                                                   │
   │                                         │                                                    │
   └── rechazar (gestión; motivo) ─► REJECTED ◄── rechazar (gestión; motivo) ┘   reabrir (gestión; motivo)
                                        └────────────── reabrir (gestión; motivo) ──► OPEN ◄──────┘
```
| Español | Código | Cuenta como abierta en el tablero |
|---|---|---|
| Abierta | OPEN | Sí |
| En revisión | IN_REVIEW | Sí |
| Cerrada | CLOSED | No |
| Rechazada | REJECTED | No |

La misma tabla está en la función SQL `incident_transition_allowed` y en el trigger `guard_incident_update`; la UI solo muestra los botones permitidos.

### 3.3 Quién hace qué
| Acción | Gerente / Residente (`incidencias.gestionar`) | Cabo creador | Asignado |
|---|---|---|---|
| Registrar | ✔ cualquier obra | ✔ obras donde es miembro | — |
| Editar título, descripción, categoría, prioridad, ubicación | ✔ | ✔ mientras esté Abierta | — |
| Fotos del problema | ✔ | ✔ mientras esté Abierta | — |
| Asignar / reasignar | ✔ (a miembros de la obra) | | |
| Fotos de la solución | ✔ | | ✔ mientras esté Abierta |
| Enviar a revisión | ✔ | | ✔ |
| Cerrar, devolver, rechazar, reabrir | ✔ | | |
| Costo estimado y real | ✔ | | |
| Comentar | ✔ | ✔ | ✔ |

### 3.4 Visibilidad
- Quien tiene `incidencias.gestionar` o `datos.cargar` (gerente, residente) ve las incidencias de **todas** las obras.
- Los demás (cabo y roles personalizados sin esos permisos) ven **solo** las incidencias de las obras donde están en el equipo (`project_members`), junto con su historial, comentarios y fotos. Lo aplica la RLS (`can_see_project_incidents`, `04b` §2.3 y §3), así que también vale para Realtime, la lista, el detalle por URL, el conteo de "Incidencias abiertas" del tablero y el bloque de críticas.
- Por eso el tablero de un cabo cuenta solo las incidencias de sus obras. En el seed el cabo es miembro de A, B y C, así que ve las mismas cifras que el gerente.
- Abrir por URL una incidencia de otra obra muestra "No encontramos esa incidencia o no tienes acceso a ella" (no se distingue entre no existir y no tener acceso).

### 3.5 Costos protegidos en la base (decisión de la Fase 15)
- Ver y editar costos es la capacidad `incidencias.costos` (separada de `incidencias.gestionar`).
- **Lectura:** las columnas `estimated_cost` y `actual_cost` de `incidents` no tienen privilegio `SELECT` para `authenticated` ni `anon`: un `select` directo de ellas falla con *permission denied* para **cualquier** usuario, incluidos Gerente y Residente. Los costos se leen solo con la función `incident_costs(p_incident_ids, p_project)` (`SECURITY DEFINER`, `search_path` fijo), que exige `incidencias.costos`, la organización del usuario y que pueda ver la incidencia; sin la capacidad responde *No tienes permiso para ver costos*.
- **Escritura:** `guard_incident_update` (cambiar costos) y `guard_incident_insert_costs` (fijar costo al registrar) exigen `incidencias.costos` (o `datos.cargar` para el CSV).
- La lista, los totales, el detalle de incidencia y el detalle de obra (tarjetas de costos) leen los costos con esa función. Realtime no envía las columnas de costo (privilegio por columna).

## 4. Interfaz

### 4.1 Lista (`/dashboard/incidencias`)
```text
Incidencias                                              [+ Registrar incidencia]
Costo estimado abierto: $412,300.00 · Costo real (cerradas): $96,000.00        (solo gestión)
[Buscar…] Obra (Todas ▾) Estado (Abiertas ▾) Prioridad (Todas ▾) Asignado (Todos ▾) [ ] Solo mías

Folio  Fecha       Obra  Título                         Prioridad  Estado       Asignado       Origen
B-15   23/11/2026  B     Fuga en cimbra eje 4           Crítica    Abierta      Juan Pérez     Panel
B-14   18/03/2026  B     Retraso de entrega de acero…   Normal     En revisión  —              CSV
```
- Filtros en la URL (`?obra=B&estado=abiertas&mias=1`) para compartir enlaces.
- "Solo mías" = creadas por mí o asignadas a mí. Para el cabo viene marcado por omisión.
- Paginación de 25; orden por fecha descendente.
- En 375 px: tarjetas con folio, título, prioridad, estado y obra.

### 4.2 Registrar (`/dashboard/incidencias/nueva`) — diseño para celular primero
```text
┌──────────── 375 px ────────────┐
│ ← Registrar incidencia          │
│ Obra*        [B · Puente…   ▾] │
│ Categoría*   [Seguridad     ▾] │
│ Prioridad*   (•) Normal ( ) Crítica │
│ Título*      [               ] │
│ Descripción* [               ] │
│              [               ] │
│ Fecha*       [23/11/2026    ] │
│ Ubicación    [Eje 4, nivel 2 ] │
│ Fotos del problema (0 de 5)    │
│ ⚠ No fotografíes rostros ni    │
│   personas.                    │
│ [📷 Tomar o elegir foto]       │
│ [ miniatura ✕ ] [ miniatura ✕ ]│
│                                │
│ [   Registrar incidencia   ]   │  ← botón fijo abajo, 48 px de alto
└────────────────────────────────┘
```
- Campos de 44 px mínimo de alto; teclado numérico en costo; sin desplazamiento horizontal.
- Si hay error de red, el formulario conserva lo escrito (estado del cliente) y muestra "No se pudo registrar. Revisa tu conexión e intenta de nuevo."
- Al terminar: "Incidencia B-15 registrada" y va al detalle.

### 4.3 Detalle (`/dashboard/incidencias/[id]`)
```text
B-15 · Fuga en cimbra eje 4                        ● Crítica   ● Abierta
Obra B · 23/11/2026 · Eje 4, nivel 2 · Registró: Juan Pérez (Cabo) · Origen: Panel
Asignado: — [Asignar ▾]                               (gestión)
Costo estimado $8,500.00  Costo real —  [Editar costos] (gestión)

Descripción …
Fotos del problema [m][m]          Fotos de la solución [+ Agregar] (asignado o gestión)

Acciones: [Enviar a revisión] [Rechazar]          (según transiciones y permisos)

Comentarios                         Historial
Ana (Residente) · hace 5 min        23/11 10:02 Juan Pérez creó la incidencia
"Ya pedí el material"               23/11 10:15 Ana asignó a Pedro Díaz
[Escribe un comentario…] [Enviar]   23/11 11:40 Pedro Díaz agregó foto de solución
```
- Cambiar a Rechazada, devolver o reabrir abre un diálogo con "Motivo*" (5 a 500 caracteres).
- Cerrar abre un diálogo con "Costo real" opcional.
- El historial sale de `incident_events` (con nombre del actor) en orden cronológico.
- Las incidencias del CSV muestran "Origen: CSV" y su historial empieza en el primer cambio.

### 4.4 Tablero (cambio menor de M4)
- Bloque "Incidencias críticas abiertas" (recuperado del panel anterior, antes "panic room"): las 5 más recientes de todas las obras con enlace al detalle. Se oculta si no hay.
- Las cifras de la tabla de riesgo no cambian de origen.

### 4.5 Menú
Nuevo ítem "Incidencias" (permiso `obras.ver`) entre "Tablero" y "Carga de datos". El cabo ve: Tablero, Incidencias, Asistente IA (y el botón flotante "+ Registrar" en celular).

## 5. Funciones

### Puras
```ts
// features/incidencias/schemas.ts
export const incidentCreateSchema: z.ZodType<IncidentCreateInput>
export const incidentEditSchema, statusChangeSchema, costSchema, commentSchema

// features/incidencias/transitions.ts
export type IncidentStatus = 'OPEN' | 'IN_REVIEW' | 'CLOSED' | 'REJECTED'
export type Transition = { to: IncidentStatus; action: 'enviar_revision' | 'cerrar' | 'devolver' | 'rechazar' | 'reabrir'; needsReason: boolean; needsSolutionPhoto: boolean }
export function allowedTransitions(
  from: IncidentStatus,
  who: { canManage: boolean; isAssignee: boolean; hasSolutionPhoto: boolean }
): Transition[]

// features/incidencias/filters.ts
export function parseIncidentFilters(searchParams: Record<string, string | undefined>): IncidentFilters
```

### Consultas y acciones
```ts
// features/incidencias/queries.ts
export async function listIncidents(f: IncidentFilters, page: number): Promise<{ rows: IncidentRow[]; total: number; totals: { openEstimated: number; closedActual: number } }>
export async function getIncident(id: string): Promise<IncidentDetail>   // con fotos (URLs firmadas), comentarios, historial, miembros asignables
export async function listCriticalOpen(limit = 5): Promise<IncidentRow[]>

// features/incidencias/actions.ts
export async function createIncident(input: unknown): Promise<Result<{ id: string; label: string }>>  // incidencias.registrar
export async function editIncident(id: string, input: unknown): Promise<Result>
export async function assignIncident(id: string, userId: string | null): Promise<Result>              // incidencias.gestionar
export async function changeIncidentStatus(id: string, input: unknown): Promise<Result>              // según transitions
export async function updateIncidentCosts(id: string, input: unknown): Promise<Result>               // incidencias.gestionar
export async function addComment(id: string, body: unknown): Promise<Result>                         // incidencias.comentar
```
- `createIncident` inserta con `source: 'panel'`, `status: 'OPEN'`, `created_by: ctx.userId`, sin folio (lo pone la base).
- Los errores de los triggers (`P0001`, `42501`) se traducen a su mensaje en español sin exponer detalles de SQL.
- Después de cada acción: `revalidatePath('/dashboard')`, la lista y el detalle.

### Reutilización (ver `03_REFACTORIZACION.md` §7)
`create-incident-modal.tsx` → `features/incidencias/components/incident-form.tsx`; `global-incidents-table.tsx` → `incidents-table.tsx`; `incident-detail-drawer.tsx` → página de detalle; `incident-audit-log.tsx` → `incident-history.tsx`; `panic-room.tsx` → `critical-incidents.tsx`; `lib/enum-labels.ts` (ya existe) se amplía con REJECTED y categorías.

## 6. Criterios de aceptación
- [ ] El cabo, desde 375 px, registra una incidencia en B con 2 fotos; aparece con el siguiente folio de B (por ejemplo `B-21`) y "Incidencias abiertas" de B en el tablero sube en 1.
- [ ] El resumen del Hito 1 sigue diciendo 50/50 después de registrar incidencias en el panel.
- [ ] El cabo no ve la obra donde no es miembro en el selector; por API recibe el error de permiso.
- [ ] Un cabo miembro solo de B ve en la lista únicamente incidencias de B; al abrir por URL una de A ve "No encontramos esa incidencia o no tienes acceso a ella".
- [ ] El residente asigna la incidencia a un miembro de B; el asignado sube una foto de solución y la envía a revisión.
- [ ] Sin foto de solución, "Enviar a revisión" no aparece y la base lo rechaza.
- [ ] El residente la cierra con costo real $7,900.00; deja de contar como abierta en el tablero.
- [ ] Rechazar sin motivo no se permite; con motivo, el historial muestra el motivo.
- [ ] Reabrir una cerrada exige motivo y la vuelve a contar como abierta.
- [ ] Cada cambio aparece en el historial con actor y hora.
- [ ] El cabo no ve costos ni el selector de asignación.
- [ ] La lista filtra por obra, estado, prioridad, asignado y "Solo mías", y los filtros quedan en la URL.
- [ ] B sigue en rojo y A y C en verde; `demo.spec.ts` pasa.

## 7. Pruebas
| Tipo | Caso |
|---|---|
| Unitaria | `allowedTransitions` para las 4 posiciones × (gestión, asignado, otro) × (con/sin foto de solución) |
| Unitaria | `incidentCreateSchema`: fecha futura, título de 2 caracteres, costo negativo, descripción de 1001 |
| Unitaria | `parseIncidentFilters` con valores inválidos → valores por omisión |
| DB | Casos de `04b` §7 relacionados con incidencias, incluida la visibilidad del cabo miembro de una sola obra (incidencias, historial, comentarios y fotos) |
| E2E | Flujo completo del cabo en 375 px y del residente; al final la incidencia queda **Rechazada** con motivo "Prueba E2E" (no cuenta como abierta) |
