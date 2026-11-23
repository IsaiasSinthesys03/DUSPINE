# M10 – Captura de avance semanal con fotos (función nueva)

**Requisitos:** RF-M10-01 a RF-M10-08 · **Rutas:** `/dashboard/avance` (captura) y pestaña "Avance" de `/dashboard/obras/[id]` (galería) · **Permisos:** `avance.capturar` (capturar), `obras.ver` (ver galería) · **Fase:** 14 · **SQL:** `04b` §2.8

## 1. Objetivo
Que el residente registre cada semana el avance real de la obra con 1 a 5 fotos, que ese valor alimente la regla de riesgo y que el detalle de la obra muestre una galería por semana. **Es una función nueva**: el sistema anterior no capturaba avance.

## 2. Integración con la regla de riesgo
- La captura se guarda en `progress_captures` y un trigger actualiza `project_schedule.actual_progress` de esa obra y semana (`actual_source = 'panel'`).
- `evaluateRisk` **no cambia**: lee `project_schedule` como siempre. La nueva semana de corte es la más alta con avance real.
- Solo se capturan semanas que ya existen en el programa (cargado por CSV, con su avance planeado). No se crean semanas nuevas desde el panel, por eso el Hito 1 sigue contando 36.
- Una corrección es una captura nueva: el historial conserva todas; la tabla del programa muestra la última.
- Volver a cargar `programa_obra.csv` **no** cambia el avance real de las semanas capturadas en el panel (`actual_source = 'panel'`): conservan su valor y su origen. El avance planeado y la fecha sí se actualizan siempre. El resultado de la carga agrega "Se conservaron X semanas capturadas en el panel" cuando X > 0 (M2). Lo garantizan la acción de carga y el trigger `guard_schedule_update` (`04b` §2.8).

## 3. Reglas
| Campo | Regla |
|---|---|
| Obra* | Obras activas con programa cargado |
| Semana* | Semanas del programa; por omisión, la primera semana posterior a la semana de corte (o la de corte si ya es la última) |
| Avance real*| 0 a 100, con hasta 2 decimales |
| Nota | hasta 500 caracteres |
| Fotos* | de 1 a 5 (M9), con pie opcional de hasta 120 caracteres |
- Advertencias (no bloquean): el avance es **menor** que el de la semana anterior ("El avance es menor que el de la semana 11 (64%)"); sube más de 15 puntos en una semana.
- Vista previa antes de guardar: "Con este avance, la desviación de B en la semana 13 sería 18.0 pts → En riesgo". Se calcula con `evaluateRisk` sobre los datos del programa más la captura propuesta (función pura, sin guardar).

## 4. Interfaz

### 4.1 Captura (`/dashboard/avance`) — funciona en 375 px
```text
Capturar avance semanal
Obra*    [B · Puente vehicular… ▾]
Semana*  [13 (23/03/2026) ▾]    Planeado: 90%   Último real: 64% (sem 12)
Avance real* [ 70.5 ] %
Nota     [Se coló el estribo oriente…               ]
Fotos de avance* (0 de 5, mínimo 1)
⚠ No fotografíes rostros ni personas.
[📷 Tomar o elegir foto]
Vista previa: desviación 19.5 pts → ● En riesgo
                                     [Guardar avance]
```
- Al guardar: "Avance de B semana 13 guardado: 70.5% · 3 fotos" y enlace "Ver en la obra".
- Historial abajo: últimas 10 capturas (obra, semana, avance, anterior, quién, cuándo, nº de fotos).

### 4.2 Galería en el detalle de obra (pestaña "Avance")
```text
Avance de la obra B
Semana 13 · 23/03/2026 · 70.5% (antes 64%) · Ana Ruiz · 2 capturas    [▾]
  ┌────┐ ┌────┐ ┌────┐
  │    │ │    │ │    │   "Estribo oriente"  …
  └────┘ └────┘ └────┘
  Nota: Se coló el estribo oriente…
Semana 12 · 16/03/2026 · 64% (CSV, sin fotos)
```
- Semanas de la más reciente a la más antigua; cada semana agrupa sus capturas y fotos.
- Las semanas cargadas solo por CSV aparecen como "(CSV, sin fotos)".
- Clic en foto → visor de M9.
- La gráfica de la pestaña Resumen marca con un punto relleno las semanas capturadas en el panel.

