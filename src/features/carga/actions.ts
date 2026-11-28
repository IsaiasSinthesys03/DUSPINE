'use server'

import { revalidatePath } from 'next/cache'
import { createClient } from '@/lib/supabase/server'
import { dbErrorMessage } from '@/lib/network-errors'
import { createAdminClient } from '@/lib/supabase/admin'
import { PermissionError, requirePermission, type UserContext } from '@/lib/auth/permissions'
import {
  MAX_CSV_BYTES,
  MAX_DOC_BYTES,
  MAX_DOC_NAME_LENGTH,
  MAX_DOCS_PER_UPLOAD,
  META_DOCUMENTOS,
  META_INCIDENCIAS,
  META_SEMANAS,
  STORAGE_BUCKET,
  EVIDENCE_BUCKET,
  UPSERT_BATCH_SIZE,
} from './config'
import {
  countErrorRows,
  parseIncidentsCsv,
  parseScheduleCsv,
  previewRows,
  type CsvKind,
  type ParseResult,
  type RowError,
} from './parse-csv'
import { assignFolios } from './folios'
import { preserveCaptured } from './preserve-captured'
import { rejectPanelConflicts } from './panel-conflicts'
import {
  detectProjectCode,
  documentStoragePath,
  normalizeFileName,
  validateDocumentFile,
} from './storage-path'

type Supabase = Awaited<ReturnType<typeof createClient>>

function permissionMessage(err: unknown): string {
  if (err instanceof PermissionError) return err.message
  throw err
}

async function projectMap(supabase: Supabase, organizationId: string) {
  const { data, error } = await supabase
    .from('projects')
    .select('id, code')
    .eq('organization_id', organizationId)
    .eq('is_active', true)
  if (error) throw new Error(dbErrorMessage(error, 'No se pudieron leer las obras'))
  return new Map(data.map((p) => [p.code.toUpperCase(), p.id]))
}

function parse(kind: CsvKind, text: string, codes: string[]): ParseResult<unknown> {
  return kind === 'programa' ? parseScheduleCsv(text, codes) : parseIncidentsCsv(text, codes)
}

function revalidate() {
  revalidatePath('/dashboard')
  revalidatePath('/dashboard/carga')
  revalidatePath('/dashboard/documentos')
}

// ─── Vista previa ───────────────────────────────────────────────────────────

export type PreviewResult = ParseResult<unknown> & { muestra: Record<string, string>[]; filasConError: number }

export async function previewCsv(kind: CsvKind, text: string): Promise<PreviewResult> {
  const empty = { total: 0, validas: [], errores: [], muestra: [], filasConError: 0 }
  let ctx: UserContext
  try {
    ctx = await requirePermission('datos.cargar')
  } catch (err) {
    return { ...empty, errorArchivo: permissionMessage(err) }
  }
  if (text.length > MAX_CSV_BYTES) return { ...empty, errorArchivo: 'El archivo supera 2 MB' }

  const supabase = await createClient()
  const { projects, existing } = await loadImportContext(supabase, ctx.organizationId, kind)
  const codes = [...projects.keys()]
  const result =
    kind === 'incidencias' ? withPanelConflicts(projects, parseIncidentsCsv(text, codes), existing!) : parse(kind, text, codes)
  return {
    ...result,
    validas: [], // la vista previa solo necesita los totales
    muestra: result.errorArchivo ? [] : previewRows(text, kind, 10),
    filasConError: countErrorRows(result.errores),
  }
}

// ─── Importación ────────────────────────────────────────────────────────────

export type ImportResult =
  | { ok: true; total: number; cargadas: number; errores: RowError[]; filasConError: number; conservadas: number; ms: number }
  | { ok: false; error: string }

type ExistingIncident = { project_id: string; occurred_on: string; title: string; folio: number; source: string }
type CapturedWeek = { projectId: string; week: number; actual: number | null }

