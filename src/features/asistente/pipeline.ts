import { z } from 'zod'
import type { SupabaseClient } from '@supabase/supabase-js'
import type { Database } from '@/types/supabase'
import type { UserContext } from '@/lib/auth/capabilities'
import type { UsageEntry } from '@/features/metricas/log-usage'
import { dbErrorMessage } from '@/lib/network-errors'
import {
  chatModel,
  embedModel,
  ollamaChat,
  OllamaModelMissingError,
  OllamaTimeoutError,
  OllamaUnavailableError,
} from '@/lib/ollama'
import { embedQuery, toPgVector } from '@/features/documentos/embed'
import {
  MAX_QUESTION,
  MIN_QUESTION,
  MIN_SIMILARITY,
  NO_CONTEXT_ANSWER,
  NO_DOCUMENTS_ERROR,
  SEARCH_TARGET_MS,
  TOP_K,
} from './config'
import { detectProject } from './detect-project'
import { findFallback } from './fallback'
import { buildUserPrompt, cleanAnswer, isNoInfoAnswer, SYSTEM_PROMPT } from './prompt'

// Flujo del asistente sin dependencias de Next.js (docs/modulos/M5_ASISTENTE_IA.md §3 y
// docs/08_PLAN_ASISTENTE_V2.md §3.1). Las Server Actions de actions.ts verifican el permiso, arman
// las dependencias con la sesión del usuario y llaman a estas funciones; el banco de evaluación
// (tests/eval) las llama con un cliente que inició sesión como cada usuario de prueba.
// Medición (02_ARQUITECTURA.md §4.5): vector_search = search_ms medido en PostgreSQL; la ida y
// vuelta de la RPC va como network_roundtrip.

export type AssistantDeps = {
  /** Cliente con la sesión del usuario: la RLS decide qué lee. */
  supabase: SupabaseClient<Database>
  ctx: UserContext
  /** Registro de uso (logUsage en la app; en la evaluación se guarda en memoria). */
  log: (entry: UsageEntry) => void
}

export type Source = { chunkId: string; documentName: string; page: number; similarity: number | null; content: string }
export type ProjectFilter = { id: string; code: string; name: string; origin: 'elegida' | 'detectada' } | null
export type Timings = {
  embedMs: number
  searchMs: number
  networkMs: number
  llmMs: number | null
  searchWithinTarget: boolean
}

export type RetrieveResult =
  | {
      ok: true
      question: string
      filter: ProjectFilter
      sources: Source[]
      timings: Timings
      /** Ya hay respuesta final (sin contexto o respaldo): no hace falta llamar al modelo. */
      final: null | { answer: string; usedFallback: boolean; noContext: boolean }
    }
  | { ok: false; error: string }

export type AnswerResult =
  | {
      ok: true
      answer: string
      llmMs: number | null
      usedFallback: boolean
      /** El modelo indicó que no hay información: se muestra la frase fija y sin fuentes. */
      noContext: boolean
      /** null = se conservan las fuentes de la búsqueda; [] = sin fuentes. */
      sources: Source[] | null
    }
  | { ok: false; error: string }

const questionSchema = z
  .string()
  .trim()
  .min(MIN_QUESTION, `Escribe una pregunta de ${MIN_QUESTION} a ${MAX_QUESTION} caracteres`)
  .max(MAX_QUESTION, `Escribe una pregunta de ${MIN_QUESTION} a ${MAX_QUESTION} caracteres`)
const askSchema = z.object({ question: questionSchema, projectId: z.guid().nullish() })
const answerSchema = z.object({ question: questionSchema, chunkIds: z.array(z.guid()).min(1).max(TOP_K) })

const round2 = (n: number) => Math.round(n * 100) / 100

export function ollamaFailureMessage(err: unknown): string {
  if (err instanceof OllamaTimeoutError) {
    const s = Math.round(Number(process.env.ASSISTANT_TIMEOUT_MS || 90000) / 1000)
    return `El modelo local no respondió en ${s} segundos. Intenta de nuevo o revisa que Ollama esté encendido.`
  }
  if (err instanceof OllamaUnavailableError || err instanceof OllamaModelMissingError) return err.message
  return err instanceof Error ? err.message : 'El modelo local no respondió.'
}

