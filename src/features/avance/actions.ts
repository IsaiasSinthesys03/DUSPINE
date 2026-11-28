'use server'

import { revalidatePath } from 'next/cache'
import { createClient } from '@/lib/supabase/server'
import { PermissionError, requirePermission } from '@/lib/auth/permissions'
import { dbErrorMessage, NO_DB_CONNECTION, isNetworkError } from '@/lib/network-errors'
import { EVIDENCE_BUCKET } from '@/features/evidencias/paths'
import { isProgressPhotoPath, progressCaptureSchema } from './schemas'

// Captura de avance semanal (docs/modulos/M10_AVANCE_SEMANAL.md §5). Las fotos ya se subieron
// desde el navegador; la RPC capture_progress guarda captura + fotos y actualiza el programa en una
// sola transacción (trigger apply_progress_capture). Si falla, se borran las fotos subidas.

export type CaptureResult =
  | { ok: true; captureId: string }
  | { ok: false; error: string; fieldErrors?: Record<string, string> }

export async function captureProgress(input: unknown): Promise<CaptureResult> {
  let ctx
  try {
    ctx = await requirePermission('avance.capturar')
  } catch (err) {
    if (err instanceof PermissionError) return { ok: false, error: err.message }
    throw err
  }
  const supabase = await createClient()
  const uploaded = (Array.isArray((input as { photos?: unknown })?.photos) ? (input as { photos: { path?: unknown }[] }).photos : [])
    .map((p) => p?.path)
    .filter((p): p is string => typeof p === 'string')
  const removeUploaded = async () => {
    if (uploaded.length) await supabase.storage.from(EVIDENCE_BUCKET).remove(uploaded)
  }

  const parsed = progressCaptureSchema.safeParse(input)
  if (!parsed.success) {
    await removeUploaded()
    const fieldErrors: Record<string, string> = {}
    for (const i of parsed.error.issues) fieldErrors[String(i.path[0])] ??= i.message
    return { ok: false, error: parsed.error.issues[0].message, fieldErrors }
  }
  const d = parsed.data
  if (!d.photos.every((p) => isProgressPhotoPath(p.path, ctx.organizationId, d.projectId, d.week, d.captureId))) {
    await removeUploaded()
    return { ok: false, error: 'Las fotos no corresponden a esta captura' }
  }

  const { error } = await supabase.rpc('capture_progress', {
    p_capture: d.captureId,
    p_project: d.projectId,
    p_week: d.week,
    p_actual: d.actualProgress,
    p_note: d.note ?? '',
    p_photos: d.photos.map((p) => ({ path: p.path, mime: 'image/jpeg', size: p.size, width: p.width, height: p.height, caption: p.caption ?? '' })),
  })
  if (error) {
    await removeUploaded()
    if (error.code === 'P0001') return { ok: false, error: error.message }
    if (error.code === '42501') return { ok: false, error: /^No /.test(error.message) ? error.message : 'No tienes permiso para capturar avance.' }
    return { ok: false, error: isNetworkError(error) ? NO_DB_CONNECTION : dbErrorMessage(error, 'No se pudo guardar el avance') }
  }
  revalidatePath('/dashboard')
  revalidatePath('/dashboard/avance')
  revalidatePath(`/dashboard/obras/${d.projectId}`)
  return { ok: true, captureId: d.captureId }
}
