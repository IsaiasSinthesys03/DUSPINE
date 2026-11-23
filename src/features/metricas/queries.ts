import 'server-only'
import { createClient } from '@/lib/supabase/server'
import { aggregateUsage, chartSeries, isLocalModel, rangeStart, type Range, type UsageRow } from './aggregate'

const RECENT = 50

/** Métricas de la organización en el rango (la RLS limita a la organización y a metricas.ver). */
export async function getMetrics(range: Range) {
  const supabase = await createClient()
  const since = rangeStart(range)

  let q = supabase
    .from('ai_usage_logs')
    .select('id, created_at, task_type, model, latency_ms, success, used_fallback, user_id')
    .order('created_at', { ascending: false })
    .limit(10000)
  if (since) q = q.gte('created_at', since)
  const [{ data, error }, { data: users }] = await Promise.all([q, supabase.from('users').select('id, full_name, email')])
  if (error) throw new Error(`No se pudieron leer las métricas: ${error.message}`)

  const names = new Map((users ?? []).map((u) => [u.id, u.email || u.full_name]))
  const rows: UsageRow[] = (data ?? []).map((r) => ({
    id: r.id,
    createdAt: r.created_at,
    taskType: r.task_type,
    model: r.model,
    latencyMs: Number(r.latency_ms),
    success: r.success,
    usedFallback: r.used_fallback,
    user: (r.user_id && names.get(r.user_id)) || '—',
  }))

  const nonLocal = [...new Set(rows.filter((r) => !isLocalModel(r.model, r.taskType)).map((r) => r.model))]

  return {
    stats: aggregateUsage(rows),
    chart: chartSeries(rows),
    recent: rows.slice(0, RECENT),
    total: rows.length,
    nonLocal,
  }
}
