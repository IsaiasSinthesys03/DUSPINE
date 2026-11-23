# M7 – Obras y equipo por obra

**Requisitos:** RF-M7-01 a RF-M7-08 · **Rutas:** `/dashboard/obras`, `/dashboard/obras/nueva`, `/dashboard/obras/[id]` (pestañas), `/dashboard/obras/[id]/editar` · **Permisos:** `obras.ver` (ver), `obras.editar` (crear y editar), `equipo.gestionar` (equipo de la obra) · **Fase:** 11 · **SQL:** `04b_BASE_DE_DATOS_OPERACION.md` §2.3

## 1. Objetivo
Recuperar la administración de obras (lista, alta, edición, equipo asignado y resumen de costos) sin cambiar el tablero de los hitos ni la regla de riesgo.

## 2. Reglas
- La **clave** (`code`) es de 1 a 8 caracteres `A–Z` y `0–9`, única por organización, y **no se edita** después de crearla: los documentos se asignan por el prefijo `Obra{code}_` (M2).
- Una obra no se borra: se **desactiva** (`is_active = false`). Las obras inactivas no aparecen en el tablero, en la carga de datos ni en el selector del asistente; sí aparecen en la lista con el filtro "Inactivas".
- Las fechas son opcionales; si están las dos, `fin ≥ inicio`.
- `phase`: Preliminares, Cimentación, Estructura, Instalaciones, Acabados, Entrega.
- `contingency_budget` (presupuesto de contingencia) ≥ 0, en MXN.
- **Resumen de costos de la obra:** suma de `estimated_cost` de incidencias abiertas (OPEN, IN_REVIEW) = "Costo estimado en riesgo"; suma de `actual_cost` de cerradas = "Costo real ejercido"; disponible = contingencia − costo real ejercido.
- **Equipo de la obra:** usuarios de la organización asignados a la obra. Un cabo solo puede registrar incidencias en obras donde es miembro (M8). Gerente y residente pueden registrar en cualquiera.

## 3. Interfaz

### 3.1 Lista de obras (`/dashboard/obras`)
```text
Obras                                                [+ Nueva obra]   (solo obras.editar)
[Buscar por clave o nombre…]  Estado: (Activas ▾)   Fase: (Todas ▾)

Clave  Obra                              Fase         Semáforo     Incidencias abiertas  Equipo
B      Puente vehicular Periférico km 12 Estructura   ● En riesgo  14 (7 críticas)       3
C      Nave industrial Umán              Acabados     ● En plan    8 (2)                 3
A      Residencial Los Almendros         Acabados     ● En plan    6 (1)                 3
```
- El semáforo reutiliza `getProjectRiskBoard()` (no se recalcula otra regla).
- En 375 px la tabla se convierte en tarjetas (clave, nombre, semáforo, incidencias).

### 3.2 Nueva / editar obra
```text
Nueva obra
Clave*        [ D    ]   (no se puede cambiar después)
Nombre*       [                                    ]
Ubicación     [                                    ]
Inicio        [AAAA-MM-DD]   Fin [AAAA-MM-DD]
Fase          [Preliminares ▾]
Contingencia  [$ 0.00      ]
                                   [Cancelar] [Guardar obra]
```
- Validación con zod (`obraSchema`), errores bajo cada campo.
- Al guardar: toast "Obra D creada" y redirige al detalle.
- En editar: botón "Desactivar obra" con confirmación ("La obra dejará de verse en el tablero. Sus datos se conservan.") y "Reactivar" si está inactiva.

### 3.3 Detalle de obra (`/dashboard/obras/[id]`) con pestañas
`Resumen` (lo actual de M4: gráfica, programa, incidencias) · `Incidencias` (M8, filtrada a la obra) · `Avance` (M10, galería por semana) · `Equipo`.

Encabezado agrega tarjetas de costos:
```text
Contingencia $1,500,000.00 · Costo estimado en riesgo $412,300.00 · Costo real ejercido $96,000.00 · Disponible $1,404,000.00
```

### 3.4 Pestaña Equipo
```text
Equipo de la obra B                                   [+ Asignar personas] (equipo.gestionar)
Nombre             Correo                    Rol         Asignado
Mariana López      gerente@duspine.test      Gerente     23/11/2026   [Quitar]
…
```
- "Asignar personas": diálogo con lista multiselección de usuarios activos no asignados.
- No se puede quitar a alguien que tiene incidencias **asignadas abiertas** en esa obra: "No se puede quitar: tiene 2 incidencias asignadas abiertas en esta obra".

