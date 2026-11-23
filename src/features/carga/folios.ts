// Folio de incidencias por obra (docs/modulos/M2_CARGA_DE_DATOS.md §3.3): las que ya existían
// conservan su folio; las nuevas toman el siguiente número después del máximo de su obra,
// en orden de fecha (y de fila del archivo si la fecha es igual).

export type ExistingIncident = { project_id: string; occurred_on: string; title: string; folio: number }
export type IncomingIncident = { projectId: string; occurredOn: string; title: string; fila: number }

export function assignFolios<T extends IncomingIncident>(
  rows: T[],
  existing: ExistingIncident[]
): (T & { folio: number })[] {
  const key = (projectId: string, date: string, title: string) => `${projectId}|${date}|${title}`
  const folioByKey = new Map(existing.map((e) => [key(e.project_id, e.occurred_on, e.title), e.folio]))
  const maxFolio = new Map<string, number>()
  for (const e of existing) maxFolio.set(e.project_id, Math.max(maxFolio.get(e.project_id) ?? 0, e.folio))

  return [...rows]
    .sort((a, b) => a.occurredOn.localeCompare(b.occurredOn) || a.fila - b.fila)
    .map((r) => {
      let folio = folioByKey.get(key(r.projectId, r.occurredOn, r.title))
      if (folio === undefined) {
        folio = (maxFolio.get(r.projectId) ?? 0) + 1
        maxFolio.set(r.projectId, folio)
      }
      return { ...r, folio }
    })
}
