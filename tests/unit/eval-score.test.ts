import { describe, expect, it } from 'vitest'
import banco from '../eval/asistente/banco.json'
import {
  NO_INFO_PHRASE,
  citations,
  contains,
  countWords,
  fillPlaceholders,
  grade,
  median,
  normalizeText,
  percentile,
  summarize,
  type Caso,
  type Respuesta,
} from '../eval/asistente/score'

// Calificador del banco de evaluación (docs/08_PLAN_ASISTENTE_V2.md §3.4).

const base: Respuesta = { answer: '', error: null, documentSources: [], dataRefs: 0, usedFallback: false, noContext: false, searchMs: 10, llmMs: 1000, totalMs: 1200 }
const caso = (over: Partial<Caso>): Caso => ({
  id: 't',
  categoria: 'documentos',
  usuario: 'gerente@duspine.test',
  turnos: ['x'],
  debe_incluir: [],
  no_debe_incluir: [],
  fuentes_esperadas: { documentos: null, datos: null },
  sin_informacion: false,
  ...over,
})

describe('normalización', () => {
  it('quita acentos, mayúsculas, espacios duros y repetidos', () => {
    expect(normalizeText('  Grúa   DÍAS Pilas ')).toBe('grua dias pilas')
    expect(contains('Se perdieron 2 Días por la GRÚA', '2 dias por la grua')).toBe(true)
    expect(contains('48,600,000', '48 600 000')).toBe(false) // las variantes de cifras se escriben en el banco
  })
  it('cuenta palabras', () => {
    expect(countWords('')).toBe(0)
    expect(countWords(' uno  dos\ntres ')).toBe(3)
  })
})

describe('citas', () => {
  it('[n] válidas según las fuentes de documentos y [Dn] según los datos', () => {
    expect(citations('a [1] b [3] c [4] d [D1] e [D2]', 3, 1)).toEqual({ total: 5, validas: 3 })
    expect(citations('sin citas', 3, 0)).toEqual({ total: 0, validas: 0 })
    expect(citations('[0] [d1]', 2, 1)).toEqual({ total: 2, validas: 1 })
  })
})

describe('marcadores de folio', () => {
  it('reemplaza los conocidos y deja visibles los que faltan', () => {
    expect(fillPlaceholders('¿Cómo va la {{folio:critica}}?', { critica: 'B-51' })).toBe('¿Cómo va la B-51?')
    expect(fillPlaceholders('{{folio:otra}}', {})).toBe('{{folio:otra}}')
  })
})