## 4. Funciones

### `features/obras/schemas.ts` (puro)
```ts
export const PHASES = ['PRELIMINARES','CIMENTACION','ESTRUCTURA','INSTALACIONES','ACABADOS','ENTREGA'] as const
export const obraSchema = z.object({
  code: z.string().trim().toUpperCase().regex(/^[A-Z0-9]{1,8}$/, 'Usa de 1 a 8 letras mayúsculas o números'),
  name: z.string().trim().min(3).max(120),
  location: z.string().trim().max(160).optional(),
  startDate: isoDate.optional(), endDate: isoDate.optional(),
  phase: z.enum(PHASES).optional(),
  contingencyBudget: z.coerce.number().min(0).max(999_999_999_999),
}).refine(d => !d.startDate || !d.endDate || d.endDate >= d.startDate, { path: ['endDate'], message: 'La fecha de fin debe ser igual o posterior al inicio' })
export const obraUpdateSchema = obraSchema.omit({ code: true })
```

### `features/obras/costs.ts` (puro)
```ts
export function projectCostSummary(
  contingency: number,
  incidents: { status: string; estimatedCost: number; actualCost: number | null }[]
): { contingency: number; atRisk: number; spent: number; available: number }
```

### `features/obras/queries.ts`
```ts
export async function listProjects(f: { q?: string; active?: boolean; phase?: string }): Promise<ProjectListRow[]>
export async function getProjectHeader(id: string): Promise<ProjectHeader & { costs: CostSummary }>
export async function listProjectMembers(projectId: string): Promise<MemberRow[]>
```

### `features/obras/actions.ts` (Server Actions)
```ts
export async function createProject(input: unknown): Promise<Result<{ id: string }>>      // obras.editar
export async function updateProject(id: string, input: unknown): Promise<Result>           // obras.editar
export async function setProjectActive(id: string, active: boolean): Promise<Result>       // obras.editar
export async function addProjectMembers(projectId: string, userIds: string[]): Promise<Result<{ added: number }>>  // equipo.gestionar
export async function removeProjectMember(projectId: string, userId: string): Promise<Result>                       // equipo.gestionar
```
- `Result<T> = { ok: true } & T | { ok: false; error: string }`.
- Clave duplicada → "Ya existe una obra con la clave D".
- Todas llaman `requirePermission` y validan con zod antes de tocar la base.

### Reutilización del código anterior (ver `03_REFACTORIZACION.md` §7)
`project-setup-drawer.tsx` → `features/obras/components/project-form.tsx` (sin mapa, portada ni geocerca); `projects-table.tsx` → `features/obras/components/projects-table.tsx`; `financial-header.tsx` → `features/obras/components/cost-cards.tsx`.

## 5. Criterios de aceptación
- [ ] El gerente crea la obra "D · Bodega Kanasín" y aparece en la lista y en el tablero como "Sin programa".
- [ ] Crear otra obra con clave "D" muestra "Ya existe una obra con la clave D".
- [ ] La clave no se puede editar; nombre, fase y contingencia sí.
- [ ] Desactivar D la quita del tablero y del selector del asistente; reactivarla la regresa.
- [ ] El residente y el cabo ven la lista pero no el botón "Nueva obra"; por URL `/dashboard/obras/nueva` ven "No tienes permiso…".
- [ ] El encabezado de B muestra la contingencia y "Costo estimado en riesgo" = suma de `estimated_cost` de sus incidencias OPEN e IN_REVIEW.
- [ ] Asignar y quitar personas en la pestaña Equipo; no se puede quitar a quien tiene incidencias asignadas abiertas.
- [ ] En 375 px la lista se ve como tarjetas sin desplazamiento horizontal.
- [ ] `demo.spec.ts` sigue pasando.

## 6. Pruebas
| Tipo | Caso |
|---|---|
| Unitaria | `obraSchema`: clave en minúsculas se convierte a mayúsculas; "D-1" inválida; fin < inicio inválido |
| Unitaria | `projectCostSummary` con incidencias abiertas, cerradas y rechazadas (las rechazadas no suman) |
| DB | Residente no puede `insert` en `projects`; otra organización no ve `project_members` |
| E2E | Crear, editar, desactivar y reactivar una obra temporal "Z9" y dejarla inactiva al final (no toca A, B ni C) |