/**
 * Lo que la carga necesita leer, en una sola ida y vuelta en paralelo (RNF-03: CSV de 50 filas en
 * menos de 3 s, aun con red lenta): las obras y, según el archivo, las incidencias existentes (para
 * folios y choques con el panel) o las semanas capturadas en el panel (para conservarlas).
 */
async function loadImportContext(supabase: Supabase, organizationId: string, kind: CsvKind) {
  const [projects, extra] = await Promise.all([
    projectMap(supabase, organizationId),
    kind === 'incidencias'
      ? supabase.from('incidents').select('project_id, occurred_on, title, folio, source').eq('organization_id', organizationId)
      : supabase.from('project_schedule').select('project_id, week, actual_progress').eq('organization_id', organizationId).eq('actual_source', 'panel'),
  ])
  if (extra.error) throw new Error(dbErrorMessage(extra.error, 'No se pudieron leer los datos actuales'))
  if (kind === 'incidencias') {
    const rows = extra.data as unknown as (Omit<ExistingIncident, 'folio'> & { folio: number | null })[]
    // folio nunca es nulo en la base (trigger + check); el tipo generado lo marca opcional
    return { projects, existing: rows.map((r) => ({ ...r, folio: r.folio ?? 0 })) as ExistingIncident[], captured: null }
  }
  const rows = extra.data as unknown as { project_id: string; week: number; actual_progress: number | null }[]
  return {
    projects,
    existing: null,
    captured: rows.map((c) => ({ projectId: c.project_id, week: c.week, actual: c.actual_progress === null ? null : Number(c.actual_progress) })) as CapturedWeek[],
  }
}

export async function importCsv(kind: CsvKind, text: string, fileName: string): Promise<ImportResult> {
  const t0 = performance.now()
  let ctx: UserContext
  try {
    ctx = await requirePermission('datos.cargar')
  } catch (err) {
    return { ok: false, error: permissionMessage(err) }
  }
  if (kind !== 'programa' && kind !== 'incidencias') return { ok: false, error: 'Tipo de archivo no válido' }
  if (text.length > MAX_CSV_BYTES) return { ok: false, error: 'El archivo supera 2 MB' }

  const supabase = await createClient()
  let context: Awaited<ReturnType<typeof loadImportContext>>
  try {
    context = await loadImportContext(supabase, ctx.organizationId, kind)
  } catch (err) {
    return { ok: false, error: err instanceof Error ? err.message : 'No se pudieron leer los datos actuales' }
  }
  const { projects } = context

  // Se valida otra vez en el servidor: no se confía en la vista previa
  const codes = [...projects.keys()]
  const incidents = kind === 'incidencias' ? withPanelConflicts(projects, parseIncidentsCsv(text, codes), context.existing!) : null
  const result = incidents ?? parse(kind, text, codes)
  if (result.errorArchivo) return { ok: false, error: result.errorArchivo }

  let conservadas = 0
  if (kind === 'programa') {
    const saved = await saveSchedule(supabase, ctx, projects, parseScheduleCsv(text, codes).validas, context.captured!)
    if (typeof saved === 'string') return { ok: false, error: saved }
    conservadas = saved.preserved
  } else {
    const saveError = await saveIncidents(supabase, ctx, projects, incidents!.validas, context.existing!)
    if (saveError) return { ok: false, error: saveError }
  }

  const filasConError = countErrorRows(result.errores)
  const { error: batchError } = await supabase.from('import_batches').insert({
    organization_id: ctx.organizationId,
    kind,
    file_name: fileName.slice(0, 255),
    total_rows: result.total,
    ok_rows: result.validas.length,
    error_rows: filasConError,
    errors: result.errores,
    created_by: ctx.userId,
  })
  if (batchError) return { ok: false, error: dbErrorMessage(batchError, 'Se guardaron los datos pero no el historial') }

  revalidate()
  return {
    ok: true,
    total: result.total,
    cargadas: result.validas.length,
    errores: result.errores,
    filasConError,
    conservadas,
    ms: Math.round((performance.now() - t0) * 100) / 100,
  }
}

