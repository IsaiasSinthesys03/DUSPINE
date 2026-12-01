'use server'

import { revalidatePath } from 'next/cache'
import { createClient } from '@/lib/supabase/server'
import { createAdminClient } from '@/lib/supabase/admin'
import { PermissionError, requirePermission, type UserContext } from '@/lib/auth/permissions'
import { embedModel, evaluateOllamaModels, ollamaBaseUrl, ollamaHost, OllamaModelMissingError, OllamaUnavailableError } from '@/lib/ollama'
import { logUsage } from '@/features/metricas/log-usage'
import { STORAGE_BUCKET } from '@/features/carga/config'
import { chunkPages } from './chunk-text'
import { embedTexts, toPgVector } from './embed'
import { extractText, type DocumentMime } from './extract-text'
import { isInterrupted, STALE_PROCESSING_MS } from './interrupted'
import { warmUpSearch } from './warmup'

const NO_CONNECTION = 'Sin conexión con la base de datos (Supabase). Revisa el internet; el procesamiento continúa donde se quedó.'

// Procesamiento de documentos (docs/modulos/M3_PROCESAMIENTO_DOCUMENTOS.md §3).
// El cliente admin se usa solo aquí y siempre después de requirePermission('documentos.procesar'),
// filtrando por la organización del usuario. Nunca se expone al navegador.

const CHUNK_INSERT_BATCH = 50

type Admin = ReturnType<typeof createAdminClient>

function permissionError(err: unknown): string {
  if (err instanceof PermissionError) return err.message
  throw err
}

function round2(n: number) {
  return Math.round(n * 100) / 100
}

/** Ollama debe responder y tener el modelo de embeddings; si no, los documentos siguen pendientes. */
async function checkOllama(): Promise<string | null> {
  const model = embedModel()
  try {
    const res = await fetch(`${ollamaBaseUrl()}/api/tags`, { signal: AbortSignal.timeout(3000), cache: 'no-store' })
    if (!res.ok) return new OllamaUnavailableError().message
    const data = (await res.json()) as { models?: { name: string }[] }
    const status = evaluateOllamaModels((data.models ?? []).map((m) => m.name), [model])
    return status.state === 'ok' ? null : new OllamaModelMissingError(model).message
  } catch {
    return `No se pudo conectar con Ollama en ${ollamaHost()}. Ejecuta "ollama serve".`
  }
}

function revalidate() {
  revalidatePath('/dashboard/documentos')
  revalidatePath('/dashboard/carga')
}

export type ProcessOneResult =
  | { ok: true; done: true }
  | { ok: true; done: false; documento: string; status: 'listo' | 'error'; ms: number; error?: string }
  /** retryable: corte de red al hablar con Supabase; el navegador reintenta solo */
  | { ok: false; error: string; retryable?: boolean }

type DocToProcess = { id: string; file_name: string; storage_path: string; mime_type: string; project_id: string | null }

const NETWORK_ATTEMPTS = 3

/** Falla de red momentánea hacia Supabase u Ollama (no un problema del documento). */
function isTransient(message: string): boolean {
  return /fetch failed|ECONNRESET|ETIMEDOUT|ENOTFOUND|socket hang up|network/i.test(message)
}

/**
 * Procesa un documento ya reservado (status = 'procesando'). Nunca lanza.
 * Una falla de red momentánea se reintenta hasta 3 veces; los errores del documento
 * (PDF sin texto, dañado, dimensión incorrecta) no se reintentan.
 */
async function processDocument(
  admin: Admin,
  ctx: UserContext,
  doc: DocToProcess
): Promise<{ status: 'listo' | 'error'; ms: number; error?: string }> {
  let result = await processDocumentOnce(admin, ctx, doc)
  for (let attempt = 2; attempt <= NETWORK_ATTEMPTS && result.status === 'error' && isTransient(result.error ?? ''); attempt++) {
    await new Promise((r) => setTimeout(r, 1000 * attempt))
    result = await processDocumentOnce(admin, ctx, doc)
  }
  return result
}

