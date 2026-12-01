import { normalize } from './normalize'

// Nivel de detalle de la respuesta (docs/08_PLAN_ASISTENTE_V2.md §5.2, fase 20). Función pura.

export type DetailLevel = 'normal' | 'detallado'

/**
 * Tokens máximos de la respuesta por nivel (antes 220 fijos; con 220 las respuestas se cortaban).
 * Detallado bajó de 640 a 420: con 640 una respuesta tardó 88.7 s (límite 90 s) y se repetía.
 */
export const NUM_PREDICT: Record<DetailLevel, number> = { normal: 320, detallado: 420 }
/** Penalización de repeticiones para las respuestas del asistente (con 1.0 repetía renglones). */
export const REPEAT_PENALTY = 1.15

// Raíces sin acentos: "especific" cubre específico/específica/especificar; "detall" cubre detalle/detalla/detallado
const DETAIL_MARKERS = [
  'detall',
  'especific',
  'lista',
  'enumera',
  'cifras',
  'paso a paso',
  'pasos',
  'semana por semana',
  'compara',
  'todas las',
  'todos los',
  'explica',
  'desglosa',
  'cada una',
  'cada uno',
  'cada obra',
]

export function detailLevel(question: string): DetailLevel {
  const q = normalize(question)
  return DETAIL_MARKERS.some((m) => q.includes(m)) ? 'detallado' : 'normal'
}
