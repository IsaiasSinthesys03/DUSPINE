// Vista previa del semáforo antes de guardar una captura (docs/modulos/M10_AVANCE_SEMANAL.md §3).
// Usa evaluateRisk sin modificarla: aplica la captura propuesta sobre una copia del programa.
import { evaluateRisk, type RiskStatus, type ScheduleRow } from '@/features/riesgo/evaluate-risk'

export type WeekRow = { week: number; weekStart: string; planned: number; actual: number | null }

export type RiskPreview = {
  cutoffWeek: number | null
  planned: number | null
  actual: number | null
  deviation: number | null
  status: RiskStatus
  warnings: string[]
}

const fmt = (n: number) => `${Number.isInteger(n) ? n : n.toFixed(2).replace(/\.?0+$/, '')}%`

export function previewRisk(schedule: WeekRow[], projectId: string, week: number, actual: number, threshold: number): RiskPreview {
  const rows: ScheduleRow[] = schedule.map((s) => ({
    projectId,
    week: s.week,
    planned: s.planned,
    actual: s.week === week ? actual : s.actual,
  }))
  const [r] = evaluateRisk([projectId], rows, threshold)

  const warnings: string[] = []
  const previous = schedule
    .filter((s) => s.week < week && s.actual !== null)
    .sort((a, b) => b.week - a.week)[0]
  if (previous && actual < previous.actual!) {
    warnings.push(`El avance es menor que el de la semana ${previous.week} (${fmt(previous.actual!)})`)
  }
  if (previous && actual - previous.actual! > 15) {
    warnings.push(`El avance sube ${fmt(Math.round((actual - previous.actual!) * 100) / 100)} en una semana`)
  }
  return { cutoffWeek: r.cutoffWeek, planned: r.planned, actual: r.actual, deviation: r.deviation, status: r.status, warnings }
}

/** Semana por omisión: la siguiente a la semana de corte; la de corte si ya es la última; la 1 si no hay real. */
export function defaultWeek(schedule: WeekRow[]): number | null {
  if (schedule.length === 0) return null
  const weeks = schedule.map((s) => s.week).sort((a, b) => a - b)
  const withActual = schedule.filter((s) => s.actual !== null).map((s) => s.week)
  if (withActual.length === 0) return weeks[0]
  const cutoff = Math.max(...withActual)
  return weeks.find((w) => w > cutoff) ?? cutoff
}
