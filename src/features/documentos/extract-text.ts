import { extractText as pdfExtract, getDocumentProxy } from 'unpdf'

// Extracción de texto por página (docs/modulos/M3_PROCESAMIENTO_DOCUMENTOS.md §3).

export type PageText = { page: number; text: string }
export type DocumentMime = 'application/pdf' | 'text/plain'

export class NoTextError extends Error {
  constructor() {
    super('El PDF no contiene texto seleccionable.')
    this.name = 'NoTextError'
  }
}

export class DamagedPdfError extends Error {
  constructor(cause?: unknown) {
    super('No se pudo leer el PDF: el archivo está dañado.')
    this.name = 'DamagedPdfError'
    this.cause = cause
  }
}

/** Une palabras cortadas con guion, cambia saltos simples por espacio, colapsa espacios y recorta. */
export function cleanPageText(text: string): string {
  return text
    .replace(/\r\n?/g, '\n')
    .replace(/(\p{L})-\n(\p{L})/gu, '$1$2') // palabra cortada con guion al final de línea
    .replace(/[ \t]*\n[ \t]*\n\s*/g, '\u0000') // conserva los cambios de párrafo
    .replace(/\s*\n\s*/g, ' ')
    .replace(/[ \t\f\v]+/g, ' ')
    .replace(/\u0000/g, '\n\n')
    .trim()
}

export async function extractText(bytes: Uint8Array, mimeType: DocumentMime): Promise<PageText[]> {
  let raw: string[]
  if (mimeType === 'application/pdf') {
    try {
      const pdf = await getDocumentProxy(bytes)
      const { text } = await pdfExtract(pdf, { mergePages: false })
      raw = text
    } catch (err) {
      throw new DamagedPdfError(err)
    }
  } else {
    const decoded = new TextDecoder('utf-8').decode(bytes).replace(/^﻿/, '')
    raw = decoded.includes('\f') ? decoded.split('\f') : [decoded]
  }

  const pages = raw.map((text, i) => ({ page: i + 1, text: cleanPageText(text) }))
  const total = pages.reduce((n, p) => n + p.text.length, 0)
  if (total < 20) {
    if (mimeType === 'application/pdf') throw new NoTextError()
    throw new Error('El archivo de texto está vacío.')
  }
  return pages
}
