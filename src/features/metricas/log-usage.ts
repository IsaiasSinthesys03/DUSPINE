import 'server-only'
import { createClient } from '@/lib/supabase/server'
import { getCurrentUserContext } from '@/lib/auth/permissions'
import type { Json } from '@/types/supabase'

// Bitácora de uso de IA (docs/modulos/M6_METRICAS.md §3). Nunca lanza error.

export type UsageEntry = {
  taskType: 'risk_rule' | 'query_embedding' | 'vector_search' | 'chat' | 'document_processing' | 'network_roundtrip'
  model: string
  latencyMs: number
  success: boolean
  usedFallback?: boolean
  tokensIn?: number
  tokensOut?: number
  errorMessage?: string
  metadata?: Record<string, unknown>
}

export async function logUsage(entry: UsageEntry): Promise<void> {
  try {
    const ctx = await getCurrentUserContext()
    if (!ctx) return
    const supabase = await createClient()
    const { error } = await supabase.from('ai_usage_logs').insert({
      organization_id: ctx.organizationId,
      user_id: ctx.userId,
      task_type: entry.taskType,
      model: entry.model,
      latency_ms: Math.round(entry.latencyMs * 100) / 100,
      success: entry.success,
      used_fallback: entry.usedFallback ?? false,
      tokens_in: entry.tokensIn ?? null,
      tokens_out: entry.tokensOut ?? null,
      error_message: entry.errorMessage ?? null,
      metadata: (entry.metadata ?? {}) as Json,
    })
    if (error) console.warn('[logUsage] No se pudo registrar el uso:', error.message)
  } catch (err) {
    console.warn('[logUsage] No se pudo registrar el uso:', err)
  }
}