/** Fuentes del respaldo, con el contenido del fragmento de esa página si existe en la base. */
async function fallbackSources(deps: AssistantDeps, fuentes: { documento: string; pagina: number }[]): Promise<Source[]> {
  const result: Source[] = []
  for (const f of fuentes) {
    const { data } = await deps.supabase
      .from('document_chunks')
      .select('id, content, page_number, document:documents!inner(file_name)')
      .eq('organization_id', deps.ctx.organizationId)
      .eq('document.file_name', f.documento)
      .eq('page_number', f.pagina)
      .order('chunk_index')
      .limit(1)
      .maybeSingle()
    result.push({
      chunkId: data?.id ?? `${f.documento}#${f.pagina}`,
      documentName: f.documento,
      page: f.pagina,
      similarity: null,
      content: data?.content ?? '',
    })
  }
  return result
}

async function answerFromFallback(deps: AssistantDeps, question: string, latencyMs: number) {
  const entry = findFallback(question)
  if (!entry) return null
  deps.log({
    taskType: 'chat',
    model: 'respaldo-json',
    latencyMs,
    success: true,
    usedFallback: true,
    metadata: { pregunta: question.slice(0, 200), respaldo: entry.pregunta },
  })
  return { answer: entry.respuesta, sources: await fallbackSources(deps, entry.fuentes) }
}

async function resolveFilter(
  deps: AssistantDeps,
  question: string,
  projectId: string | null | undefined
): Promise<ProjectFilter | { error: string }> {
  const { data: projects, error } = await deps.supabase
    .from('projects')
    .select('id, code, name')
    .eq('organization_id', deps.ctx.organizationId)
    .eq('is_active', true)
  if (error) return { error: dbErrorMessage(error, 'No se pudieron leer las obras') }
  if (projectId) {
    const chosen = projects.find((p) => p.id === projectId)
    if (!chosen) return { error: 'La obra elegida no existe.' }
    return { ...chosen, origin: 'elegida' }
  }
  const detected = detectProject(question, projects)
  return detected ? { ...detected, origin: 'detectada' } : null
}

/** Pasos 2–5 de M5 §3.1: validación, obra, embedding y búsqueda (el permiso lo verifica quien llama). */
export async function runRetrieve(deps: AssistantDeps, input: { question: string; projectId?: string | null }): Promise<RetrieveResult> {
  const parsed = askSchema.safeParse(input)
  if (!parsed.success) return { ok: false, error: parsed.error.issues[0].message }
  const { question, projectId } = parsed.data
  const { supabase } = deps
  const org = deps.ctx.organizationId

  const { count } = await supabase.from('document_chunks').select('id', { count: 'exact', head: true }).eq('organization_id', org)
  if (!count) return { ok: false, error: NO_DOCUMENTS_ERROR }

  const filter = await resolveFilter(deps, question, projectId)
  if (filter && 'error' in filter) return { ok: false, error: filter.error }

  // 3. Embedding de la pregunta
  const tEmbed = performance.now()
  let vector: number[]
  try {
    vector = await embedQuery(question)
  } catch (err) {
    const embedMs = round2(performance.now() - tEmbed)
    deps.log({ taskType: 'query_embedding', model: embedModel(), latencyMs: embedMs, success: false, errorMessage: ollamaFailureMessage(err) })
    // Ollama apagado: si la pregunta está en el respaldo, se usa
    const fb = await answerFromFallback(deps, question, embedMs)
    if (!fb) return { ok: false, error: ollamaFailureMessage(err) }
    return {
      ok: true,
      question,
      filter,
      sources: fb.sources,
      timings: { embedMs, searchMs: 0, networkMs: 0, llmMs: null, searchWithinTarget: true },
      final: { answer: fb.answer, usedFallback: true, noContext: false },
    }
  }
  const embedMs = round2(performance.now() - tEmbed)
  deps.log({ taskType: 'query_embedding', model: embedModel(), latencyMs: embedMs, success: true })

  // 4. Búsqueda: search_ms medido dentro de PostgreSQL; la ida y vuelta, aparte
  const tNet = performance.now()
  const { data, error } = await supabase.rpc('match_document_chunks_timed', {
    query_embedding: toPgVector(vector),
    match_count: TOP_K,
    filter_project_id: filter?.id ?? undefined,
  })
  const networkMs = round2(performance.now() - tNet)
  if (error) return { ok: false, error: dbErrorMessage(error, 'No se pudo buscar en los documentos') }

  const result = data as unknown as {
    search_ms: number
    chunks: { chunk_id: string; file_name: string; page_number: number; similarity: number; content: string }[]
  }
  const searchMs = Number(result.search_ms)
  deps.log({
    taskType: 'vector_search',
    model: 'pgvector',
    latencyMs: searchMs,
    success: true,
    metadata: { fragmentos: result.chunks.length, obra: filter?.code ?? null },
  })
  deps.log({ taskType: 'network_roundtrip', model: 'supabase', latencyMs: networkMs, success: true, metadata: { operacion: 'busqueda' } })

  const sources: Source[] = result.chunks.map((c) => ({
    chunkId: c.chunk_id,
    documentName: c.file_name,
    page: c.page_number,
    similarity: round2(Number(c.similarity) * 100) / 100,
    content: c.content,
  }))
  const timings: Timings = { embedMs, searchMs, networkMs, llmMs: null, searchWithinTarget: searchMs < SEARCH_TARGET_MS }

  // 5. Sin contexto suficiente: respuesta fija, sin llamar al modelo
  const best = result.chunks[0]?.similarity ?? 0
  if (!result.chunks.length || best < MIN_SIMILARITY) {
    return { ok: true, question, filter, sources: [], timings, final: { answer: NO_CONTEXT_ANSWER, usedFallback: false, noContext: true } }
  }
  return { ok: true, question, filter, sources, timings, final: null }
}