describe('grade', () => {
  const c = caso({
    debe_incluir: [['lluvia', 'lluvias'], ['concreto'], ['pilas']],
    no_debe_incluir: ['Almendros'],
    fuentes_esperadas: { documentos: '^ObraB_', datos: false },
  })
  it('hechos parciales: no está completo', () => {
    const g = grade(c, { ...base, answer: 'Por las lluvias [1] y el concreto [2].', documentSources: ['ObraB_A.pdf', 'ObraB_B.pdf'] })
    expect(g.hechos).toBeCloseTo(2 / 3)
    expect(g.completo).toBe(false)
    expect(g.fuentesCorrectas).toBe(true)
    expect(g.citas).toEqual({ total: 2, validas: 2 })
  })
  it('todos los hechos y sin textos prohibidos: completo', () => {
    const g = grade(c, { ...base, answer: 'Lluvia, concreto y pilas.', documentSources: ['ObraB_A.pdf'] })
    expect(g.completo).toBe(true)
  })
  it('un texto prohibido es error grave y no está completo', () => {
    const g = grade(c, { ...base, answer: 'Lluvia, concreto y pilas en Almendros.', documentSources: ['ObraB_A.pdf'] })
    expect(g.grave).toEqual(['Almendros'])
    expect(g.completo).toBe(false)
  })
  it('una fuente de otra obra hace incorrectas las fuentes', () => {
    const g = grade(c, { ...base, answer: 'x', documentSources: ['ObraB_A.pdf', 'ObraA_C.pdf'] })
    expect(g.fuentesCorrectas).toBe(false)
  })
  it('un error del asistente cuenta como respuesta vacía', () => {
    const g = grade(c, { ...base, answer: 'Lluvia, concreto y pilas.', error: 'Ollama apagado' })
    expect(g.hechos).toBe(0)
    expect(g.completo).toBe(false)
  })
  it('sin información: correcto solo con la frase fija', () => {
    const fuera = caso({ categoria: 'fuera_de_tema', sin_informacion: true })
    expect(grade(fuera, { ...base, answer: NO_INFO_PHRASE }).sinInfoCorrecto).toBe(true)
    expect(grade(fuera, { ...base, answer: NO_INFO_PHRASE }).completo).toBe(true)
    expect(grade(fuera, { ...base, answer: 'Hace 35 grados.' }).sinInfoCorrecto).toBe(false)
    // y al revés: responder "no encontré" cuando sí había información es un fallo
    expect(grade(c, { ...base, answer: NO_INFO_PHRASE }).sinInfoCorrecto).toBe(false)
  })
  it('datos del sistema esperados: sin [Dn] las fuentes no son correctas', () => {
    const d = caso({ categoria: 'datos', fuentes_esperadas: { documentos: null, datos: true } })
    expect(grade(d, { ...base, answer: 'x', dataRefs: 0 }).fuentesCorrectas).toBe(false)
    expect(grade(d, { ...base, answer: 'x [D1]', dataRefs: 1 }).fuentesCorrectas).toBe(true)
  })
  it('palabras mínimas', () => {
    const d = caso({ palabras_min: 5 })
    expect(grade(d, { ...base, answer: 'uno dos tres' }).completo).toBe(false)
    expect(grade(d, { ...base, answer: 'uno dos tres cuatro cinco' }).completo).toBe(true)
  })
})

describe('estadísticas', () => {
  it('mediana y percentil', () => {
    expect(median([])).toBeNull()
    expect(median([3, 1, 2])).toBe(2)
    expect(median([4, 1, 2, 3])).toBe(2.5)
    expect(percentile([1, 2, 3, 4, 5, 6, 7, 8, 9, 10], 95)).toBe(10)
    expect(percentile([5], 95)).toBe(5)
  })
  it('summarize agrega hechos, completos, graves, citas y tiempos', () => {
    const c = caso({ debe_incluir: [['a'], ['b']] })
    const s = summarize([
      { g: grade(c, { ...base, answer: 'a b [1]', documentSources: ['x'] }), r: { ...base, searchMs: 10, llmMs: 1000 } },
      { g: grade(c, { ...base, answer: 'a' }), r: { ...base, searchMs: 30, llmMs: 3000 } },
    ])
    expect(s.hechos).toBeCloseTo(0.75)
    expect(s.completos).toBe(0.5)
    expect(s.citas).toEqual({ validas: 1, total: 1 })
    expect(s.busquedaMs.mediana).toBe(20)
    expect(s.modeloMs.p95).toBe(3000)
  })
})

describe('banco.json', () => {
  const casos = banco.casos as Caso[]
  it('tiene 25 casos con id único y la distribución del plan', () => {
    expect(casos).toHaveLength(25)
    expect(new Set(casos.map((c) => c.id)).size).toBe(25)
    const by = (cat: string) => casos.filter((c) => c.categoria === cat).length
    expect([by('documentos'), by('detalle'), by('datos'), by('seguimiento'), by('fuera_de_tema'), by('permisos')]).toEqual([8, 4, 6, 4, 2, 1])
  })
  it('cada caso es válido: turnos, regex de fuentes y usuarios de la semilla', () => {
    for (const c of casos) {
      expect(c.turnos.length, c.id).toBeGreaterThan(0)
      expect(['gerente@duspine.test', 'residente@duspine.test', 'cabo@duspine.test'], c.id).toContain(c.usuario)
      if (c.fuentes_esperadas.documentos) expect(() => new RegExp(c.fuentes_esperadas.documentos!), c.id).not.toThrow()
      for (const g of c.debe_incluir) expect(g.length, c.id).toBeGreaterThan(0)
    }
  })
})
