import type { SupabaseClient } from '@supabase/supabase-js'
import type { Database } from '@/types/supabase'

// Búsqueda de calentamiento al terminar de procesar documentos (docs/modulos/M3 y M5; Hito 2).
// La primera búsqueda sobre fragmentos recién creados tardó 86, 106 y hasta 501 ms en las demos,
// contra 2–10 ms las siguientes (docs/eval y CHECKLIST_DEMO §4.1). Hacer una búsqueda completa en
// cuanto termina el procesamiento deja leídos los fragmentos nuevos antes de la primera pregunta real.
// No se registra en ai_usage_logs (no es una búsqueda del usuario) y nunca lanza error.

export const WARMUP_MATCH_COUNT = 6

/** Devuelve el search_ms de la búsqueda de calentamiento, o null si no se pudo hacer. */
export async function warmUpSearch(supabase: SupabaseClient<Database>, organizationId: string): Promise<number | null> {
  try {
    const { data: sample, error } = await supabase
      .from('document_chunks')
      .select('embedding')
      .eq('organization_id', organizationId)
      .limit(1)
      .maybeSingle()
    if (error || !sample?.embedding) return null
    // Sin filtro de obra: recorre todos los fragmentos de la organización
    const { data, error: rpcError } = await supabase.rpc('match_document_chunks_timed', {
      query_embedding: sample.embedding as unknown as string,
      match_count: WARMUP_MATCH_COUNT,
    })
    if (rpcError || !data) return null
    const ms = Number((data as unknown as { search_ms: number }).search_ms)
    return Number.isFinite(ms) ? ms : null
  } catch {
    return null
  }
}
