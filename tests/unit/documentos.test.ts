import { readFileSync } from 'node:fs'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { chunkPages } from '@/features/documentos/chunk-text'
import { cleanPageText, extractText, NoTextError, DamagedPdfError } from '@/features/documentos/extract-text'
import { EMBED_BATCH_SIZE, embedTexts, QUERY_INSTRUCTION, embedQuery } from '@/features/documentos/embed'
import { EmbeddingDimensionError } from '@/lib/ollama'

afterEach(() => vi.unstubAllGlobals())

// Texto de prueba de longitud controlada, con palabras únicas (w1, w2…) y una oración cada 9 palabras
function prose(chars: number): string {
  const words: string[] = []
  let len = 0
  for (let i = 1; len < chars; i++) {
    const w = i % 9 === 0 ? `palabra${i}.` : `palabra${i}`
    words.push(w)
    len += w.length + 1
  }
  return words.join(' ').slice(0, chars).replace(/\s+\S*$/, '')
}

describe('chunkPages', () => {
  it('página corta: un solo fragmento', () => {
    const chunks = chunkPages([{ page: 1, text: 'Texto corto de la bitácora.' }])
    expect(chunks).toEqual([{ chunkIndex: 0, page: 1, content: 'Texto corto de la bitácora.' }])
  })

  it('página de 1,800 caracteres: 4 o 5 fragmentos con traslape de ~80', () => {
    const text = prose(1800)
    const chunks = chunkPages([{ page: 1, text }])
    expect(chunks.length).toBeGreaterThanOrEqual(4)
    expect(chunks.length).toBeLessThanOrEqual(5)
    for (const c of chunks) expect(c.content.length).toBeLessThanOrEqual(500)
    // Traslape: el siguiente fragmento empieza ~80 caracteres antes de donde terminó el anterior
    for (let i = 0; i < chunks.length - 1; i++) {
      const prevEnd = text.indexOf(chunks[i].content) + chunks[i].content.length
      const nextStart = text.indexOf(chunks[i + 1].content)
      const overlap = prevEnd - nextStart
      expect(overlap).toBeGreaterThanOrEqual(60)
      expect(overlap).toBeLessThanOrEqual(80)
    }
  })

  it('nunca corta palabras', () => {
    const text = prose(2600)
    const words = new Set(text.split(/\s+/))
    for (const c of chunkPages([{ page: 1, text }])) {
      const parts = c.content.split(/\s+/)
      expect(words.has(parts[0])).toBe(true)
      expect(words.has(parts[parts.length - 1])).toBe(true)
    }
  })

  it('una palabra larga sin espacios cerca del corte no rompe el algoritmo', () => {
    const text = `${'palabra '.repeat(55)}${'x'.repeat(120)} ${'fin '.repeat(60)}`.trim()
    const chunks = chunkPages([{ page: 1, text }])
    expect(chunks.length).toBeGreaterThan(1)
    expect(chunks.every((c) => c.content.length <= 500)).toBe(true)
  })

  it('nunca mezcla páginas e índices consecutivos en todo el documento', () => {
    const chunks = chunkPages([
      { page: 1, text: prose(1200) },
      { page: 2, text: 'Página dos con una sola oración suficiente.' },
      { page: 3, text: prose(900) },
    ])
    expect(chunks.map((c) => c.chunkIndex)).toEqual(chunks.map((_, i) => i))
    expect(chunks.find((c) => c.page === 2)!.content).toBe('Página dos con una sola oración suficiente.')
    expect([...new Set(chunks.map((c) => c.page))]).toEqual([1, 2, 3])
  })

  it('prefiere cortar al final de una oración', () => {
    const chunks = chunkPages([{ page: 1, text: prose(1500) }])
    expect(chunks[0].content.endsWith('.')).toBe(true)
  })

  it('descarta fragmentos de menos de 40 caracteres salvo si es el único de la página', () => {
    expect(chunkPages([{ page: 1, text: 'Corto.' }])).toHaveLength(1)
    const chunks = chunkPages([{ page: 1, text: prose(1000) }])
    expect(chunks.every((c) => c.content.length >= 40)).toBe(true)
  })
})

