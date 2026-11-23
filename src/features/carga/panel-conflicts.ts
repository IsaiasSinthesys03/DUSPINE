// Filas del CSV de incidencias que coinciden con una incidencia registrada en el panel
// (misma obra, fecha y título). Se reportan como error en lugar de sobrescribirla
// (docs/modulos/M8_INCIDENCIAS.md §2). Función pura.
import type { RowError } from './parse-csv'

export type PanelIncident = { projectId: string; occurredOn: string; title: string; label: string }

const key = (projectId: string, occurredOn: string, title: string) => `${projectId}|${occurredOn}|${title}`

export function rejectPanelConflicts<T extends { fila: number; code: string; occurredOn: string; title: string }>(
  rows: T[],
  panel: PanelIncident[],
  projectIdByCode: Map<string, string>
): { validas: T[]; errores: RowError[] } {
  const byKey = new Map(panel.map((p) => [key(p.projectId, p.occurredOn, p.title), p]))
  const validas: T[] = []
  const errores: RowError[] = []
  for (const r of rows) {
    const hit = byKey.get(key(projectIdByCode.get(r.code) ?? '', r.occurredOn, r.title))
    if (hit) {
      errores.push({
        fila: r.fila,
        columna: 'titulo',
        motivo: `Ya existe una incidencia registrada en el panel con ese título en esa fecha (${hit.label})`,
      })
    } else {
      validas.push(r)
    }
  }
  return { validas, errores }
}
