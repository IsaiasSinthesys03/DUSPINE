// Rutas y validación de fotos de evidencia (docs/modulos/M9_EVIDENCIA_FOTOS.md §2). Funciones puras.

export const EVIDENCE_BUCKET = 'evidencias'
export const ALLOWED_TYPES = ['image/jpeg', 'image/png', 'image/webp'] as const
export const MAX_ORIGINAL_BYTES = 25 * 1024 * 1024 // antes de comprimir
export const MAX_STORED_BYTES = 5 * 1024 * 1024 // después de comprimir (límite del bucket)
export const MAX_PHOTOS = 5
export const PRIVACY_NOTICE = 'No fotografíes rostros ni personas.'
export const SIGNED_URL_SECONDS = 600

const UUID = /^[0-9a-f-]{36}$/i

export function incidentPhotoPath(org: string, project: string, incident: string, id: string): string {
  for (const v of [org, project, incident, id]) if (!UUID.test(v)) throw new Error('Identificador no válido')
  return `${org}/${project}/incidencias/${incident}/${id}.jpg`
}

export function progressPhotoPath(org: string, project: string, week: number, capture: string, id: string): string {
  for (const v of [org, project, capture, id]) if (!UUID.test(v)) throw new Error('Identificador no válido')
  if (!Number.isInteger(week) || week < 1 || week > 52) throw new Error('Semana no válida')
  return `${org}/${project}/avance/${week}/${capture}/${id}.jpg`
}

/** Valida el archivo original que eligió el usuario (antes de comprimir). */
export function validateImage(meta: { type: string; size: number }): { ok: true } | { ok: false; error: string } {
  if (!(ALLOWED_TYPES as readonly string[]).includes(meta.type)) {
    return { ok: false, error: 'Formato no permitido. Usa JPG, PNG o WEBP' }
  }
  if (meta.size <= 0) return { ok: false, error: 'El archivo está vacío' }
  if (meta.size > MAX_ORIGINAL_BYTES) return { ok: false, error: 'La foto supera 25 MB' }
  return { ok: true }
}

/** Valida el archivo ya comprimido. */
export function validateCompressed(size: number): { ok: true } | { ok: false; error: string } {
  return size > MAX_STORED_BYTES ? { ok: false, error: 'La foto supera 5 MB aun comprimida' } : { ok: true }
}

/** ¿La ruta pertenece a la incidencia indicada? (el servidor no confía en la ruta que envía el cliente) */
export function isIncidentPhotoPath(path: string, org: string, project: string, incident: string): boolean {
  return new RegExp(`^${org}/${project}/incidencias/${incident}/[0-9a-f-]{36}\\.jpg$`, 'i').test(path)
}