async function processDocumentOnce(
  admin: Admin,
  ctx: UserContext,
  doc: DocToProcess
): Promise<{ status: 'listo' | 'error'; ms: number; error?: string }> {
  const t0 = performance.now()
  try {
    const { data: blob, error: dlError } = await admin.storage.from(STORAGE_BUCKET).download(doc.storage_path)
    if (dlError || !blob) throw new Error(`No se pudo descargar el archivo: ${dlError?.message ?? 'sin datos'}`)

    const pages = await extractText(new Uint8Array(await blob.arrayBuffer()), doc.mime_type as DocumentMime)
    const chunks = chunkPages(pages)
    if (chunks.length === 0) throw new Error('El documento no generó fragmentos.')
    const vectors = await embedTexts(chunks.map((c) => c.content))

    // Reprocesar no duplica: se borran los fragmentos previos del documento
    const { error: delError } = await admin
      .from('document_chunks')
      .delete()
      .eq('document_id', doc.id)
      .eq('organization_id', ctx.organizationId)
    if (delError) throw new Error(`No se pudieron borrar los fragmentos previos: ${delError.message}`)

    const rows = chunks.map((c, i) => ({
      organization_id: ctx.organizationId,
      document_id: doc.id,
      project_id: doc.project_id,
      chunk_index: c.chunkIndex,
      page_number: c.page,
      content: c.content,
      embedding: toPgVector(vectors[i]),
    }))
    for (let i = 0; i < rows.length; i += CHUNK_INSERT_BATCH) {
      const { error } = await admin.from('document_chunks').insert(rows.slice(i, i + CHUNK_INSERT_BATCH))
      if (error) throw new Error(`No se pudieron guardar los fragmentos: ${error.message}`)
    }

    const ms = round2(performance.now() - t0)
    await admin
      .from('documents')
      .update({
        status: 'listo',
        pages: pages.length,
        chunk_count: chunks.length,
        processing_ms: ms,
        processed_at: new Date().toISOString(),
        error_message: null,
      })
      .eq('id', doc.id)
      .eq('organization_id', ctx.organizationId)

    void logUsage({
      taskType: 'document_processing',
      model: embedModel(),
      latencyMs: ms,
      success: true,
      metadata: { documento: doc.file_name, paginas: pages.length, fragmentos: chunks.length },
    })
    return { status: 'listo', ms }
  } catch (err) {
    const ms = round2(performance.now() - t0)
    const message = err instanceof Error ? err.message : 'Error desconocido al procesar el documento.'
    await admin
      .from('documents')
      .update({ status: 'error', error_message: message, processing_ms: ms, chunk_count: 0, processed_at: new Date().toISOString() })
      .eq('id', doc.id)
      .eq('organization_id', ctx.organizationId)
    void logUsage({
      taskType: 'document_processing',
      model: embedModel(),
      latencyMs: ms,
      success: false,
      errorMessage: message,
      metadata: { documento: doc.file_name },
    })
    return { status: 'error', ms, error: message }
  }
}

/** Reserva el siguiente documento pendiente (por nombre) y lo procesa. */
export async function processNextPendingDocument(): Promise<ProcessOneResult> {
  let ctx: UserContext
  try {
    ctx = await requirePermission('documentos.procesar')
  } catch (err) {
    return { ok: false, error: permissionError(err) }
  }
  const ollamaError = await checkOllama()
  if (ollamaError) return { ok: false, error: ollamaError }

  const admin = createAdminClient()
  // Pendientes, o interrumpidos: en 'procesando' desde hace más de STALE_PROCESSING_MS (la petición
  // que los procesaba se cortó: espera de la laptop, reinicio del servidor, pestaña cerrada)
  const reservable = () => {
    const staleBefore = new Date(Date.now() - STALE_PROCESSING_MS).toISOString()
    return `status.eq.pendiente,and(status.eq.procesando,processing_started_at.lt.${staleBefore}),and(status.eq.procesando,processing_started_at.is.null)`
  }
  // Hasta 3 intentos por si otra pestaña reservó el mismo documento al mismo tiempo
  for (let attempt = 0; attempt < 3; attempt++) {
    const { data: next, error: nextError } = await admin
      .from('documents')
      .select('id, file_name, storage_path, mime_type, project_id')
      .eq('organization_id', ctx.organizationId)
      .or(reservable())
      .order('file_name')
      .limit(1)
      .maybeSingle()
    // Un error de la consulta NO significa que ya no haya pendientes (antes se trataba así y un corte
    // de red de unos segundos terminaba el procesamiento en silencio)
    if (nextError) return { ok: false, error: NO_CONNECTION, retryable: true }
    if (!next) {
      // Ya no hay pendientes: búsqueda de calentamiento antes de la primera pregunta (Hito 2)
      await warmUpSearch(await createClient(), ctx.organizationId)
      revalidate()
      return { ok: true, done: true }
    }
    const { data: claimed, error: claimError } = await admin
      .from('documents')
      .update({ status: 'procesando', error_message: null, processing_started_at: new Date().toISOString() })
      .eq('id', next.id)
      .or(reservable())
      .select('id')
    if (claimError) return { ok: false, error: NO_CONNECTION, retryable: true }
    if (!claimed?.length) continue

    const r = await processDocument(admin, ctx, next)
    revalidate()
    return { ok: true, done: false, documento: next.file_name, ...r }
  }
  return { ok: false, error: 'No se pudo reservar el siguiente documento. Intenta de nuevo.' }
}

