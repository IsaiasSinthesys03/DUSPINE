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
  MAX_DOC_CONTEXT_CHARS,
  MAX_QUESTION,
  MIN_QUESTION,
  MIN_SIMILARITY,
  NEIGHBOR_HITS,
  NO_CONTEXT_ANSWER,
  NO_DOCUMENTS_ERROR,
  RELATIVE_SIMILARITY_GAP,
  SEARCH_TARGET_MS,
  TOP_K,
} from './config'
import { buildContextBlocks, filterByGap, type HitChunk, type SiblingChunk } from './context'
import { detectProject } from './detect-project'
import { findFallback } from './fallback'
import { buildUserPrompt, cleanAnswer, isNoInfoAnswer, PROMPT_VERSION, SYSTEM_PROMPT, SYSTEM_PROMPT_INCIDENTS } from './prompt'
import { detailLevel, NUM_PREDICT, REPEAT_PENALTY } from './detail'
import { parseHistory, standaloneQuery, type HistoryTurn, type StandaloneQuery } from './followup'
import { fetchIncidentData, isIncidentQuestion, parseIncidentIntent, type DataRef } from './incidents-data'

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

export type Source = {
  chunkId: string
  documentName: string
  page: number
  similarity: number | null
  content: string
  /** Fase 19: el modelo recibió además el fragmento anterior y el siguiente del mismo documento */
  withNeighbors?: boolean
  /** "páginas 1–2" cuando el contexto ampliado abarca más de una página */
  pageLabel?: string
}
/** origin 'conversacion': la pregunta no menciona obra y se hereda la del turno anterior (fase 21) */
export type ProjectFilter = { id: string; code: string; name: string; origin: 'elegida' | 'detectada' | 'conversacion' } | null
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
      /** Fase 21: cómo se usó la conversación previa ('nueva' = no se usó) */
      followUp: StandaloneQuery['mode']
      /** Fase 22: la respuesta sale de las incidencias registradas, no de los documentos */
      dataMode?: 'incidencias'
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
      /** Fase 22: incidencias citadas como [D1], [D2]… (enlaces a su detalle) */
      dataRefs?: DataRef[]
    }
  | { ok: false; error: string }

const questionSchema = z
  .string()
  .trim()
  .min(MIN_QUESTION, `Escribe una pregunta de ${MIN_QUESTION} a ${MAX_QUESTION} caracteres`)
  .max(MAX_QUESTION, `Escribe una pregunta de ${MIN_QUESTION} a ${MAX_QUESTION} caracteres`)
const askSchema = z.object({ question: questionSchema, projectId: z.guid().nullish(), history: z.unknown().optional() })
// chunkIds puede venir vacío en las preguntas de incidencias (fase 22), que no usan documentos
const answerSchema = z.object({
  question: questionSchema,
  chunkIds: z.array(z.guid()).max(TOP_K),
  history: z.unknown().optional(),
  projectId: z.guid().nullish(),
})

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
  projectId: string | null | undefined,
  inheritedObra: string | null = null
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
  if (detected) return { ...detected, origin: 'detectada' }
  // Fase 21: seguimiento sin obra mencionada → la del turno anterior
  const inherited = inheritedObra ? projects.find((p) => p.code === inheritedObra) : undefined
  return inherited ? { ...inherited, origin: 'conversacion' } : null
}