async function saveSchedule(
  supabase: Supabase,
  ctx: UserContext,
  projects: Map<string, string>,
  rows: ReturnType<typeof parseScheduleCsv>['validas'],
  captured: CapturedWeek[]
): Promise<string | { preserved: number }> {
  const now = new Date().toISOString()
  // Semanas capturadas en el panel: conservan su avance real (también lo garantiza guard_schedule_update)
  const { rows: records, preserved } = preserveCaptured(
    rows.map((r) => ({
      organization_id: ctx.organizationId,
      project_id: projects.get(r.code)!,
      week: r.week,
      week_start: r.weekStart,
      planned_progress: r.plannedProgress,
      actual_progress: r.actualProgress,
      actual_source: 'csv' as 'csv' | 'panel',
      updated_at: now,
    })),
    captured
  )
  for (let i = 0; i < records.length; i += UPSERT_BATCH_SIZE) {
    const { error } = await supabase
      .from('project_schedule')
      .upsert(records.slice(i, i + UPSERT_BATCH_SIZE), { onConflict: 'project_id,week' })
    if (error) return dbErrorMessage(error, 'No se pudo guardar el programa')
  }
  return { preserved }
}

/**
 * Quita de las filas válidas las que coinciden con una incidencia registrada en el panel
 * (misma obra, fecha y título) y las agrega como error. Así el CSV nunca convierte una
 * incidencia del panel en una del CSV.
 */
function withPanelConflicts(
  projects: Map<string, string>,
  parsed: ReturnType<typeof parseIncidentsCsv>,
  existing: ExistingIncident[]
): ReturnType<typeof parseIncidentsCsv> {
  if (parsed.errorArchivo || parsed.validas.length === 0) return parsed
  const codeById = new Map([...projects].map(([code, id]) => [id, code]))
  const { validas, errores } = rejectPanelConflicts(
    parsed.validas,
    existing
      .filter((p) => p.source === 'panel')
      .map((p) => ({
        projectId: p.project_id,
        occurredOn: p.occurred_on,
        title: p.title,
        label: `${codeById.get(p.project_id) ?? '?'}-${p.folio}`,
      })),
    projects
  )
  return { ...parsed, validas, errores: [...parsed.errores, ...errores].sort((a, b) => a.fila - b.fila) }
}

async function saveIncidents(
  supabase: Supabase,
  ctx: UserContext,
  projects: Map<string, string>,
  rows: ReturnType<typeof parseIncidentsCsv>['validas'],
  existing: ExistingIncident[]
): Promise<string | null> {
  // Folio por obra: las incidencias existentes conservan el suyo; las nuevas toman el siguiente
  // número después del máximo de la obra, en orden de fecha
  const withFolio = assignFolios(
    rows.map((r) => ({ ...r, projectId: projects.get(r.code)! })),
    existing
  )
  const records = withFolio.map((r) => ({
    project_id: r.projectId,
    folio: r.folio,
    occurred_on: r.occurredOn,
    category: r.category,
    priority: r.priority,
    status: r.status,
    title: r.title,
    description: r.description,
    estimated_cost: r.estimatedCost,
  }))
  // El upsert va por la función import_incidents_csv: con los costos protegidos por columna
  // (migración 001000) un INSERT ... ON CONFLICT DO UPDATE directo no tiene permiso (migración 001100)
  void ctx
  for (let i = 0; i < records.length; i += UPSERT_BATCH_SIZE) {
    const { error: upsertError } = await supabase.rpc('import_incidents_csv', { p_rows: records.slice(i, i + UPSERT_BATCH_SIZE) })
    if (upsertError) return dbErrorMessage(upsertError, 'No se pudieron guardar las incidencias')
  }
  return null
}
// ─── Documentos ─────────────────────────────────────────────────────────────

