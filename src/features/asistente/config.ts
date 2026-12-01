// Parámetros del asistente (docs/modulos/M5_ASISTENTE_IA.md §3.2)
export const MIN_SIMILARITY = 0.3
// Fase 19 (docs/08_PLAN_ASISTENTE_V2.md §4): más fragmentos, filtro relativo y vecinos
export const TOP_K = 6
/** Se descartan los fragmentos a más de esta distancia de similitud del mejor */
export const RELATIVE_SIMILARITY_GAP = 0.12
/** Cuántos de los mejores fragmentos se amplían con el anterior y el siguiente del mismo documento */
export const NEIGHBOR_HITS = 2
/** Máximo de caracteres de documentos que se envían al modelo (≈ 1,300 tokens) */
export const MAX_DOC_CONTEXT_CHARS = 4500
export const MIN_QUESTION = 3
export const MAX_QUESTION = 500
export const SEARCH_TARGET_MS = 200

export const NO_CONTEXT_ANSWER = 'No encontré información sobre eso en los documentos cargados.'
export const NO_DOCUMENTS_ERROR = 'Todavía no hay documentos procesados. Ve a Documentos y procésalos.'

export const SUGGESTIONS = [
  '¿Por qué se atrasó la obra B?',
  '¿Cuál es el plan de recuperación de la obra B?',
  '¿Cómo va la obra C?',
] as const