/** Procesa todos los pendientes en serie. */
export async function processPendingDocuments(): Promise<
  { ok: true; procesados: number; conError: number; ms: number } | { ok: false; error: string }
> {
  const t0 = performance.now()
  let procesados = 0
  let conError = 0
  for (;;) {
    const r = await processNextPendingDocument()
    if (!r.ok) return procesados + conError > 0 ? { ok: true, procesados, conError, ms: round2(performance.now() - t0) } : r
    if (r.done) break
    if (r.status === 'listo') procesados++
    else conError++
  }
  return { ok: true, procesados, conError, ms: round2(performance.now() - t0) }
}

export async function retryDocument(documentId: string): Promise<{ ok: boolean; error?: string }> {
  let ctx: UserContext
  try {
    ctx = await requirePermission('documentos.procesar')
  } catch (err) {
    return { ok: false, error: permissionError(err) }
  }
  const ollamaError = await checkOllama()
  if (ollamaError) return { ok: false, error: ollamaError }

  const admin = createAdminClient()
  const { data: doc } = await admin
    .from('documents')
    .update({ status: 'procesando', error_message: null, processing_started_at: new Date().toISOString() })
    .eq('id', documentId)
    .eq('organization_id', ctx.organizationId)
    // También uno interrumpido (en 'procesando' desde hace más de 3 min)
    .or(
      `status.in.(error,listo,pendiente),and(status.eq.procesando,processing_started_at.lt.${new Date(Date.now() - STALE_PROCESSING_MS).toISOString()}),and(status.eq.procesando,processing_started_at.is.null)`
    )
    .select('id, file_name, storage_path, mime_type, project_id')
    .maybeSingle()
  if (!doc) return { ok: false, error: 'El documento no existe o ya se está procesando.' }

  const r = await processDocument(admin, ctx, doc)
  revalidate()
  return r.status === 'listo' ? { ok: true } : { ok: false, error: r.error }
}

// ─── Lectura ────────────────────────────────────────────────────────────────

export type DocumentRow = {
  id: string
  fileName: string
  projectCode: string | null
  pages: number | null
  chunkCount: number
  status: 'pendiente' | 'procesando' | 'listo' | 'error'
  processingMs: number | null
  errorMessage: string | null
  /** En 'procesando' desde hace más de 3 min: la petición se cortó; se vuelve a tomar al procesar. */
  interrupted: boolean
}

export async function listDocuments(filters?: { projectId?: string; status?: string }): Promise<DocumentRow[]> {
  const ctx = await requirePermission('obras.ver')
  const supabase = await createClient()
  let q = supabase
    .from('documents')
    .select('id, file_name, pages, chunk_count, status, processing_ms, error_message, processing_started_at, project:projects(code)')
    .eq('organization_id', ctx.organizationId)
    .order('file_name')
  if (filters?.projectId) q = q.eq('project_id', filters.projectId)
  if (filters?.status) q = q.eq('status', filters.status)
  const { data, error } = await q
  if (error) throw new Error(`No se pudieron leer los documentos: ${error.message}`)
  return data.map((d) => ({
    id: d.id,
    fileName: d.file_name,
    projectCode: d.project?.code ?? null,
    pages: d.pages,
    chunkCount: d.chunk_count,
    status: d.status as DocumentRow['status'],
    processingMs: d.processing_ms === null ? null : Number(d.processing_ms),
    errorMessage: d.error_message,
    interrupted: isInterrupted(d.status, d.processing_started_at),
  }))
}

export type ChunkPreview = { chunkIndex: number; pageNumber: number; preview: string }

export async function getDocumentChunks(documentId: string): Promise<ChunkPreview[]> {
  const ctx = await requirePermission('obras.ver')
  const supabase = await createClient()
  const { data, error } = await supabase
    .from('document_chunks')
    .select('chunk_index, page_number, content')
    .eq('organization_id', ctx.organizationId)
    .eq('document_id', documentId)
    .order('chunk_index')
  if (error) throw new Error(`No se pudieron leer los fragmentos: ${error.message}`)
  return data.map((c) => ({ chunkIndex: c.chunk_index, pageNumber: c.page_number, preview: c.content.slice(0, 200) }))
}