export type UploadResult =
  | { ok: true; subidos: number; rechazados: { archivo: string; motivo: string }[] }
  | { ok: false; error: string }

export async function uploadDocuments(formData: FormData): Promise<UploadResult> {
  let ctx: UserContext
  try {
    ctx = await requirePermission('datos.cargar')
  } catch (err) {
    return { ok: false, error: permissionMessage(err) }
  }

  const files = formData.getAll('archivos').filter((f): f is File => f instanceof File)
  if (files.length === 0) return { ok: false, error: 'No se recibió ningún archivo' }
  if (files.length > MAX_DOCS_PER_UPLOAD) {
    return { ok: false, error: `Máximo ${MAX_DOCS_PER_UPLOAD} archivos por vez` }
  }

  const supabase = await createClient()
  // El reemplazo de un documento existente borra su objeto y su fila; los residentes no tienen
  // permiso de borrado (RLS), así que se usa el cliente admin, ya verificado datos.cargar
  // y siempre filtrando por la organización del usuario.
  const admin = createAdminClient()
  const projects = await projectMap(supabase, ctx.organizationId)
  const codes = [...projects.keys()]

  const rechazados: { archivo: string; motivo: string }[] = []
  const seen = new Set<string>()
  let subidos = 0

  for (const [i, file] of files.entries()) {
    const fileName = normalizeFileName(file.name)
    const reject = (motivo: string) => rechazados.push({ archivo: fileName, motivo })

    const check = validateDocumentFile(fileName, file.type, file.size, {
      maxBytes: MAX_DOC_BYTES,
      maxNameLength: MAX_DOC_NAME_LENGTH,
    })
    if (!check.ok) {
      reject(check.motivo)
      continue
    }
    if (seen.has(fileName)) {
      reject('Archivo repetido en esta carga')
      continue
    }
    seen.add(fileName)

    const chosen = String(formData.get(`obra_${i}`) ?? '').toUpperCase()
    const code = codes.includes(chosen) ? chosen : detectProjectCode(fileName, codes)
    if (!code) {
      reject('Elige la obra del documento')
      continue
    }
    const path = documentStoragePath(ctx.organizationId, code, fileName)

    // Reemplazo: si ya existe un documento con ese nombre, se borran su objeto y su fila
    // (sus fragmentos se borran en cascada)
    const { data: previous } = await admin
      .from('documents')
      .select('id, storage_path')
      .eq('organization_id', ctx.organizationId)
      .eq('file_name', fileName)
      .maybeSingle()
    if (previous) {
      await admin.storage.from(STORAGE_BUCKET).remove([previous.storage_path])
      await admin.from('documents').delete().eq('id', previous.id).eq('organization_id', ctx.organizationId)
    }
    // Un objeto huérfano en la misma ruta impediría la subida (no hay política de actualización)
    await admin.storage.from(STORAGE_BUCKET).remove([path])

    const { error: uploadError } = await supabase.storage
      .from(STORAGE_BUCKET)
      .upload(path, file, { contentType: check.mimeType, upsert: true })
    if (uploadError) {
      reject(dbErrorMessage(uploadError, 'No se pudo subir'))
      continue
    }

    const { error: insertError } = await supabase.from('documents').insert({
      organization_id: ctx.organizationId,
      project_id: projects.get(code)!,
      file_name: fileName,
      storage_path: path,
      mime_type: check.mimeType,
      size_bytes: file.size,
      status: 'pendiente',
      uploaded_by: ctx.userId,
    })
    if (insertError) {
      await admin.storage.from(STORAGE_BUCKET).remove([path])
      reject(dbErrorMessage(insertError, 'No se pudo registrar'))
      continue
    }
    subidos++
  }

  await supabase.from('import_batches').insert({
    organization_id: ctx.organizationId,
    kind: 'documentos',
    file_name: files.length === 1 ? normalizeFileName(files[0].name) : `${files.length} archivos`,
    total_rows: files.length,
    ok_rows: subidos,
    error_rows: rechazados.length,
    errors: rechazados.map((r, i) => ({ fila: i + 1, columna: r.archivo, motivo: r.motivo })),
    created_by: ctx.userId,
  })

  revalidate()
  return { ok: true, subidos, rechazados }
}