/** Pasos 2–5 de M5 §3.1: validación, obra, embedding y búsqueda (el permiso lo verifica quien llama). */
export async function runRetrieve(
  deps: AssistantDeps,
  input: { question: string; projectId?: string | null; history?: HistoryTurn[] }
): Promise<RetrieveResult> {
  const parsed = askSchema.safeParse(input)
  if (!parsed.success) return { ok: false, error: parsed.error.issues[0].message }
  const { question, projectId } = parsed.data
  const history = parseHistory(parsed.data.history)
  const sq = standaloneQuery(question, history)
  const { supabase } = deps
  const org = deps.ctx.organizationId

  // Fase 22: preguntas sobre incidencias registradas → no se buscan documentos; la respuesta se arma
  // con las incidencias (runAnswer). Se resuelve la obra igual que siempre (elegida, detectada o heredada).
  if (isIncidentQuestion(sq.modelQuestion)) {
    const f = await resolveFilter(deps, sq.modelQuestion, projectId, sq.inheritedObra)
    if (f && 'error' in f) return { ok: false, error: f.error }
    return {
      ok: true,
      question,
      filter: f,
      sources: [],
      timings: { embedMs: 0, searchMs: 0, networkMs: 0, llmMs: null, searchWithinTarget: true },
      final: null,
      followUp: sq.mode,
      dataMode: 'incidencias',
    }
  }

  const { count, error: countError } = await supabase.from('document_chunks').select('id', { count: 'exact', head: true }).eq('organization_id', org)
  // Un error de la consulta (corte de red) no significa que no haya documentos: antes se decía
  // "Todavía no hay documentos procesados" cuando en realidad no había conexión con Supabase
  if (countError) return { ok: false, error: dbErrorMessage(countError, 'No se pudo consultar los documentos') }
  if (!count) return { ok: false, error: NO_DOCUMENTS_ERROR }

  const filter = await resolveFilter(deps, question, projectId, sq.inheritedObra)
  if (filter && 'error' in filter) return { ok: false, error: filter.error }

  // 3. Embedding de la pregunta
  const tEmbed = performance.now()
  let vector: number[]
  try {
    vector = await embedQuery(sq.query)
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
      followUp: sq.mode,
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
  // Fase 19: de los TOP_K, solo los cercanos al mejor (evita meter ruido cuando pocos son buenos)
  const kept = filterByGap(result.chunks, RELATIVE_SIMILARITY_GAP)
  deps.log({
    taskType: 'vector_search',
    model: 'pgvector',
    latencyMs: searchMs,
    success: true,
    metadata: { fragmentos: result.chunks.length, conservados: kept.length, obra: filter?.code ?? null },
  })
  deps.log({ taskType: 'network_roundtrip', model: 'supabase', latencyMs: networkMs, success: true, metadata: { operacion: 'busqueda' } })

  const sources: Source[] = kept.map((c) => ({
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
    return { ok: true, question, filter, sources: [], timings, final: { answer: NO_CONTEXT_ANSWER, usedFallback: false, noContext: true }, followUp: sq.mode }
  }
  return { ok: true, question, filter, sources, timings, final: null, followUp: sq.mode }
}

/** Respuesta con las incidencias registradas (fase 22). Sin incidencias que cumplan, responde sin llamar al modelo. */
async function answerFromIncidents(
  deps: AssistantDeps,
  question: string,
  sq: StandaloneQuery,
  history: HistoryTurn[],
  projectId: string | null
): Promise<AnswerResult> {
  const filter = await resolveFilter(deps, sq.modelQuestion, projectId, sq.inheritedObra)
  if (filter && 'error' in filter) return { ok: false, error: filter.error }
  const intent = parseIncidentIntent(sq.modelQuestion, filter?.code ?? null)
  const data = await fetchIncidentData(deps.supabase, deps.ctx.organizationId, intent)
  if (!data) return { ok: false, error: 'No se pudieron consultar las incidencias. Revisa la conexión e intenta de nuevo.' }
  if (!data.refs.length) {
    return { ok: true, answer: NO_INCIDENTS_ANSWER, llmMs: null, usedFallback: false, noContext: false, sources: [], dataRefs: [] }
  }

  const detail = detailLevel(question)
  const conversation = sq.mode === 'nueva' ? [] : history
  const t0 = performance.now()
  try {
    const timeoutMs = Number(process.env.ASSISTANT_TIMEOUT_MS || 90000)
    const r = await ollamaChat({
      system: SYSTEM_PROMPT_INCIDENTS,
      user: buildUserPrompt(sq.modelQuestion, [], detail, conversation, data.block),
      timeoutMs,
      numPredict: NUM_PREDICT[detail],
      repeatPenalty: REPEAT_PENALTY,
    })
    const llmMs = round2(r.ms)
    deps.log({
      taskType: 'chat',
      model: chatModel(),
      latencyMs: llmMs,
      success: true,
      tokensIn: r.tokensIn,
      tokensOut: r.tokensOut,
      metadata: { pregunta: question.slice(0, 200), version_prompt: PROMPT_VERSION, detalle: detail, datos: 'incidencias', incidencias: data.refs.length, total: data.total },
    })
    const answer = cleanAnswer(r.content)
    if (!answer || isNoInfoAnswer(answer)) return { ok: true, answer: NO_INCIDENTS_ANSWER, llmMs, usedFallback: false, noContext: false, sources: [], dataRefs: [] }
    return { ok: true, answer, llmMs, usedFallback: false, noContext: false, sources: [], dataRefs: data.refs }
  } catch (err) {
    const ms = round2(performance.now() - t0)
    deps.log({ taskType: 'chat', model: chatModel(), latencyMs: ms, success: false, errorMessage: ollamaFailureMessage(err) })
    return { ok: false, error: ollamaFailureMessage(err) }
  }
}

const NO_INCIDENTS_ANSWER = 'No encontré incidencias registradas que cumplan con lo que preguntas.'

/** Pasos 6–8 de M5 §3.1: respuesta del modelo con los fragmentos recuperados (leídos otra vez de la base). */
export async function runAnswer(
  deps: AssistantDeps,
  input: { question: string; chunkIds: string[]; history?: HistoryTurn[]; projectId?: string | null }
): Promise<AnswerResult> {
  const parsed = answerSchema.safeParse(input)
  if (!parsed.success) return { ok: false, error: parsed.error.issues[0].message }
  const { question, chunkIds } = parsed.data
  const history = parseHistory(parsed.data.history)

  // Fase 22: preguntas sobre incidencias → se responden con las incidencias registradas
  const sqData = standaloneQuery(question, history)
  if (isIncidentQuestion(sqData.modelQuestion)) return answerFromIncidents(deps, question, sqData, history, parsed.data.projectId ?? null)
  if (!chunkIds.length) return { ok: false, error: 'Los fragmentos ya no existen. Vuelve a preguntar.' }

  const { data: rows, error } = await deps.supabase
    .from('document_chunks')
    .select('id, document_id, chunk_index, page_number, content, document:documents!inner(file_name)')
    .eq('organization_id', deps.ctx.organizationId)
    .in('id', chunkIds)
  if (error) return { ok: false, error: dbErrorMessage(error, 'No se pudieron leer los fragmentos') }
  // Mismo orden que la búsqueda (similitud)
  const hits: HitChunk[] = chunkIds
    .map((id) => rows.find((r) => r.id === id))
    .filter((r): r is NonNullable<typeof r> => !!r)
    .map((r) => ({
      id: r.id,
      documentId: r.document_id ?? null,
      documentName: r.document.file_name,
      chunkIndex: typeof r.chunk_index === 'number' ? r.chunk_index : null,
      page: r.page_number,
      content: r.content,
    }))
  if (!hits.length) return { ok: false, error: 'Los fragmentos ya no existen. Vuelve a preguntar.' }

  // Fase 19: vecinos (fragmento anterior y siguiente) de los mejores. Consulta normal, fuera de la
  // medición del Hito 2 (search_ms sigue siendo solo la RPC); se registra aparte como vecinos_ms.
  const tNeighbors = performance.now()
  const neighborDocs = [...new Set(hits.slice(0, NEIGHBOR_HITS).map((h) => h.documentId).filter((d): d is string => !!d))]
  let siblings: SiblingChunk[] = []
  if (neighborDocs.length) {
    const { data: sib } = await deps.supabase
      .from('document_chunks')
      .select('id, document_id, chunk_index, page_number, content')
      .eq('organization_id', deps.ctx.organizationId)
      .in('document_id', neighborDocs)
    siblings = (sib ?? [])
      .filter((s) => typeof s.chunk_index === 'number' && !!s.document_id)
      .map((s) => ({ id: s.id, documentId: s.document_id, chunkIndex: s.chunk_index, page: s.page_number, content: s.content }))
  }
  const neighborsMs = round2(performance.now() - tNeighbors)
  const blocks = buildContextBlocks(hits, siblings, { neighborsFor: NEIGHBOR_HITS, maxChars: MAX_DOC_CONTEXT_CHARS })
  const chunks = blocks.map((b) => ({ documentName: b.documentName, page: hits.find((h) => h.id === b.id)!.page, content: b.content, pageLabel: b.pageLabel }))
  // Las fuentes son los bloques que recibió el modelo, en el mismo orden que sus [n]
  const sources: Source[] = blocks.map((b) => {
    const h = hits.find((x) => x.id === b.id)!
    return { chunkId: b.id, documentName: b.documentName, page: h.page, similarity: null, content: b.content, withNeighbors: b.withNeighbors, pageLabel: b.pageLabel }
  })

  const t0 = performance.now()
  try {
    const timeoutMs = Number(process.env.ASSISTANT_TIMEOUT_MS || 90000)
    // Fase 20: longitud según lo que pide la pregunta (breve por omisión; lista y más tokens si pide detalle)
    const detail = detailLevel(question)
    // Fase 21: la conversación previa solo va al modelo si la pregunta es un seguimiento; en una pregunta
    // nueva solo alargaría el mensaje (en la demo subió el tiempo de respuesta de 15–30 s a 22–54 s)
    const sq = standaloneQuery(question, history)
    const conversation = sq.mode === 'nueva' ? [] : history
    const r = await ollamaChat({ system: SYSTEM_PROMPT, user: buildUserPrompt(sq.modelQuestion, chunks, detail, conversation), timeoutMs, numPredict: NUM_PREDICT[detail], repeatPenalty: REPEAT_PENALTY })
    const llmMs = round2(r.ms)
    deps.log({
      taskType: 'chat',
      model: chatModel(),
      latencyMs: llmMs,
      success: true,
      tokensIn: r.tokensIn,
      tokensOut: r.tokensOut,
      metadata: {
        pregunta: question.slice(0, 200),
        version_prompt: PROMPT_VERSION,
        detalle: detail,
        bloques: blocks.length,
        con_vecinos: blocks.filter((b) => b.withNeighbors).length,
        caracteres_contexto: blocks.reduce((n, b) => n + b.content.length, 0),
        vecinos_ms: neighborsMs,
      },
    })
    const answer = cleanAnswer(r.content)
    // Post-procesamiento (M5 §5): si el modelo dice que no hay información, frase fija y sin fuentes
    if (!answer || isNoInfoAnswer(answer)) {
      return { ok: true, answer: NO_CONTEXT_ANSWER, llmMs, usedFallback: false, noContext: true, sources: [] }
    }
    return { ok: true, answer, llmMs, usedFallback: false, noContext: false, sources }
  } catch (err) {
    const ms = round2(performance.now() - t0)
    deps.log({ taskType: 'chat', model: chatModel(), latencyMs: ms, success: false, errorMessage: ollamaFailureMessage(err) })
    const fb = await answerFromFallback(deps, question, ms)
    if (!fb) return { ok: false, error: ollamaFailureMessage(err) }
    return { ok: true, answer: fb.answer, llmMs: null, usedFallback: true, noContext: false, sources: fb.sources }
  }
}
