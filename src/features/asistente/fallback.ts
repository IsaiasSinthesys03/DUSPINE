import respaldo from '../../../data/demo/respaldo_respuestas.json'
import { normalize } from './normalize'

// Respaldo de respuestas (docs/modulos/M5_ASISTENTE_IA.md §3.4): se usa solo si el modelo no responde.

export type FallbackEntry = {
  pregunta: string
  variantes: string[]
  respuesta: string
  fuentes: { documento: string; pagina: number }[]
}

export const FALLBACK_ENTRIES = respaldo as FallbackEntry[]
export const JACCARD_MIN = 0.6

export { normalize }

export function jaccard(a: string, b: string): number {
  const A = new Set(a.split(' ').filter(Boolean))
  const B = new Set(b.split(' ').filter(Boolean))
  if (!A.size || !B.size) return 0
  let inter = 0
  for (const w of A) if (B.has(w)) inter++
  return inter / (A.size + B.size - inter)
}

export function findFallback(question: string, entries: FallbackEntry[] = FALLBACK_ENTRIES): FallbackEntry | null {
  const q = normalize(question)
  if (!q) return null
  let best: { entry: FallbackEntry; score: number } | null = null
  for (const entry of entries) {
    for (const candidate of [entry.pregunta, ...entry.variantes].map(normalize)) {
      if (candidate === q) return entry
      const score = jaccard(q, candidate)
      if (score >= JACCARD_MIN && (!best || score > best.score)) best = { entry, score }
    }
  }
  return best?.entry ?? null
}
