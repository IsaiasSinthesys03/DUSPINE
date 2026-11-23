// Resumen de costos de una obra (docs/modulos/M7_OBRAS_Y_EQUIPO.md §2). Función pura.
//   En riesgo  = suma de costo estimado de incidencias abiertas (OPEN, IN_REVIEW)
//   Ejercido   = suma de costo real de incidencias cerradas (CLOSED)
//   Disponible = contingencia − ejercido
// Las rechazadas (REJECTED) no suman en ningún lado.

export type CostIncident = { status: string; estimatedCost: number; actualCost: number | null }
export type CostSummary = { contingency: number; atRisk: number; spent: number; available: number }

const OPEN = new Set(['OPEN', 'IN_REVIEW'])
const r2 = (n: number) => Math.round(n * 100) / 100

export function projectCostSummary(contingency: number, incidents: CostIncident[]): CostSummary {
  let atRisk = 0
  let spent = 0
  for (const i of incidents) {
    if (OPEN.has(i.status)) atRisk += i.estimatedCost
    else if (i.status === 'CLOSED') spent += i.actualCost ?? 0
  }
  return { contingency: r2(contingency), atRisk: r2(atRisk), spent: r2(spent), available: r2(contingency - spent) }
}

/** ¿Se puede quitar a una persona de la obra? No si tiene incidencias asignadas abiertas en ella. */
export function removalBlocker(openAssigned: number): string | null {
  if (openAssigned <= 0) return null
  return `No se puede quitar: tiene ${openAssigned} ${openAssigned === 1 ? 'incidencia asignada abierta' : 'incidencias asignadas abiertas'} en esta obra`
}
