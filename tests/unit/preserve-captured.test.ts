import { describe, expect, it } from 'vitest'
import { preserveCaptured, type ScheduleRecord } from '@/features/carga/preserve-captured'
import { importResultMessage } from '@/features/carga/config'

const row = (project_id: string, week: number, actual: number | null): ScheduleRecord & { planned_progress: number } => ({
  project_id,
  week,
  actual_progress: actual,
  actual_source: 'csv',
  planned_progress: week * 5,
})

describe('preserveCaptured', () => {
  it('conserva el avance real de las semanas capturadas en el panel y actualiza el resto', () => {
    const rows = [row('b', 12, 64), row('b', 13, null), row('a', 13, null)]
    const { rows: out, preserved } = preserveCaptured(rows, [{ projectId: 'b', week: 13, actual: 70.5 }])
    expect(preserved).toBe(1)
    expect(out[0]).toEqual(rows[0])
    expect(out[1]).toMatchObject({ actual_progress: 70.5, actual_source: 'panel', planned_progress: 65 })
    expect(out[2]).toEqual(rows[2]) // misma semana, otra obra: no se toca
  })

  it('sin capturas no cambia nada', () => {
    const rows = [row('a', 1, 5)]
    expect(preserveCaptured(rows, [])).toEqual({ rows, preserved: 0 })
  })

  it('capturas de semanas que no vienen en el CSV no cuentan', () => {
    expect(preserveCaptured([row('a', 1, 5)], [{ projectId: 'a', week: 9, actual: 40 }]).preserved).toBe(0)
  })
})

describe('importResultMessage', () => {
  it('sin semanas conservadas el texto del Hito 1 no cambia', () => {
    expect(importResultMessage(36, 36, 0)).toBe('Se cargaron 36 de 36 filas · 0 errores')
    expect(importResultMessage(36, 36, 0, 0)).toBe('Se cargaron 36 de 36 filas · 0 errores')
  })

  it('agrega las semanas conservadas', () => {
    expect(importResultMessage(36, 36, 0, 2)).toBe(
      'Se cargaron 36 de 36 filas · 0 errores · Se conservaron 2 semanas capturadas en el panel'
    )
  })
})

describe('importResultMessage en singular', () => {
  it('1 semana', () => {
    expect(importResultMessage(36, 36, 0, 1)).toBe('Se cargaron 36 de 36 filas · 0 errores · Se conservó 1 semana capturada en el panel')
  })
})
