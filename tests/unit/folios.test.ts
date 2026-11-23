import { describe, expect, it } from 'vitest'
import { assignFolios } from '@/features/carga/folios'

const row = (projectId: string, occurredOn: string, title: string, fila: number) => ({ projectId, occurredOn, title, fila })

describe('assignFolios', () => {
  it('numera por obra en orden de fecha, empezando en 1', () => {
    const r = assignFolios(
      [row('A', '2026-08-10', 'x', 2), row('B', '2026-08-05', 'y', 3), row('A', '2026-08-04', 'z', 4)],
      []
    )
    expect(r.map((x) => [x.projectId, x.title, x.folio])).toEqual([
      ['A', 'z', 1],
      ['B', 'y', 1],
      ['A', 'x', 2],
    ])
  })

  it('las existentes conservan su folio y las nuevas siguen después del máximo', () => {
    const existing = [
      { project_id: 'A', occurred_on: '2026-08-04', title: 'z', folio: 7 },
      { project_id: 'A', occurred_on: '2026-08-01', title: 'w', folio: 9 },
    ]
    const r = assignFolios([row('A', '2026-08-04', 'z', 2), row('A', '2026-08-02', 'nueva', 3)], existing)
    expect(r.find((x) => x.title === 'z')!.folio).toBe(7)
    expect(r.find((x) => x.title === 'nueva')!.folio).toBe(10)
  })

  it('misma fecha: respeta el orden de fila del archivo', () => {
    const r = assignFolios([row('A', '2026-08-04', 'b', 5), row('A', '2026-08-04', 'a', 2)], [])
    expect(r.map((x) => [x.title, x.folio])).toEqual([
      ['a', 1],
      ['b', 2],
    ])
  })
})
