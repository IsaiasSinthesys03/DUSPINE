// Parámetros del asistente (docs/modulos/M5_ASISTENTE_IA.md §3.2)
export const MIN_SIMILARITY = 0.3
export const TOP_K = 3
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
