import 'server-only'
import { createClient } from '@/lib/supabase/server'
import { EVIDENCE_BUCKET, SIGNED_URL_SECONDS } from './paths'

export type PhotoView = {
  id: string
  kind: 'problema' | 'solucion'
  url: string | null // URL firmada de 10 min; null si Storage la negó
  uploadedBy: string
  uploadedById: string
  createdAt: string
}

/**
 * Fotos de una incidencia con URLs firmadas. Se firman con la sesión del usuario: la RLS de
 * storage.objects (evid_select) niega la URL si el usuario no puede ver la incidencia.
 */
export async function listIncidentPhotos(incidentId: string, names: Record<string, string>): Promise<PhotoView[]> {
  const supabase = await createClient()
  const { data, error } = await supabase
    .from('incident_photos')
    .select('id, kind, storage_path, uploaded_by, created_at')
    .eq('incident_id', incidentId)
    .order('created_at')
  if (error) throw new Error(`No se pudieron leer las fotos: ${error.message}`)
  if (data.length === 0) return []

  const { data: signed } = await supabase.storage
    .from(EVIDENCE_BUCKET)
    .createSignedUrls(data.map((p) => p.storage_path), SIGNED_URL_SECONDS)
  const urlByPath = new Map((signed ?? []).map((s) => [s.path, s.error ? null : s.signedUrl]))

  return data.map((p) => ({
    id: p.id,
    kind: p.kind as PhotoView['kind'],
    url: urlByPath.get(p.storage_path) ?? null,
    uploadedBy: names[p.uploaded_by] ?? 'Usuario',
    uploadedById: p.uploaded_by,
    createdAt: p.created_at,
  }))
}
