import 'server-only'
import { createClient } from '@/lib/supabase/server'

// Lectura de obras de la organización del usuario (RLS filtra por organization_id).
// Las columnas se ajustan en la fase 2, al regenerar los tipos.

export async function listProjects() {
  const supabase = await createClient()
  const { data, error } = await supabase
    .from('projects')
    .select('*')
    .eq('is_active', true)
    .order('name', { ascending: true })

  if (error) return { data: null, error: error.message }
  return { data, error: null }
}

export async function getProject(projectId: string) {
  const supabase = await createClient()
  const { data, error } = await supabase
    .from('projects')
    .select('*')
    .eq('id', projectId)
    .single()

  if (error) return { data: null, error: error.message }
  return { data, error: null }
}