## 5. Funciones

### Puras
```ts
// features/avance/schemas.ts
export const progressCaptureSchema = z.object({
  projectId: z.guid(), week: z.number().int().min(1).max(52),
  actualProgress: z.number().min(0).max(100).multipleOf(0.01),
  note: z.string().trim().max(500).optional(),
  photos: z.array(photoMetaSchema).min(1, 'Agrega al menos 1 foto de avance').max(5, 'Máximo 5 fotos'),
})

// features/avance/preview.ts
export function previewRisk(
  schedule: ScheduleRow[], projectId: string, week: number, actual: number, threshold: number
): { deviation: number; status: 'riesgo' | 'en_plan'; warnings: string[] }   // usa evaluateRisk
export function defaultWeek(schedule: ScheduleRow[]): number | null

// features/avance/gallery.ts
export function groupByWeek(captures: Capture[], photos: Photo[], schedule: ScheduleRow[]): WeekGroup[]
```

### Consultas y acciones
```ts
// features/avance/queries.ts
export async function getCaptureContext(projectId: string): Promise<{ schedule: ScheduleRow[]; lastCaptures: CaptureRow[] }>
export async function getProgressGallery(projectId: string): Promise<WeekGroup[]>   // con URLs firmadas

// features/avance/actions.ts
export async function captureProgress(input: unknown): Promise<Result<{ captureId: string; deviation: number; status: string }>>
```
- `captureProgress`: `requirePermission('avance.capturar')` → zod → llama la RPC `capture_progress` (transacción: captura + fotos + actualización del programa). Si la RPC falla, borra de Storage las fotos ya subidas. Después `revalidatePath('/dashboard')` y el detalle de la obra.
- La regla se mide y registra igual que siempre cuando se abre el tablero (no se agrega otra medición).

## 6. Criterios de aceptación
- [ ] El residente captura B semana 13 = 70.5% con 3 fotos; `project_schedule` de B semana 13 queda en 70.5 con origen panel.
- [ ] El tablero muestra B con semana de corte 13 y su desviación nueva; el semáforo se recalcula con la misma regla.
- [ ] Una captura que deja la desviación > 10 pone la obra en rojo y una que la deja ≤ 10 la regresa a verde (se prueba con la obra temporal Z8, ver §7).
- [ ] Sin fotos, "Guardar avance" muestra "Agrega al menos 1 foto de avance"; con 6, "Máximo 5 fotos".
- [ ] No se puede capturar una semana que no está en el programa.
- [ ] El cabo no ve "Avance" en el menú y por URL ve "No tienes permiso…"; sí ve la galería en el detalle de obra.
- [ ] La galería agrupa por semana, muestra avance anterior y nuevo, autor, nota y fotos.
- [ ] El Hito 1 sigue en 36/36 después de capturar.
- [ ] Recargar el programa de una obra con semanas capturadas conserva su avance real, actualiza el planeado y muestra "Se conservaron X semanas capturadas en el panel".
- [ ] Funciona en 375 px.
- [ ] `demo.spec.ts` sigue pasando (empieza con reinicio).

## 7. Pruebas
| Tipo | Caso |
|---|---|
| Unitaria | `previewRisk`: B sem 13 con 70.5 y planeado 90 → 19.5 en riesgo; con 85 → 5.0 en plan; advertencia si baja respecto a la semana anterior |
| Unitaria | `defaultWeek`: corte 12 de 17 → 13; corte 17 de 17 → 17; sin real → 1 |
| Unitaria | `groupByWeek` con capturas múltiples por semana y semanas solo CSV |
| DB | RPC con 0 fotos, 6 fotos, semana inexistente, cabo sin permiso; guardia de `project_schedule`; upsert del CSV sobre semana capturada conserva el avance real |
| Unitaria | `preserveCaptured` (M2): filas del CSV contra semanas `panel` → cuáles conservan avance y el conteo X |
| E2E | Con una obra temporal "Z8" con programa de 4 semanas (creada en la prueba): capturar sem 3 y comprobar el cambio de semáforo; al final desactivar Z8. No modifica A, B ni C. |
