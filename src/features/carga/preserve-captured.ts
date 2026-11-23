// Semanas capturadas en el panel al recargar el programa (docs/modulos/M2_CARGA_DE_DATOS.md, M10 §2).
// El CSV actualiza siempre el avance planeado y la fecha, pero no sobrescribe el avance real
// de las semanas con actual_source = 'panel'. Función pura.

export type ScheduleRecord = {
  project_id: string
  week: number
  actual_progress: number | null
  actual_source: 'csv' | 'panel'
}

export type CapturedWeek = { projectId: string; week: number; actual: number | null }

export function preserveCaptured<T extends ScheduleRecord>(
  rows: T[],
  captured: CapturedWeek[]
): { rows: T[]; preserved: number } {
  const byKey = new Map(captured.map((c) => [`${c.projectId}:${c.week}`, c]))
  let preserved = 0
  const out = rows.map((r) => {
    const c = byKey.get(`${r.project_id}:${r.week}`)
    if (!c) return r
    preserved++
    return { ...r, actual_progress: c.actual, actual_source: 'panel' as const }
  })
  return { rows: out, preserved }
}
