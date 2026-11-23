// Agregación de la bitácora de uso (docs/modulos/M6_METRICAS.md §4). Funciones puras y testeables.

export type UsageRow = {
  id: string
  createdAt: string
  taskType: string
  model: string
  latencyMs: number
  success: boolean
  usedFallback: boolean
  user: string
}

export type TaskStats = {
  taskType: TaskType
  label: string
  /** Solo risk_rule y vector_search tienen meta; network_roundtrip se muestra sin meta. */
  hasTarget: boolean
  count: number
  avgMs: number | null
  maxMs: number | null
  lastMs: number | null
  withinTarget: boolean | null
}

export const TARGET_MS = 200

export const TASKS = [
  { taskType: 'risk_rule', label: 'Regla de riesgo', hasTarget: true },
  { taskType: 'vector_search', label: 'Búsqueda de fragmentos', hasTarget: true },
  { taskType: 'query_embedding', label: 'Embedding de la pregunta', hasTarget: false },
  { taskType: 'chat', label: 'Respuesta del modelo', hasTarget: false },
  { taskType: 'document_processing', label: 'Procesamiento de documentos', hasTarget: false },
  { taskType: 'network_roundtrip', label: 'Red hacia Supabase', hasTarget: false },
] as const

export type TaskType = (typeof TASKS)[number]['taskType']

export const NETWORK_NOTE = 'Ida y vuelta a Supabase en la nube; no forma parte de la meta'

export const taskLabel = (t: string) => TASKS.find((x) => x.taskType === t)?.label ?? t

const r2 = (n: number) => Math.round(n * 100) / 100

/** Agrupa por task_type: ejecuciones, promedio, máximo y el último por fecha. */
export function aggregateUsage(rows: UsageRow[]): TaskStats[] {
  return TASKS.map(({ taskType, label, hasTarget }) => {
    const own = rows.filter((r) => r.taskType === taskType)
    if (own.length === 0) {
      return { taskType, label, hasTarget, count: 0, avgMs: null, maxMs: null, lastMs: null, withinTarget: null }
    }
    const sum = own.reduce((s, r) => s + r.latencyMs, 0)
    const avgMs = r2(sum / own.length)
    const last = own.reduce((a, b) => (b.createdAt > a.createdAt ? b : a))
    return {
      taskType,
      label,
      hasTarget,
      count: own.length,
      avgMs,
      maxMs: r2(Math.max(...own.map((r) => r.latencyMs))),
      lastMs: r2(last.latencyMs),
      withinTarget: hasTarget ? avgMs < TARGET_MS : null,
    }
  })
}

export type ChartPoint = { n: number; regla: number | null; busqueda: number | null }

/** Últimas `limit` ejecuciones de la regla y de la búsqueda, de la más antigua a la más reciente. */
export function chartSeries(rows: UsageRow[], limit = 20): ChartPoint[] {
  const lastOf = (t: string) =>
    rows
      .filter((r) => r.taskType === t)
      .sort((a, b) => a.createdAt.localeCompare(b.createdAt))
      .slice(-limit)
      .map((r) => r.latencyMs)
  const regla = lastOf('risk_rule')
  const busqueda = lastOf('vector_search')
  const len = Math.max(regla.length, busqueda.length)
  return Array.from({ length: len }, (_, i) => ({ n: i + 1, regla: regla[i] ?? null, busqueda: busqueda[i] ?? null }))
}

const FIXED_LOCAL = new Set(['regla', 'pgvector', 'respaldo-json'])
const OLLAMA_TASKS = new Set(['chat', 'query_embedding', 'document_processing'])
const CLOUD_AI = /(gpt|openai|claude|anthropic|gemini|text-embedding|mistral-large|cohere|\/)/i

/**
 * Modelos permitidos: regla, pgvector, respaldo-json, los de Ollama (en las tareas que llaman a
 * localhost:11434) y supabase solo para network_roundtrip (es la base de datos, no un modelo de IA).
 */
export function isLocalModel(model: string, taskType: string): boolean {
  if (FIXED_LOCAL.has(model)) return true
  if (model === 'supabase') return taskType === 'network_roundtrip'
  return OLLAMA_TASKS.has(taskType) && !CLOUD_AI.test(model)
}

export type Range = 'hoy' | '7d' | 'todo'

export const parseRange = (v: string | undefined): Range => (v === '7d' || v === 'todo' ? v : 'hoy')

/** Inicio del rango en ISO (UTC). "Hoy" es el día calendario en la Ciudad de México. */
export function rangeStart(range: Range, now = new Date()): string | null {
  if (range === 'todo') return null
  if (range === '7d') return new Date(now.getTime() - 7 * 24 * 3600 * 1000).toISOString()
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'America/Mexico_City',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(now) // AAAA-MM-DD
  // Ciudad de México está en UTC-6 todo el año (sin horario de verano desde 2022)
  return new Date(`${parts}T00:00:00-06:00`).toISOString()
}

const csvCell = (v: string | number | boolean) => {
  const s = String(v)
  return /[",\r\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s
}

/** CSV UTF-8 con BOM para que Excel muestre bien los acentos. */
export function toCsv(rows: UsageRow[]): string {
  const header = ['fecha', 'operación', 'modelo', 'ms', 'éxito', 'respaldo', 'usuario']
  const lines = rows.map((r) =>
    [r.createdAt, taskLabel(r.taskType), r.model, r.latencyMs, r.success ? 'sí' : 'no', r.usedFallback ? 'sí' : 'no', r.user]
      .map(csvCell)
      .join(',')
  )
  return '﻿' + [header.join(','), ...lines].join('\r\n') + '\r\n'
}
