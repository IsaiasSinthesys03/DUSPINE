import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { parseScheduleCsv } from '@/features/carga/parse-csv'
import { deviationOf, evaluateRisk, sortRiskResults, type ScheduleRow } from '@/features/riesgo/evaluate-risk'

// Programa del dataset (data/demo/programa_obra.csv), con el código de obra como projectId
const dataset: ScheduleRow[] = parseScheduleCsv(readFileSync('data/demo/programa_obra.csv', 'utf8'), ['A', 'B', 'C']).validas.map(
  (r) => ({ projectId: r.code, week: r.week, planned: r.plannedProgress, actual: r.actualProgress })
)
const one = (planned: number, actual: number | null, week = 1): ScheduleRow => ({ projectId: 'X', week, planned, actual })
const byId = (results: ReturnType<typeof evaluateRisk>) => Object.fromEntries(results.map((r) => [r.projectId, r]))

describe('evaluateRisk – tabla de §6', () => {
  it('dataset completo, umbral 10: A en_plan 3.0; B riesgo 21.0; C en_plan 6.0', () => {
    const r = byId(evaluateRisk(['A', 'B', 'C'], dataset, 10))
    expect(r.A).toMatchObject({ status: 'en_plan', deviation: 3, cutoffWeek: 12, planned: 85, actual: 82 })
    expect(r.B).toMatchObject({ status: 'riesgo', deviation: 21, cutoffWeek: 12, planned: 85, actual: 64 })
    expect(r.C).toMatchObject({ status: 'en_plan', deviation: 6, cutoffWeek: 12, planned: 85, actual: 79 })
  })

  it('desviación exactamente 10.0: en_plan', () => {
    expect(evaluateRisk(['X'], [one(50, 40)], 10)[0]).toMatchObject({ status: 'en_plan', deviation: 10 })
  })

  it('desviación 10.1: riesgo', () => {
    expect(evaluateRisk(['X'], [one(50.1, 40)], 10)[0]).toMatchObject({ status: 'riesgo', deviation: 10.1 })
  })

  it('desviación 10.01: se redondea a 10.0 y queda en_plan (la regla compara la desviación redondeada)', () => {
    expect(evaluateRisk(['X'], [one(50.01, 40)], 10)[0]).toMatchObject({ status: 'en_plan', deviation: 10 })
  })

  it('desviación 10.05: se redondea a 10.1 (sin error de punto flotante) y queda en riesgo', () => {
    expect(evaluateRisk(['X'], [one(50.05, 40)], 10)[0]).toMatchObject({ status: 'riesgo', deviation: 10.1 })
  })

  it('avance real vacío en las últimas semanas: usa la última semana con real', () => {
    const rows = [one(10, 9, 1), one(20, 15, 2), one(30, null, 3), one(40, null, 4)]
    expect(evaluateRisk(['X'], rows, 10)[0]).toMatchObject({ cutoffWeek: 2, planned: 20, actual: 15, deviation: 5 })
  })

  it('las semanas no tienen que venir en orden', () => {
    const rows = [one(40, null, 4), one(20, 15, 2), one(10, 9, 1)]
    expect(evaluateRisk(['X'], rows, 10)[0].cutoffWeek).toBe(2)
  })

  it('obra sin filas: sin_programa', () => {
    expect(evaluateRisk(['X'], [], 10)[0]).toEqual({
      projectId: 'X',
      status: 'sin_programa',
      cutoffWeek: null,
      planned: null,
      actual: null,
      deviation: null,
      weeksOverThreshold: 0,
    })
  })

  it('obra con filas pero sin ningún avance real: sin_programa', () => {
    expect(evaluateRisk(['X'], [one(10, null, 1), one(20, null, 2)], 10)[0].status).toBe('sin_programa')
  })

  it('adelanto (real > planeado): en_plan con desviación negativa', () => {
    expect(evaluateRisk(['X'], [one(40, 42.5)], 10)[0]).toMatchObject({ status: 'en_plan', deviation: -2.5 })
  })

  it('weeksOverThreshold de B = 6 (semanas 7 a 12); A y C = 0', () => {
    const r = byId(evaluateRisk(['A', 'B', 'C'], dataset, 10))
    expect(r.B.weeksOverThreshold).toBe(6)
    expect(r.A.weeksOverThreshold).toBe(0)
    expect(r.C.weeksOverThreshold).toBe(0)
  })

  // Mediana de 5 corridas tras calentar; límite de 50 ms para que sobreviva al CPU ocupado (build en
  // paralelo). Sigue muy por debajo de la meta de 200 ms; en una máquina libre mide < 1 ms.
  it('1000 filas: mediana de 5 corridas < 50 ms', () => {
    const ids = Array.from({ length: 20 }, (_, i) => `P${i}`)
    const rows: ScheduleRow[] = []
    for (const id of ids) for (let w = 1; w <= 50; w++) rows.push({ projectId: id, week: w, planned: w * 2, actual: w * 2 - (w % 7) })
    expect(rows).toHaveLength(1000)
    for (let i = 0; i < 3; i++) evaluateRisk(ids, rows, 10) // calentamiento
    const times = Array.from({ length: 5 }, () => {
      const t0 = performance.now()
      evaluateRisk(ids, rows, 10)
      return performance.now() - t0
    }).sort((a, b) => a - b)
    expect(times[2]).toBeLessThan(50)
  })
})