// ─── Resumen e historial ────────────────────────────────────────────────────

export type HitoUnoSummary = {
  semanas: number
  incidencias: number
  documentos: number
  documentosListos: number
  errores: number
  cumple: boolean
  pendientes: string[]
  metas: { semanas: number; incidencias: number; documentos: number }
}

export async function getHitoUnoSummary(): Promise<HitoUnoSummary> {
  const ctx = await requirePermission('obras.ver')
  const supabase = await createClient()
  const org = ctx.organizationId

  const count = async (table: 'project_schedule' | 'documents') => {
    const { count: n } = await supabase
      .from(table)
      .select('id', { count: 'exact', head: true })
      .eq('organization_id', org)
    return n ?? 0
  }
  // El Hito 1 cuenta solo las incidencias cargadas por CSV; las del panel no entran en "50 de 50"
  const countCsvIncidents = async () => {
    const { count: n } = await supabase
      .from('incidents')
      .select('id', { count: 'exact', head: true })
      .eq('organization_id', org)
      .eq('source', 'csv')
    return n ?? 0
  }
  const countReady = async () => {
    const { count: n } = await supabase
      .from('documents')
      .select('id', { count: 'exact', head: true })
      .eq('organization_id', org)
      .eq('status', 'listo')
    return n ?? 0
  }

  const [semanas, incidencias, documentos, documentosListos, batches] = await Promise.all([
    count('project_schedule'),
    countCsvIncidents(),
    count('documents'),
    countReady(),
    supabase
      .from('import_batches')
      .select('kind, error_rows, created_at')
      .eq('organization_id', org)
      .order('created_at', { ascending: false })
      .limit(100),
  ])

  // Errores = suma de error_rows del último lote de cada tipo
  const latest = new Map<string, number>()
  for (const b of batches.data ?? []) if (!latest.has(b.kind)) latest.set(b.kind, b.error_rows)
  const errores = [...latest.values()].reduce((a, b) => a + b, 0)

  const pendientes: string[] = []
  const compare = (n: number, meta: number, label: string) => {
    if (n < meta) pendientes.push(`Faltan ${meta - n} ${label}`)
    if (n > meta) pendientes.push(`Hay ${n - meta} ${label} de más (meta: ${meta})`)
  }
  compare(semanas, META_SEMANAS, 'semanas de programa')
  compare(incidencias, META_INCIDENCIAS, 'incidencias')
  compare(documentos, META_DOCUMENTOS, 'documentos')
  if (documentos > 0 && documentosListos < documentos) {
    pendientes.push(`Faltan ${documentos - documentosListos} documentos por procesar`)
  }
  if (errores > 0) pendientes.push(`Los últimos lotes tienen ${errores} errores`)

  return {
    semanas,
    incidencias,
    documentos,
    documentosListos,
    errores,
    cumple: pendientes.length === 0,
    pendientes,
    metas: { semanas: META_SEMANAS, incidencias: META_INCIDENCIAS, documentos: META_DOCUMENTOS },
  }
}

export type ImportBatch = {
  id: string
  createdAt: string
  kind: 'programa' | 'incidencias' | 'documentos'
  fileName: string
  totalRows: number
  okRows: number
  errorRows: number
  errors: RowError[]
  userName: string
}