describe('extractText', () => {
  it('TXT con \\f: 2 páginas', async () => {
    const pages = await extractText(new Uint8Array(readFileSync('tests/fixtures/dos_paginas.txt')), 'text/plain')
    expect(pages).toEqual([
      { page: 1, text: 'Primera página del oficio de prueba con texto suficiente.' },
      { page: 2, text: 'Segunda página del oficio con más texto de prueba.' },
    ])
  })

  it('PDF de prueba de 2 páginas', async () => {
    const pages = await extractText(new Uint8Array(readFileSync('tests/fixtures/dos_paginas.pdf')), 'application/pdf')
    expect(pages).toHaveLength(2)
    expect(pages[0].text).toContain('Se suspende el colado por lluvia en el eje 3.')
    expect(pages[1].text).toContain('avance real 64% contra 85% planeado')
  })

  it('PDF sin texto (escaneado): NoTextError', async () => {
    // pdfjs se queda con el buffer: cada llamada recibe su propia copia
    const read = () => new Uint8Array(readFileSync('data/demo/documentos_invalidos/ObraC_Escaneado.pdf'))
    await expect(extractText(read(), 'application/pdf')).rejects.toBeInstanceOf(NoTextError)
    await expect(extractText(read(), 'application/pdf')).rejects.toThrow('El PDF no contiene texto seleccionable.')
  })

  it('PDF dañado: DamagedPdfError', async () => {
    const bytes = new TextEncoder().encode('%PDF-1.7 esto no es un pdf válido')
    await expect(extractText(bytes, 'application/pdf')).rejects.toBeInstanceOf(DamagedPdfError)
  })

  it('limpieza: guion al final de línea, saltos simples y espacios repetidos', () => {
    expect(cleanPageText('exca-\nvación   del\nestribo  \n\n Nuevo párrafo')).toBe('excavación del estribo\n\nNuevo párrafo')
  })
})

describe('embedTexts', () => {
  const vec = (n = 1024) => Array.from({ length: n }, () => 0.01)

  it('envía lotes de 16', async () => {
    const fetchMock = vi.fn(async (_url: string, init: RequestInit) => {
      const body = JSON.parse(String(init.body)) as { input: string[] }
      return Response.json({ embeddings: body.input.map(() => vec()) })
    })
    vi.stubGlobal('fetch', fetchMock)
    const texts = Array.from({ length: 40 }, (_, i) => `fragmento ${i}`)
    const result = await embedTexts(texts)
    expect(result).toHaveLength(40)
    const sizes = fetchMock.mock.calls.map(([, init]) => (JSON.parse(String(init.body)) as { input: string[] }).input.length)
    expect(sizes).toEqual([EMBED_BATCH_SIZE, EMBED_BATCH_SIZE, 8])
  })

  it('error de dimensión con mensaje claro', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => Response.json({ embeddings: [vec(768)] })))
    await expect(embedTexts(['a'])).rejects.toBeInstanceOf(EmbeddingDimensionError)
    await expect(embedTexts(['a'])).rejects.toThrow('El modelo de embeddings devolvió 768 dimensiones; se esperaban 1024')
  })

  it('las preguntas llevan la instrucción de Qwen3-Embedding', async () => {
    const fetchMock = vi.fn(async () => Response.json({ embeddings: [vec()] }))
    vi.stubGlobal('fetch', fetchMock)
    await embedQuery('¿Por qué se atrasó la obra B?')
    const body = JSON.parse(String((fetchMock.mock.calls[0] as unknown as [string, RequestInit])[1].body))
    expect(body.input[0]).toBe(`${QUERY_INSTRUCTION}¿Por qué se atrasó la obra B?`)
  })
})
