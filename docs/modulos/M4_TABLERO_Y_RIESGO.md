# M4 – Regla de riesgo y tablero de obras (Hitos 2 y 3)

**Requisitos:** RF-M4-01 a RF-M4-08 · **Rutas:** `/dashboard` y `/dashboard/obras/[id]` · **Permiso:** `obras.ver`

## 1. Objetivo
Mostrar en una tabla qué obras van atrasadas contra su programa, pintando en rojo las que superan el umbral, y medir cuánto tarda la regla.

## 2. La regla (definición exacta)

Para cada obra:
1. **Semana de corte** = la semana más alta con `actual_progress` no nulo.
2. **Desviación** = `planned_progress − actual_progress` en la semana de corte, redondeada a 1 decimal.
3. **Estado:**
   - `sin_programa` si la obra no tiene filas en `project_schedule` o ninguna tiene avance real;
   - `riesgo` si desviación **> 10.0**;
   - `en_plan` si desviación **≤ 10.0** (incluye adelantos, desviación negativa).

Con el dataset: A = 3.0 → `en_plan` (verde); **B = 21.0 → `riesgo` (rojo)**; C = 6.0 → `en_plan` (verde).

El umbral vive en `features/riesgo/config.ts`:
```ts
export const RISK_THRESHOLD = Number(process.env.RISK_THRESHOLD ?? 10)
```

## 3. Funciones

### `features/riesgo/evaluate-risk.ts` (pura)
```ts
type ScheduleRow = { projectId: string; week: number; planned: number; actual: number | null }
type RiskResult = {
  projectId: string
  status: 'riesgo' | 'en_plan' | 'sin_programa'
  cutoffWeek: number | null
  planned: number | null
  actual: number | null
  deviation: number | null
  weeksOverThreshold: number   // semanas consecutivas, hasta el corte, con desviación > umbral
}
export function evaluateRisk(projectIds: string[], rows: ScheduleRow[], threshold: number): RiskResult[]
```
- Devuelve un resultado por cada `projectId`, aunque no tenga filas (→ `sin_programa`).
- `weeksOverThreshold` para B con el dataset = 6 (semanas 7 a 12).
- Complejidad O(n); sin acceso a base ni a fechas del sistema.

### `features/riesgo/queries.ts`
```ts
export async function getProjectRiskBoard(): Promise<{
  rows: Array<RiskResult & { code: string; name: string; openIncidents: number; criticalOpen: number }>
  timing: { ms: number; withinTarget: boolean }   // withinTarget = ms < 200
}>
```
1. `t_red0 = performance.now()`.
2. En paralelo (`Promise.all`): obras activas; filas de `project_schedule`; conteo de incidencias abiertas (`status in ('OPEN','IN_REVIEW')`) y críticas abiertas por obra. `redMs = performance.now() - t_red0`.
3. `t0 = performance.now()`; `evaluateRisk(...)`; `ms = performance.now() - t0` (redondeado a 2 decimales). **Solo el cálculo**, sin la consulta del paso 2.
4. `timing.ms = ms` y `timing.withinTarget = ms < 200`.
5. **Sin esperar** su resultado (`void`): `logUsage({ taskType: 'risk_rule', model: 'regla', latencyMs: ms, success: true, metadata: { obras: n, umbral } })` y `logUsage({ taskType: 'network_roundtrip', model: 'supabase', latencyMs: redMs, success: true, metadata: { operacion: 'tablero' } })`.
6. Orden: primero `riesgo` (desviación de mayor a menor), luego `en_plan`, al final `sin_programa`.

> **Latencia de red (decisión del 2026-11-23, `02_ARQUITECTURA.md` §4.5):** la ida y vuelta servidor → Supabase (~170 ms por la API, medido en la fase 2) **no** entra en "Regla de riesgo". Se registra aparte como `network_roundtrip` y se ve en Métricas, sin meta de 200 ms.

### `features/riesgo/queries.ts` – detalle
```ts
export async function getProjectDetail(projectId: string): Promise<{
  project: Project
  schedule: Array<{ week: number; weekStart: string; planned: number; actual: number | null; deviation: number | null }>
  risk: RiskResult
  incidents: Incident[]   // ordenadas por fecha descendente
}>
```

## 4. Interfaz