/** Pasos 6–8 de M5 §3.1: respuesta del modelo con los fragmentos recuperados (leídos otra vez de la base). */
export async function runAnswer(deps: AssistantDeps, input: { question: string; chunkIds: string[] }): Promise<AnswerResult> {
  const parsed = answerSchema.safeParse(input)
  if (!parsed.success) return { ok: false, error: parsed.error.issues[0].message }
  const { question, chunkIds } = parsed.data

  const { data: rows, error } = await deps.supabase
    .from('document_chunks')
    .select('id, page_number, content, document:documents!inner(file_name)')
    .eq('organization_id', deps.ctx.organizationId)
    .in('id', chunkIds)
  if (error) return { ok: false, error: dbErrorMessage(error, 'No se pudieron leer los fragmentos') }
  // Mismo orden que la búsqueda (similitud)
  const chunks = chunkIds
    .map((id) => rows.find((r) => r.id === id))
    .filter((r): r is NonNullable<typeof r> => !!r)
    .map((r) => ({ documentName: r.document.file_name, page: r.page_number, content: r.content }))
  if (!chunks.length) return { ok: false, error: 'Los fragmentos ya no existen. Vuelve a preguntar.' }

  const t0 = performance.now()
  try {
    const timeoutMs = Number(process.env.ASSISTANT_TIMEOUT_MS || 90000)
    const r = await ollamaChat({ system: SYSTEM_PROMPT, user: buildUserPrompt(question, chunks), timeoutMs })
    const llmMs = round2(r.ms)
    deps.log({
      taskType: 'chat',
      model: chatModel(),
      latencyMs: llmMs,
      success: true,
      tokensIn: r.tokensIn,
      tokensOut: r.tokensOut,
      metadata: { pregunta: question.slice(0, 200) },
    })
    const answer = cleanAnswer(r.content)
    // Post-procesamiento (M5 §5): si el modelo dice que no hay información, frase fija y sin fuentes
    if (!answer || isNoInfoAnswer(answer)) {
      return { ok: true, answer: NO_CONTEXT_ANSWER, llmMs, usedFallback: false, noContext: true, sources: [] }
    }
    return { ok: true, answer, llmMs, usedFallback: false, noContext: false, sources: null }
  } catch (err) {
    const ms = round2(performance.now() - t0)
    deps.log({ taskType: 'chat', model: chatModel(), latencyMs: ms, success: false, errorMessage: ollamaFailureMessage(err) })
    const fb = await answerFromFallback(deps, question, ms)
    if (!fb) return { ok: false, error: ollamaFailureMessage(err) }
    return { ok: true, answer: fb.answer, llmMs: null, usedFallback: true, noContext: false, sources: fb.sources }
  }
}
