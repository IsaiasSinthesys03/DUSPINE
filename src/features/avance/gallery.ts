// Galería de avance agrupada por semana (docs/modulos/M10_AVANCE_SEMANAL.md §4.2). Pura.

export type Capture = {
  id: string
  week: number
  actual: number
  previous: number | null
  note: string | null
  capturedBy: string
  capturedAt: string
}
export type Photo = { id: string; captureId: string; url: string | null; caption: string | null }
export type ScheduleWeek = { week: number; weekStart: string; actual: number | null; actualSource: string }

export type WeekGroup = {
  week: number
  weekStart: string
  actual: number | null
  source: 'panel' | 'csv'
  captures: (Capture & { photos: Photo[] })[]
}

/** Semanas de la más reciente a la más antigua; cada una con sus capturas (más reciente primero) y fotos. */
export function groupByWeek(captures: Capture[], photos: Photo[], schedule: ScheduleWeek[]): WeekGroup[] {
  const photosBy = new Map<string, Photo[]>()
  for (const p of photos) photosBy.set(p.captureId, [...(photosBy.get(p.captureId) ?? []), p])
  const capturesBy = new Map<number, (Capture & { photos: Photo[] })[]>()
  for (const c of [...captures].sort((a, b) => b.capturedAt.localeCompare(a.capturedAt))) {
    capturesBy.set(c.week, [...(capturesBy.get(c.week) ?? []), { ...c, photos: photosBy.get(c.id) ?? [] }])
  }
  return schedule
    .filter((s) => s.actual !== null || capturesBy.has(s.week))
    .sort((a, b) => b.week - a.week)
    .map((s) => ({
      week: s.week,
      weekStart: s.weekStart,
      actual: s.actual,
      source: s.actualSource === 'panel' ? 'panel' : 'csv',
      captures: capturesBy.get(s.week) ?? [],
    }))
}
