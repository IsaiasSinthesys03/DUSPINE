'use server'

import { revalidatePath } from 'next/cache'
import { createClient } from '@/lib/supabase/server'
import { PermissionError, requirePermission } from '@/lib/auth/permissions'
import { PERMISSION_DENIED_MESSAGE } from '@/lib/auth/capabilities'
import { EVIDENCE_BUCKET, isIncidentPhotoPath, MAX_STORED_BYTES } from './paths'

// Registro y borrado de fotos de incidencias (docs/modulos/M9_EVIDENCIA_FOTOS.md §4).
// La foto ya se subió desde el navegador con la sesión del usuario (la RLS de storage.objects
// valida carpeta y permiso). Aquí se registra la fila; si el registro falla, se borra el objeto
// para no dejar archivos huérfanos.

export type PhotoResult = { ok: true; id: string } | { ok: false; error: string }

const isGuid = (s: unknown): s is string => typeof s === 'string' && /^[0-9a-f-]{36}$/i.test(s)

function dbError(err: { code?: string; message: string }): string {
  if (err.code === 'P0001') return err.message // límites y rutas de los triggers, en español
  if (err.code === '42501') return /^No /.test(err.message) ? err.message : PERMISSION_DENIED_MESSAGE
  if (err.code === '23505') return 'Esa foto ya está registrada'
  return `No se pudo registrar la foto: ${err.message}`
}

export async function registerIncidentPhoto(input: {
  incidentId: string
  kind: 'problema' | 'solucion'
  path: string
  size: number
  width: number
  height: number
}): Promise<PhotoResult> {
  let ctx
  try {
    ctx = await requirePermission('obras.ver')
  } catch (err) {
    if (err instanceof PermissionError) return { ok: false, error: err.message }
    throw err
  }
  const supabase = await createClient()
  const removeUploaded = async () => {
    if (typeof input?.path === 'string') await supabase.storage.from(EVIDENCE_BUCKET).remove([input.path])
  }

  const valid =
    input &&
    isGuid(input.incidentId) &&
    (input.kind === 'problema' || input.kind === 'solucion') &&
    Number.isInteger(input.size) &&
    input.size > 0 &&
    input.size <= MAX_STORED_BYTES &&
    Number.isInteger(input.width) &&
    Number.isInteger(input.height)
  if (!valid) {
    await removeUploaded()
    return { ok: false, error: 'Datos de la foto no válidos' }
  }

  const { data: inc } = await supabase.from('incidents').select('id, project_id').eq('id', input.incidentId).maybeSingle()
  if (!inc || !isIncidentPhotoPath(input.path, ctx.organizationId, inc.project_id, inc.id)) {
    await removeUploaded()
    return { ok: false, error: 'La foto no corresponde a esta incidencia' }
  }

  const { data, error } = await supabase
    .from('incident_photos')
    .insert({
      organization_id: ctx.organizationId,
      incident_id: inc.id,
      kind: input.kind,
      storage_path: input.path,
      mime_type: 'image/jpeg',
      size_bytes: input.size,
      width: input.width,
      height: input.height,
      uploaded_by: ctx.userId,
    })
    .select('id')
    .single()
  if (error) {
    await removeUploaded()
    return { ok: false, error: dbError(error) }
  }
  revalidatePath(`/dashboard/incidencias/${inc.id}`)
  return { ok: true, id: data.id }
}

export async function deleteIncidentPhoto(photoId: string): Promise<{ ok: true } | { ok: false; error: string }> {
  try {
    await requirePermission('obras.ver')
  } catch (err) {
    if (err instanceof PermissionError) return { ok: false, error: err.message }
    throw err
  }
  if (!isGuid(photoId)) return { ok: false, error: 'Foto no válida' }
  const supabase = await createClient()
  // La RLS de incident_photos decide quién borra: quien la subió mientras la incidencia esté abierta, o quien gestiona
  const { data, error } = await supabase.from('incident_photos').delete().eq('id', photoId).select('storage_path, incident_id')
  if (error) return { ok: false, error: dbError(error) }
  if (!data?.length) return { ok: false, error: PERMISSION_DENIED_MESSAGE }
  await supabase.storage.from(EVIDENCE_BUCKET).remove([data[0].storage_path])
  revalidatePath(`/dashboard/incidencias/${data[0].incident_id}`)
  return { ok: true }
}
