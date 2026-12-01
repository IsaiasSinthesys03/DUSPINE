import { describe, expect, it } from 'vitest'
import { buildContextBlocks, filterByGap, joinWithOverlap, mergeSources, type HitChunk, type SiblingChunk } from '@/features/asistente/context'

// Contexto de documentos del asistente (docs/08_PLAN_ASISTENTE_V2.md §4, fase 19).

describe('filterByGap', () => {
  it('conserva los que están a ≤ gap del mejor y siempre el primero', () => {
    const c = [0.63, 0.6, 0.52, 0.51, 0.4, 0.35].map((similarity, i) => ({ id: i, similarity }))
    expect(filterByGap(c, 0.12).map((x) => x.id)).toEqual([0, 1, 2, 3])
    expect(filterByGap([{ similarity: 0.2 }], 0.12)).toHaveLength(1)
    expect(filterByGap([], 0.12)).toEqual([])
  })
})

describe('joinWithOverlap', () => {
  it('quita el texto repetido entre fragmentos consecutivos', () => {
    const a = 'Lluvias del 8, 9 y 10 de septiembre. Se suspende el colado de zapatas del eje 3.'
    const b = 'Se suspende el colado de zapatas del eje 3. La cuadrilla limpia la excavación.'
    expect(joinWithOverlap(a, b)).toBe('Lluvias del 8, 9 y 10 de septiembre. Se suspende el colado de zapatas del eje 3. La cuadrilla limpia la excavación.')
  })
  it('sin traslape, los separa con un espacio', () => {
    expect(joinWithOverlap('Primera parte.', 'Segunda parte.')).toBe('Primera parte. Segunda parte.')
  })
  it('no toma como traslape coincidencias de menos de 10 caracteres', () => {
    expect(joinWithOverlap('termina en la obra', 'obra B sigue')).toBe('termina en la obra obra B sigue')
  })
})

const hit = (id: string, documentId: string, chunkIndex: number, page = 1, content = `contenido ${id}`): HitChunk => ({
  id,
  documentId,
  documentName: `${documentId}.pdf`,
  chunkIndex,
  page,
  content,
})
const sib = (id: string, documentId: string, chunkIndex: number, page = 1, content = `contenido ${id}`): SiblingChunk => ({ id, documentId, chunkIndex, page, content })

describe('buildContextBlocks', () => {
  const siblings = [sib('a0', 'docA', 0), sib('a1', 'docA', 1), sib('a2', 'docA', 2, 2), sib('b4', 'docB', 4), sib('b5', 'docB', 5), sib('c7', 'docC', 7)]

  it('amplía los N mejores con su vecino anterior y siguiente, en orden de documento', () => {
    const blocks = buildContextBlocks([hit('a1', 'docA', 1), hit('b5', 'docB', 5), hit('c7', 'docC', 7)], siblings, { neighborsFor: 2, maxChars: 10_000 })
    expect(blocks.map((b) => b.id)).toEqual(['a1', 'b5', 'c7'])
    expect(blocks[0]).toMatchObject({ withNeighbors: true, pageLabel: 'páginas 1–2', content: 'contenido a0 contenido a1 contenido a2' })
    expect(blocks[1]).toMatchObject({ withNeighbors: true, pageLabel: 'página 1', content: 'contenido b4 contenido b5' })
    expect(blocks[2]).toMatchObject({ withNeighbors: false, content: 'contenido c7' }) // fuera de los N mejores
  })

  it('sin documento o sin índice (datos viejos o simulados) deja el fragmento tal cual', () => {
    const blocks = buildContextBlocks([{ ...hit('x', 'docA', 1), chunkIndex: null }], siblings, { neighborsFor: 2, maxChars: 10_000 })
    expect(blocks[0]).toMatchObject({ withNeighbors: false, content: 'contenido x' })
  })

  it('presupuesto: quita primero los vecinos del peor, luego bloques, y al final recorta', () => {
    // letras distintas por fragmento para que no haya traslape entre ellos
    const sibs = [sib('a0', 'docA', 0, 1, 'p'.repeat(300)), sib('b4', 'docB', 4, 1, 'q'.repeat(300))]
    const hits = [hit('a1', 'docA', 1, 1, 'a'.repeat(400)), hit('b5', 'docB', 5, 1, 'b'.repeat(400)), hit('c7', 'docC', 7, 1, 'c'.repeat(400))]
    // 400*3 + 300*2 (+ espacios) = ~1802: con 1600 se quita el vecino del segundo
    let blocks = buildContextBlocks(hits, sibs, { neighborsFor: 2, maxChars: 1600 })
    expect(blocks.map((b) => [b.id, b.withNeighbors])).toEqual([['a1', true], ['b5', false], ['c7', false]])
    // con 1250 tampoco cabe el vecino del primero
    blocks = buildContextBlocks(hits, sibs, { neighborsFor: 2, maxChars: 1250 })
    expect(blocks.every((b) => !b.withNeighbors)).toBe(true)
    expect(blocks).toHaveLength(3)
    // con 900 se quita el bloque de menor similitud
    blocks = buildContextBlocks(hits, sibs, { neighborsFor: 2, maxChars: 900 })
    expect(blocks.map((b) => b.id)).toEqual(['a1', 'b5'])
    // con 100 queda un solo bloque recortado
    blocks = buildContextBlocks(hits, sibs, { neighborsFor: 2, maxChars: 100 })
    expect(blocks).toHaveLength(1)
    expect(blocks[0].content).toHaveLength(100)
  })
})

describe('mergeSources', () => {
  const ret: { chunkId: string; similarity: number | null }[] = [
    { chunkId: 'a', similarity: 0.6 },
    { chunkId: 'b', similarity: 0.55 },
    { chunkId: 'c', similarity: 0.5 },
  ]
  it('usa las fuentes de la respuesta (en su orden) con la similitud de la búsqueda', () => {
    expect(mergeSources(ret, [{ chunkId: 'a', similarity: null }, { chunkId: 'b', similarity: null }])).toEqual([
      { chunkId: 'a', similarity: 0.6 },
      { chunkId: 'b', similarity: 0.55 },
    ])
  })
  it('sin fuentes de la respuesta, se quedan las de la búsqueda; [] significa sin fuentes', () => {
    expect(mergeSources(ret, null)).toBe(ret)
    expect(mergeSources(ret, [])).toEqual([])
  })
})
