'use server'

import { createClient } from '@/lib/supabase/server'
import { PermissionError, requirePermission, type UserContext } from '@/lib/auth/permissions'
import { logUsage } from '@/features/metricas/log-usage'
import { runAnswer, runRetrieve } from './pipeline'
import { mergeSources } from './context'
import type { AnswerResult, AssistantDeps, ProjectFilter, RetrieveResult, Source, Timings } from './pipeline'
import type { HistoryTurn } from './followup'

// Asistente con citas (docs/modulos/M5_ASISTENTE_IA.md §3). Capa delgada de Server Actions: verifica
// el permiso, arma las dependencias con la sesión del usuario y llama al flujo de pipeline.ts.
// Los tipos se importan de pipeline.ts: un archivo 'use server' no puede reexportarlos (Next.js los
// trata como valores y la acción falla con "AnswerResult is not defined").

export type AskResult =
  | {
      ok: true
      answer: string
      sources: Source[]
      timings: Timings
      usedFallback: boolean
      noContext: boolean
      filter: ProjectFilter
    }
  | { ok: false; error: string }

async function depsFor(): Promise<AssistantDeps | { ok: false; error: string }> {
  let ctx: UserContext
  try {
    ctx = await requirePermission('asistente.usar')
  } catch (err) {
    if (err instanceof PermissionError) return { ok: false, error: err.message }
    throw err
  }
  return { supabase: await createClient(), ctx, log: (entry) => void logUsage(entry) }
}

/** Pasos 1–5: permiso, validación, obra, embedding y búsqueda. */
export async function retrieveContext(input: { question: string; projectId?: string | null; history?: HistoryTurn[] }): Promise<RetrieveResult> {
  const deps = await depsFor()
  if ('ok' in deps) return deps
  return runRetrieve(deps, input)
}

/** Pasos 6–8: respuesta del modelo con los fragmentos recuperados (leídos otra vez de la base). */
export async function generateAnswer(input: { question: string; chunkIds: string[]; history?: HistoryTurn[]; projectId?: string | null }): Promise<AnswerResult> {
  const deps = await depsFor()
  if ('ok' in deps) return deps
  return runAnswer(deps, input)
}

/** Flujo completo en una sola llamada (§3.1). */
export async function askAssistant(input: { question: string; projectId?: string | null }): Promise<AskResult> {
  const r = await retrieveContext(input)
  if (!r.ok) return r
  if (r.final) {
    return { ok: true, answer: r.final.answer, sources: r.sources, timings: r.timings, usedFallback: r.final.usedFallback, noContext: r.final.noContext, filter: r.filter }
  }
  const a = await generateAnswer({ question: r.question, chunkIds: r.sources.map((s) => s.chunkId), projectId: input.projectId ?? null })
  if (!a.ok) return a
  return {
    ok: true,
    answer: a.answer,
    sources: mergeSources(r.sources, a.sources),
    timings: { ...r.timings, llmMs: a.llmMs },
    usedFallback: a.usedFallback,
    noContext: a.noContext,
    filter: r.filter,
  }
}
