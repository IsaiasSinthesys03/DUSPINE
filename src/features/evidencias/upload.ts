'use client'

// Subida de una foto desde el navegador (docs/modulos/M9_EVIDENCIA_FOTOS.md §2):
// validar → comprimir (sin EXIF) → subir a Storage con la sesión del usuario → registrar la fila.
// Si el registro falla, la acción del servidor borra el objeto (sin huérfanos).
import { createClient } from '@/lib/supabase/client'
import { registerIncidentPhoto } from './actions'
import { compressImage } from './compress'
import { EVIDENCE_BUCKET, incidentPhotoPath, progressPhotoPath, validateCompressed, validateImage } from './paths'

export type UploadStage = 'comprimiendo' | 'subiendo' | 'registrando'

export async function uploadIncidentPhoto(
  file: File,
  target: { orgId: string; projectId: string; incidentId: string; kind: 'problema' | 'solucion' },
  onStage?: (s: UploadStage) => void
): Promise<{ ok: true } | { ok: false; error: string }> {
  const check = validateImage({ type: file.type, size: file.size })
  if (!check.ok) return check

  onStage?.('comprimiendo')
  let compressed: { blob: Blob; width: number; height: number }
  try {
    compressed = await compressImage(file)
  } catch {
    return { ok: false, error: 'No se pudo leer la foto. Intenta con otra.' }
  }
  const size = validateCompressed(compressed.blob.size)
  if (!size.ok) return size

  onStage?.('subiendo')
  const path = incidentPhotoPath(target.orgId, target.projectId, target.incidentId, crypto.randomUUID())
  const supabase = createClient()
  const { error } = await supabase.storage
    .from(EVIDENCE_BUCKET)
    .upload(path, compressed.blob, { contentType: 'image/jpeg', upsert: false })
  if (error) {
    return { ok: false, error: /row-level security|unauthorized|403/i.test(error.message) ? 'No tienes permiso para subir fotos a esta incidencia' : `No se pudo subir la foto: ${error.message}` }
  }

  onStage?.('registrando')
  try {
    return await registerIncidentPhoto({
      incidentId: target.incidentId,
      kind: target.kind,
      path,
      size: compressed.blob.size,
      width: compressed.width,
      height: compressed.height,
    })
  } catch {
    // Se cortó la conexión con el servidor: se intenta borrar lo subido desde el navegador
    await supabase.storage.from(EVIDENCE_BUCKET).remove([path])
    return { ok: false, error: 'Se interrumpió la conexión. Intenta de nuevo.' }
  }
}

/**
 * Foto de avance: valida, comprime (sin EXIF) y sube a {org}/{obra}/avance/{semana}/{captura}/.
 * No registra la fila: la RPC capture_progress registra captura y fotos juntas.
 */
export async function uploadProgressPhoto(
  file: File,
  target: { orgId: string; projectId: string; week: number; captureId: string },
  onStage?: (s: UploadStage) => void
): Promise<{ ok: true; path: string; size: number; width: number; height: number } | { ok: false; error: string }> {
  const check = validateImage({ type: file.type, size: file.size })
  if (!check.ok) return check
  onStage?.('comprimiendo')
  let compressed: { blob: Blob; width: number; height: number }
  try {
    compressed = await compressImage(file)
  } catch {
    return { ok: false, error: 'No se pudo leer la foto. Intenta con otra.' }
  }
  const size = validateCompressed(compressed.blob.size)
  if (!size.ok) return size
  onStage?.('subiendo')
  const path = progressPhotoPath(target.orgId, target.projectId, target.week, target.captureId, crypto.randomUUID())
  const { error } = await createClient()
    .storage.from(EVIDENCE_BUCKET)
    .upload(path, compressed.blob, { contentType: 'image/jpeg', upsert: false })
  if (error) {
    return { ok: false, error: /row-level security|unauthorized|403/i.test(error.message) ? 'No tienes permiso para subir fotos de avance' : `No se pudo subir la foto: ${error.message}` }
  }
  return { ok: true, path, size: compressed.blob.size, width: compressed.width, height: compressed.height }
}

/** Borra fotos ya subidas (cuando la captura no se pudo guardar). */
export async function removeUploaded(paths: string[]): Promise<void> {
  if (paths.length) await createClient().storage.from(EVIDENCE_BUCKET).remove(paths)
}