describe('franja de la gráfica (overThresholdRanges)', () => {
  it('obra B del dataset: franja de la semana 7 a la 12', async () => {
    const { overThresholdRanges } = await import('@/features/riesgo/components/progress-chart')
    const points = dataset
      .filter((r) => r.projectId === 'B')
      .map((r) => ({ week: r.week, planned: r.planned, actual: r.actual, deviation: deviationOf(r.planned, r.actual!) }))
    expect(overThresholdRanges(points, 10)).toEqual([[7, 12]])
  })

  it('varios tramos separados y semanas sin real', async () => {
    const { overThresholdRanges } = await import('@/features/riesgo/components/progress-chart')
    const p = (week: number, deviation: number | null) => ({ week, planned: 0, actual: null, deviation })
    expect(overThresholdRanges([p(1, 11), p(2, 5), p(3, 12), p(4, 13), p(5, null)], 10)).toEqual([
      [1, 1],
      [3, 4],
    ])
  })
})

describe('evaluateRisk – otros casos', () => {
  it('umbral 5: C (6.0) pasa a riesgo', () => {
    expect(byId(evaluateRisk(['A', 'B', 'C'], dataset, 5)).C.status).toBe('riesgo')
  })

  it('un resultado por cada obra pedida y filas de obras no pedidas se ignoran', () => {
    const r = evaluateRisk(['A', 'Z'], dataset, 10)
    expect(r.map((x) => x.projectId)).toEqual(['A', 'Z'])
    expect(r[1].status).toBe('sin_programa')
  })

  it('weeksOverThreshold se corta en la primera semana bajo el umbral', () => {
    const rows = [one(30, 10, 1), one(30, 25, 2), one(40, 20, 3), one(50, 30, 4)]
    expect(evaluateRisk(['X'], rows, 10)[0].weeksOverThreshold).toBe(2)
  })

  it('deviationOf redondea mitades alejándose de cero y no devuelve -0', () => {
    expect(deviationOf(10.05, 0)).toBe(10.1)
    expect(deviationOf(0, 10.05)).toBe(-10.1)
    expect(Object.is(deviationOf(5, 5), 0)).toBe(true)
  })

  it('orden del tablero: riesgo (mayor desviación primero), en plan, sin programa', () => {
    const results = evaluateRisk(['A', 'Z', 'C', 'B'], dataset, 10)
    expect(sortRiskResults(results).map((r) => r.projectId)).toEqual(['B', 'C', 'A', 'Z'])
  })
})
