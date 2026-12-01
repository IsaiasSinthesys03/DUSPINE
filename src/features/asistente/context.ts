// Armado del contexto de documentos para el modelo (docs/08_PLAN_ASISTENTE_V2.md §4). Funciones puras.

/** Fragmento recuperado por la búsqueda, con su posición dentro del documento. */
export type HitChunk = {
  id: string
  documentId: string | null
  documentName: string
  chunkIndex: number | null
  page: number
  content: string
}

/** Otro fragmento del mismo documento (candidato a vecino). */
export type SiblingChunk = { id: string; documentId: string; chunkIndex: number; page: number; content: string }

export type ContextBlock = {
  /** id del fragmento recuperado; el bloque n del prompt corresponde a la fuente n */
  id: string
  documentName: string
  pageLabel: string
  content: string
  withNeighbors: boolean
}

/** De los fragmentos (ordenados por similitud), conserva los que estén a ≤ gap del mejor. Siempre deja el primero. */
export function filterByGap<T extends { similarity: number }>(chunks: T[], gap: number): T[] {
  if (!chunks.length) return chunks
  const best = chunks[0].similarity
  return chunks.filter((c, i) => i === 0 || c.similarity >= best - gap)
}

/**
 * Une dos fragmentos consecutivos quitando el traslape: el final de `a` que se repite al inicio de
 * `b` (el fragmentador deja ~80 caracteres de traslape). Busca el traslape más largo de hasta `maxOverlap`.
 */
export function joinWithOverlap(a: string, b: string, maxOverlap = 200): string {
  const max = Math.min(maxOverlap, a.length, b.length)
  for (let n = max; n >= 10; n--) {
    if (a.endsWith(b.slice(0, n))) return a + b.slice(n)
  }
  return `${a} ${b}`
}

function pageLabel(pages: number[]): string {
  const min = Math.min(...pages)
  const max = Math.max(...pages)
  return min === max ? `página ${min}` : `páginas ${min}–${max}`
}

function withNeighbors(hit: HitChunk, siblings: SiblingChunk[]): ContextBlock {
  const plain: ContextBlock = { id: hit.id, documentName: hit.documentName, pageLabel: `página ${hit.page}`, content: hit.content, withNeighbors: false }
  if (hit.documentId === null || hit.chunkIndex === null) return plain
  const same = siblings.filter((s) => s.documentId === hit.documentId && s.id !== hit.id)
  const prev = same.find((s) => s.chunkIndex === hit.chunkIndex! - 1)
  const next = same.find((s) => s.chunkIndex === hit.chunkIndex! + 1)
  if (!prev && !next) return plain
  let content = hit.content
  if (prev) content = joinWithOverlap(prev.content, content)
  if (next) content = joinWithOverlap(content, next.content)
  const pages = [hit.page, ...(prev ? [prev.page] : []), ...(next ? [next.page] : [])]
  return { id: hit.id, documentName: hit.documentName, pageLabel: pageLabel(pages), content, withNeighbors: true }
}

const total = (blocks: ContextBlock[]) => blocks.reduce((n, b) => n + b.content.length, 0)

/**
 * Bloques de contexto en el orden de la búsqueda. Los `neighborsFor` mejores se amplían con el
 * fragmento anterior y el siguiente del mismo documento. Si se pasa de `maxChars`, se quitan primero
 * los vecinos (del peor al mejor), después los bloques de menor similitud (siempre queda uno) y, al
 * final, se recorta el texto del único bloque.
 */
export function buildContextBlocks(
  hits: HitChunk[],
  siblings: SiblingChunk[],
  opts: { neighborsFor: number; maxChars: number }
): ContextBlock[] {
  const plainOf = (h: HitChunk): ContextBlock => ({ id: h.id, documentName: h.documentName, pageLabel: `página ${h.page}`, content: h.content, withNeighbors: false })
  const blocks = hits.map((h, i) => (i < opts.neighborsFor ? withNeighbors(h, siblings) : plainOf(h)))

  for (let i = blocks.length - 1; i >= 0 && total(blocks) > opts.maxChars; i--) {
    if (blocks[i].withNeighbors) blocks[i] = plainOf(hits[i])
  }
  while (blocks.length > 1 && total(blocks) > opts.maxChars) blocks.pop()
  if (total(blocks) > opts.maxChars) blocks[0] = { ...blocks[0], content: blocks[0].content.slice(0, opts.maxChars) }
  return blocks
}

/**
 * Fuentes finales: las que recibió el modelo (en el orden de sus [n]) con la similitud que dio la
 * búsqueda. Si la respuesta no trae fuentes propias, se quedan las de la búsqueda. Es pura para que
 * la use también el componente del chat (pipeline.ts importa módulos de servidor).
 */
export function mergeSources<T extends { chunkId: string; similarity: number | null }>(retrieved: T[], answered: T[] | null): T[] {
  if (!answered) return retrieved
  return answered.map((s) => ({ ...s, similarity: s.similarity ?? retrieved.find((r) => r.chunkId === s.chunkId)?.similarity ?? null }))
}
