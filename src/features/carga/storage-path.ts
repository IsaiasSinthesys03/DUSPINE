// Ruta en Storage de un documento: {organization_id}/{code}/{nombre}.
// Supabase Storage no acepta acentos ni algunos símbolos en la llave, así que la ruta usa
// una versión ASCII del nombre; documents.file_name conserva el nombre original con acentos.

export function normalizeFileName(name: string): string {
  return name.replace(/\s+/g, ' ').trim()
}

export function storageSafeName(name: string): string {
  return normalizeFileName(name)
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '') // quita diacríticos (ó → o, ñ → n)
    .replace(/[^A-Za-z0-9._-]+/g, '_')
}

export function documentStoragePath(organizationId: string, code: string, fileName: string): string {
  return `${organizationId}/${code}/${storageSafeName(fileName)}`
}

export function detectProjectCode(fileName: string, validCodes: string[]): string | null {
  const m = /^Obra([A-Za-z0-9]+)_/.exec(fileName)
  if (!m) return null
  const code = m[1].toUpperCase()
  return validCodes.includes(code) ? code : null
}

const ALLOWED: Record<string, string> = { pdf: 'application/pdf', txt: 'text/plain' }

/** Devuelve el tipo MIME a guardar o el motivo del rechazo. */
export function validateDocumentFile(
  name: string,
  mimeType: string,
  size: number,
  limits: { maxBytes: number; maxNameLength: number }
): { ok: true; mimeType: string } | { ok: false; motivo: string } {
  const ext = name.includes('.') ? name.split('.').pop()!.toLowerCase() : ''
  const expected = ALLOWED[ext]
  if (!expected) return { ok: false, motivo: 'Formato no permitido. Solo .pdf y .txt' }
  // Algunos navegadores no envían el tipo; si lo envían, debe coincidir con la extensión
  const type = mimeType.split(';')[0].trim().toLowerCase()
  if (type && type !== 'application/octet-stream' && type !== expected) {
    return { ok: false, motivo: 'Formato no permitido. Solo .pdf y .txt' }
  }
  if (size === 0) return { ok: false, motivo: 'El archivo está vacío' }
  if (size > limits.maxBytes) return { ok: false, motivo: 'El archivo supera 10 MB' }
  if (name.length > limits.maxNameLength) {
    return { ok: false, motivo: `El nombre supera ${limits.maxNameLength} caracteres` }
  }
  return { ok: true, mimeType: expected }
}