export async function listImportBatches(): Promise<ImportBatch[]> {
  const ctx = await requirePermission('obras.ver')
  const supabase = await createClient()
  const { data, error } = await supabase
    .from('import_batches')
    .select('id, created_at, kind, file_name, total_rows, ok_rows, error_rows, errors, user:users(full_name)')
    .eq('organization_id', ctx.organizationId)
    .order('created_at', { ascending: false })
    .limit(20)
  if (error) throw new Error(dbErrorMessage(error, 'No se pudo leer el historial'))
  return data.map((b) => ({
    id: b.id,
    createdAt: b.created_at,
    kind: b.kind as ImportBatch['kind'],
    fileName: b.file_name,
    totalRows: b.total_rows,
    okRows: b.ok_rows,
    errorRows: b.error_rows,
    errors: Array.isArray(b.errors) ? (b.errors as RowError[]) : [],
    userName: b.user?.full_name ?? '',
  }))
}

// ─── Reinicio ───────────────────────────────────────────────────────────────

export async function resetDemoData(confirmacion: string): Promise<{ ok: boolean; error?: string }> {
  let ctx: UserContext
  try {
    ctx = await requirePermission('datos.eliminar')
  } catch (err) {
    return { ok: false, error: permissionMessage(err) }
  }
  if (confirmacion !== 'REINICIAR') return { ok: false, error: 'Escribe REINICIAR para confirmar' }

  // ai_usage_logs y Storage no tienen política de borrado para usuarios: se usa el cliente admin
  // solo después de verificar datos.eliminar, y siempre filtrando por la organización del usuario
  const admin = createAdminClient()
  const org = ctx.organizationId

  // Objetos de Storage de la organización: documentos ({org}/{code}/{archivo}) y evidencias
  // ({org}/{obra}/incidencias/… y {org}/{obra}/avance/…, en varios niveles)
  for (const bucket of [STORAGE_BUCKET, EVIDENCE_BUCKET]) {
    const paths = await listAllObjects(admin, bucket, org)
    for (let i = 0; i < paths.length; i += 100) {
      const { error } = await admin.storage.from(bucket).remove(paths.slice(i, i + 100))
      if (error) return { ok: false, error: `No se pudieron borrar los archivos de ${bucket}: ${error.message}` }
    }
  }

  // Orden: primero lo que depende de otras tablas. Borrar incidents elimina en cascada
  // incident_events, incident_comments e incident_photos; progress_captures, progress_photos.
  // Se conservan obras, usuarios, roles y project_members.
  for (const table of [
    'notifications',
    'progress_captures',
    'documents',
    'incidents',
    'project_schedule',
    'import_batches',
    'ai_usage_logs',
  ] as const) {
    const { error } = await admin.from(table).delete().eq('organization_id', org)
    if (error) return { ok: false, error: `No se pudo borrar ${table}: ${error.message}` }
  }

  // Verificación: el reinicio debe dejar la demo vacía; si algo quedó, se dice en lugar de fallar en silencio
  const leftovers = await Promise.all(
    (['documents', 'incidents', 'project_schedule'] as const).map(async (table) => {
      const { count } = await admin.from(table).select('id', { count: 'exact', head: true }).eq('organization_id', org)
      return [table, count ?? 0] as const
    })
  )
  const remaining = leftovers.filter(([, n]) => n > 0)
  if (remaining.length) {
    return { ok: false, error: `El reinicio no borró todo: quedan ${remaining.map(([t, n]) => `${n} en ${t}`).join(', ')}. Presiona otra vez "Reiniciar".` }
  }
  revalidate()
  return { ok: true }
}

/** Lista recursivamente todos los objetos bajo un prefijo (las carpetas vienen con id null). */
async function listAllObjects(admin: ReturnType<typeof createAdminClient>, bucket: string, prefix: string): Promise<string[]> {
  const out: string[] = []
  for (let offset = 0; ; offset += 1000) {
    const { data, error } = await admin.storage.from(bucket).list(prefix, { limit: 1000, offset })
    if (error || !data) break
    for (const item of data) {
      const path = `${prefix}/${item.name}`
      if (item.id === null) out.push(...(await listAllObjects(admin, bucket, path)))
      else out.push(path)
    }
    if (data.length < 1000) break
  }
  return out
}