### 4.1 Tablero (`/dashboard`)
```text
Estado de las obras                         Regla de riesgo: 4.21 ms  [< 200 ms ✔]
Umbral: desviación mayor a 10 puntos = en riesgo

┌───────────────────────────────────────────────────────────────────────────────────┐
│ ● En riesgo │ B · Puente vehicular Periférico km 12 │ Sem 12 │ 85% │ 64% │ −21.0 │ 14 (7 críticas) │
│ ● En plan   │ C · Nave industrial Umán              │ Sem 12 │ 85% │ 79% │ −6.0  │ 8 (2)          │
│ ● En plan   │ A · Residencial Los Almendros         │ Sem 12 │ 85% │ 82% │ −3.0  │ 6 (1)          │
└───────────────────────────────────────────────────────────────────────────────────┘
Columnas: Estado · Obra · Semana de corte · Avance planeado · Avance real · Desviación · Incidencias abiertas
```
- Fila `riesgo`: fondo rojo claro en toda la fila (`bg-red-50 dark:bg-red-950/40`) e insignia roja "En riesgo" (`status-badge`). La desviación va en rojo y negrita.
- Fila `en_plan`: insignia verde "En plan".
- Fila `sin_programa`: texto gris, insignia gris "Sin programa", celdas con "—".
- La desviación se muestra con signo invertido para leerse como atraso: `−21.0 pts` (atraso) o `+2.0 pts` (adelanto).
- Arriba, 3 tarjetas KPI: "Obras en riesgo: 1 de 3", "Incidencias abiertas: 28", "Incidencias críticas abiertas: 10".
- Clic en una fila → `/dashboard/obras/[id]`.
- Estado vacío (sin programa cargado): ilustración simple + "Carga el programa de obra para ver el estado de las obras" + botón "Ir a Carga de datos" (solo si tiene `datos.cargar`).
- Leyenda del tiempo: "Regla de riesgo: X ms" con insignia verde "< 200 ms ✔" o roja "≥ 200 ms ✘". Tooltip: "Cálculo de la regla para las 3 obras, medido en el servidor. La consulta a la base se mide aparte en Métricas."

### 4.2 Detalle de obra (`/dashboard/obras/[id]`)
- Encabezado: código, nombre, ubicación, fechas e insignia de estado.
- Gráfica de líneas (recharts) por semana: "Planeado" (línea punteada gris) y "Real" (línea sólida; roja si la obra está en riesgo, verde si no). Eje Y 0–100 %. Una franja sombreada marca las semanas en que la desviación supera el umbral.
- Tabla del programa: semana, fecha, planeado, real, desviación (en rojo si > 10).
- Tabla de incidencias: folio, fecha, tipo, prioridad, estado, título, costo estimado (formato `$12,500.00`). Filtro por estado.
- Botón "Preguntar al asistente sobre esta obra" → `/dashboard/asistente?obra=<id>` con la obra preseleccionada.

## 5. Criterios de aceptación
- [ ] Con el dataset cargado: **B en rojo, A y C en verde**, en ese orden (B arriba).
- [ ] La desviación mostrada es exactamente 21.0, 6.0 y 3.0.
- [ ] "Regla de riesgo" muestra un valor < 200 ms en 10 recargas seguidas.
- [ ] Cada recarga del tablero agrega un registro `risk_rule` y uno `network_roundtrip` (`metadata.operacion = "tablero"`) en `ai_usage_logs`.
- [ ] Cambiar `RISK_THRESHOLD=5` y reiniciar pone a C en rojo (6 > 5); volver a 10 la regresa a verde.
- [ ] Una obra sin programa aparece en gris "Sin programa".
- [ ] El detalle de B muestra la gráfica con la franja desde la semana 7.

## 6. Pruebas unitarias de `evaluateRisk`
| Caso | Esperado |
|---|---|
| Dataset completo, umbral 10 | A en_plan 3.0; B riesgo 21.0; C en_plan 6.0 |
| Desviación exactamente 10.0 | en_plan |
| Desviación 10.1 | riesgo |
| Avance real vacío en las últimas semanas | usa la última semana con real |
| Obra sin filas | sin_programa |
| Adelanto (real > planeado) | en_plan, desviación negativa |
| `weeksOverThreshold` de B | 6 |
| 1000 filas | mediana de 5 corridas, tras 3 de calentamiento, < 50 ms (antes "< 5 ms" con una sola medición: podía fallar con el CPU ocupado por `npm run build` en paralelo; 50 ms sigue muy por debajo de la meta de 200 ms) |
