// Documentos interrumpidos (ver supabase/migrations/20261124000600_documentos_interrumpidos.sql).
// Un documento procesa en 5–10 s; si lleva más de 3 min en 'procesando', la petición que lo
// procesaba se cortó y se puede volver a tomar sin duplicar nada (los fragmentos se reemplazan).

export const STALE_PROCESSING_MS = 3 * 60_000

export function isInterrupted(status: string, startedAt: string | null, now = Date.now()): boolean {
  if (status !== 'procesando') return false
  if (!startedAt) return true
  return now - Date.parse(startedAt) > STALE_PROCESSING_MS
}
