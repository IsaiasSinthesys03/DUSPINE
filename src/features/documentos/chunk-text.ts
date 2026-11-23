import type { PageText } from './extract-text'

// Fragmentación de texto por página (docs/modulos/M3_PROCESAMIENTO_DOCUMENTOS.md §3). Función pura.

export type Chunk = { chunkIndex: number; page: number; content: string }

const MIN_CHUNK = 40
const SENTENCE_WINDOW = 120
const isSpace = (c: string | undefined) => c === undefined || /\s/.test(c)

function splitPage(text: string, size: number, overlap: number): string[] {
  if (text.length <= size) return text ? [text] : []

  const parts: string[] = []
  let start = 0
  while (start < text.length) {
    const end = start + size
    if (end >= text.length) {
      parts.push(text.slice(start).trim())
      break
    }

    const window = text.slice(start, end)
    let cut = end
    // Preferir el final de una oración si cae en los últimos 120 caracteres de la ventana
    const sentence = Math.max(window.lastIndexOf('. '), window.lastIndexOf('.\n'))
    if (sentence >= size - SENTENCE_WINDOW) {
      cut = start + sentence + 1
    } else if (!isSpace(text[end]) && !isSpace(text[end - 1])) {
      // El corte cae a mitad de palabra: retroceder al último espacio
      const lastSpace = window.search(/\s\S*$/)
      if (lastSpace > 0) cut = start + lastSpace
    }

    parts.push(text.slice(start, cut).trim())

    // El siguiente fragmento empieza `overlap` caracteres antes del corte, al inicio de una palabra
    let next = Math.max(cut - overlap, start + 1)
    while (next < cut && !isSpace(text[next - 1])) next++
    while (next < text.length && isSpace(text[next])) next++
    if (next <= start) next = cut
    start = next
  }
  return parts.filter(Boolean)
}

export function chunkPages(pages: PageText[], opts: { size: number; overlap: number } = { size: 500, overlap: 80 }): Chunk[] {
  const chunks: Chunk[] = []
  for (const { page, text } of pages) {
    const parts = splitPage(text.trim(), opts.size, opts.overlap)
    // Descartar fragmentos muy cortos, salvo si es el único de la página
    const kept = parts.length === 1 ? parts : parts.filter((p) => p.length >= MIN_CHUNK)
    for (const content of kept) chunks.push({ chunkIndex: chunks.length, page, content })
  }
  return chunks
}
