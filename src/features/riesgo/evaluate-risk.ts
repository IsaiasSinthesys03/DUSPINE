// Regla de riesgo (docs/modulos/M4_TABLERO_Y_RIESGO.md §2 y §3). Función pura, O(n).
//
// Por obra:
// 1. Semana de corte = la semana más alta con avance real no nulo.
// 2. Desviación = planeado − real en la semana de corte, redondeada a 1 decimal.
// 3. Estado: 'sin_programa' si no hay filas o ninguna tiene real; 'riesgo' si la desviación
//    (ya redondeada) es > umbral; 'en_plan' en otro caso (incluye adelantos).

export type ScheduleRow = { projectId: string; week: number; planned: number; actual: number | null }

export type RiskStatus = 'riesgo' | 'en_plan' | 'sin_programa'

export type RiskResult = {
  projectId: string
  status: RiskStatus
  cutoffWeek: number | null
  planned: number | null
  actual: number | null
  deviation: number | null
  /** Semanas consecutivas, hasta el corte, con desviación > umbral. */
  weeksOverThreshold: number
}

/**
 * Desviación redondeada a 1 decimal (mitades alejándose de cero). Se calcula en centésimas
 * enteras para evitar errores de punto flotante (p. ej. 10.05 → 10.1, no 10.0).
 */
export function deviationOf(planned: number, actual: number): number {
  const cents = Math.round(planned * 100) - Math.round(actual * 100)
  const tenths = Math.sign(cents) * Math.round(Math.abs(cents) / 10)
  return tenths / 10 || 0 // evita -0
}

export function evaluateRisk(projectIds: string[], rows: ScheduleRow[], threshold: number): RiskResult[] {
  // Agrupar por obra en una sola pasada
  const byProject = new Map<string, ScheduleRow[]>()
  for (const id of projectIds) byProject.set(id, [])
  for (const r of rows) byProject.get(r.projectId)?.push(r)

  return projectIds.map((projectId) => {
    const list = byProject.get(projectId)!
    let cutoff: ScheduleRow | null = null
    const withActual: ScheduleRow[] = []
    for (const r of list) {
      if (r.actual === null) continue
      withActual.push(r)
      if (!cutoff || r.week > cutoff.week) cutoff = r
    }

    if (!cutoff) {
      return { projectId, status: 'sin_programa', cutoffWeek: null, planned: null, actual: null, deviation: null, weeksOverThreshold: 0 }
    }

    const deviation = deviationOf(cutoff.planned, cutoff.actual!)

    // Semanas consecutivas sobre el umbral, contando hacia atrás desde el corte
    const devByWeek = new Map(withActual.map((r) => [r.week, deviationOf(r.planned, r.actual!)]))
    let weeksOverThreshold = 0
    for (let w = cutoff.week; devByWeek.has(w) && devByWeek.get(w)! > threshold; w--) weeksOverThreshold++

    return {
      projectId,
      status: deviation > threshold ? 'riesgo' : 'en_plan',
      cutoffWeek: cutoff.week,
      planned: cutoff.planned,
      actual: cutoff.actual,
      deviation,
      weeksOverThreshold,
    }
  })
}

const STATUS_ORDER: Record<RiskStatus, number> = { riesgo: 0, en_plan: 1, sin_programa: 2 }

/** Orden del tablero: riesgo (desviación de mayor a menor), en plan (igual) y al final sin programa. */
export function sortRiskResults<T extends RiskResult>(results: T[]): T[] {
  return [...results].sort(
    (a, b) => STATUS_ORDER[a.status] - STATUS_ORDER[b.status] || (b.deviation ?? 0) - (a.deviation ?? 0)
  )
}
