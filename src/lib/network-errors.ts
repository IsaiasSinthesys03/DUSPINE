// Errores transitorios de red (Wi-Fi que se cae, DNS que no responde, Supabase inalcanzable).
// Distinguirlos evita que un corte de unos segundos se trate como "sin sesión" o "no hay más
// documentos". Ver docs/CHECKLIST_DEMO.md y la investigación de la falla de documentos.spec.ts.

const NETWORK_PATTERN = /fetch failed|ENOTFOUND|EAI_AGAIN|ECONNRESET|ECONNREFUSED|ETIMEDOUT|UND_ERR|socket hang up|network|Failed to fetch|Load failed|timeout/i

export function isNetworkError(err: { name?: string; message?: string; status?: number; code?: string } | null | undefined): boolean {
  if (!err) return false
  if (err.name === 'AuthRetryableFetchError') return true
  if (err.status === 0 && err.name?.startsWith('Auth')) return true
  return NETWORK_PATTERN.test(`${err.code ?? ''} ${err.message ?? ''}`)
}

/** Espera antes del intento `n` (1, 2, 3…): 2 s, 4 s, 8 s y luego 8 s. */
export function backoffMs(attempt: number): number {
  return Math.min(8000, 1000 * 2 ** attempt)
}

export const NETWORK_RETRIES = 5

/** Mensaje único para cortes con Supabase durante la demo (carga, tablero, asistente, etc.). */
export const NO_DB_CONNECTION = 'Sin conexión con la base de datos, reintenta.'

/** Mensaje para el usuario de un error de base: el de conexión si es de red; si no, el habitual. */
export function dbErrorMessage(err: { name?: string; message?: string; status?: number; code?: string } | null | undefined, fallback: string): string {
  if (isNetworkError(err)) return NO_DB_CONNECTION
  return `${fallback}: ${err?.message ?? 'error desconocido'}`
}

/** Para el navegador: una acción del servidor que lanzó (red caída o servidor reiniciando). */
export function clientActionError(err: unknown): string {
  return err instanceof Error && !isNetworkError(err) ? `Ocurrió un error: ${err.message}` : NO_DB_CONNECTION
}
