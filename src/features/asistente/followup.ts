import { z } from 'zod'
import { normalize } from './normalize'

// Memoria corta y preguntas de seguimiento (docs/08_PLAN_ASISTENTE_V2.md §6, fase 21). Funciones puras.
// La conversación vive solo en el navegador; el servidor recibe los últimos turnos y los valida.

export const MAX_HISTORY_TURNS = 3
export const MAX_HISTORY_ANSWER = 600

/** Un turno anterior tal como lo manda el navegador (lo escribió el usuario o lo respondió el asistente). */
export type HistoryTurn = { question: string; answer: string; obra: string | null }

export const historySchema = z
  .array(
    z.object({
      question: z.string().trim().min(1).max(500),
      answer: z.string().trim().max(MAX_HISTORY_ANSWER),
      obra: z.string().trim().max(8).nullable(),
    })
  )
  .max(MAX_HISTORY_TURNS)

/** Valida el historial; lo que no cumpla se descarta sin error (la pregunta se responde sola). */
export function parseHistory(input: unknown): HistoryTurn[] {
  if (!Array.isArray(input)) return []
  const trimmed = input.slice(-MAX_HISTORY_TURNS).map((t) =>
    t && typeof t === 'object' && typeof (t as { answer?: unknown }).answer === 'string'
      ? { ...(t as object), answer: (t as { answer: string }).answer.slice(0, MAX_HISTORY_ANSWER) }
      : t
  )
  const parsed = historySchema.safeParse(trimmed)
  return parsed.success ? parsed.data : []
}

// Frases que solo piden ampliar lo anterior, sin tema propio. Pueden ir al inicio o al final
// ("Sé más específico, por favor").
const NO_TOPIC = [
  'se mas especifico',
  'mas especifico',
  'se especifico',
  'dame mas detalle',
  'dame mas detalles',
  'mas detalle',
  'mas detalles',
  'explica mas',
  'explicame mas',
  'dame cifras',
  'con cifras',
  'en lista',
  'en una lista',
]
// Solo cuentan si son toda la pregunta: "¿Por qué?" sí; "¿Por qué se atrasó la obra B?" no
const NO_TOPIC_EXACT = ['detalla', 'amplia', 'continua', 'sigue', 'y que mas', 'que mas', 'por que', 'como', 'explica']
// Marcadores de que la pregunta se apoya en la anterior
const FOLLOW_MARKERS = ['eso', 'esa', 'ese', 'esto', 'lo anterior', 'de eso', 'otra vez', 'tambien', 'entonces']
const FILLER = new Set(['y', 'el', 'la', 'los', 'las', 'de', 'del', 'en', 'un', 'una', 'por', 'favor', 'pero', 'a', 'que', 'se', 'me', 'lo', 'mas'])

/** Palabras con contenido (sin relleno ni marcadores). */
function topicWords(q: string): string[] {
  return normalize(q)
    .split(' ')
    .filter((w) => w && !FILLER.has(w))
}

export function isFollowUp(question: string, hasHistory: boolean): boolean {
  if (!hasHistory) return false
  const q = normalize(question)
  if (NO_TOPIC.some((m) => q === m || q.startsWith(`${m} `) || q.endsWith(` ${m}`))) return true
  if (q.startsWith('y ')) return true // "¿Y el de la obra C?", "¿Y cuánto cuesta…?"
  if (FOLLOW_MARKERS.some((m) => ` ${q} `.includes(` ${m} `))) return true
  return q.split(' ').length < 4
}

/** true si la pregunta solo pide ampliar (sin tema propio): "Sé más específico", "Dame más detalle". */
export function lacksTopic(question: string): boolean {
  const q = normalize(question)
  if (NO_TOPIC_EXACT.includes(q) || NO_TOPIC.some((m) => q === m)) return true
  // "obra" y el código de una sola letra no son tema: "¿Y el de la obra C?" repite la pregunta anterior para C
  return (
    topicWords(question).filter(
      (w) => w.length > 1 && !['especifico', 'detalle', 'detalles', 'explica', 'explicame', 'dame', 'amplia', 'cifras', 'lista', 'sigue', 'continua', 'se', 'obra', 'obras'].includes(w)
    ).length === 0
  )
}

export type StandaloneQuery = {
  /** Texto para el embedding y la búsqueda */
  query: string
  /** Pregunta que recibe el modelo (el de 1.7B no resuelve "¿Y el de la obra C?" por sí solo) */
  modelQuestion: string
  /** Obra que se arrastra del turno anterior si la pregunta no menciona otra (código, p. ej. "B") */
  inheritedObra: string | null
  mode: 'nueva' | 'ampliar' | 'seguimiento'
}

/**
 * Pregunta para la búsqueda (sin llamar al modelo, para no sumar segundos):
 * - "ampliar": sin tema propio → se busca con la pregunta anterior + la actual.
 * - "seguimiento": con tema propio → se busca la actual; si no menciona obra, hereda la anterior.
 * - "nueva": no es seguimiento → igual que siempre.
 */
const OBRA_RE = /\bobras?\s+([A-Z0-9]{1,8})\b/i

export function standaloneQuery(question: string, history: HistoryTurn[]): StandaloneQuery {
  const last = history[history.length - 1]
  if (!last || !isFollowUp(question, true)) return { query: question, modelQuestion: question, inheritedObra: null, mode: 'nueva' }
  if (lacksTopic(question)) {
    // "¿Y el de la obra C?" después de "…del contrato de la obra A?" → "…del contrato de la obra C?"
    const newObra = OBRA_RE.exec(question)?.[1]
    if (newObra && OBRA_RE.test(last.question)) {
      const rewritten = last.question.replace(new RegExp(OBRA_RE.source, 'gi'), `obra ${newObra.toUpperCase()}`)
      return { query: rewritten, modelQuestion: rewritten, inheritedObra: last.obra, mode: 'ampliar' }
    }
    // "Sé más específico" → la pregunta anterior con la petición
    return { query: `${last.question} ${question}`, modelQuestion: `${last.question} (${question})`, inheritedObra: last.obra, mode: 'ampliar' }
  }
  return { query: question, modelQuestion: question, inheritedObra: last.obra, mode: 'seguimiento' }
}

/** Bloque de conversación previa para el prompt (no es una fuente). */
export function formatHistory(history: HistoryTurn[]): string {
  if (!history.length) return ''
  const lines = history.flatMap((t) => [`Usuario: ${t.question}`, `Asistente: ${t.answer.replace(/\s+/g, ' ').trim()}`])
  return `CONVERSACIÓN PREVIA (solo para entender la pregunta; no es una fuente):\n${lines.join('\n')}`
}
