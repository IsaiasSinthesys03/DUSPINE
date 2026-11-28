import 'server-only'
import type { SupabaseClient } from '@supabase/supabase-js'
import type { Database } from '@/types/supabase'
import { dbErrorMessage } from '@/lib/network-errors'

// Costos de incidencias (decisión de la Fase 15, docs/04b_BASE_DE_DATOS_OPERACION.md §3.1).
// Las columnas estimated_cost y actual_cost no se pueden leer con un select directo: se sirven con
// la función incident_costs, que exige incidencias.costos. Llamar solo si el usuario la tiene.

export type IncidentCost = { projectId: string; status: string; estimated: number; actual: number | null }

export async function fetchIncidentCosts(
  supabase: SupabaseClient<Database>,
  filter: { incidentIds?: string[]; projectId?: string } = {}
): Promise<Map<string, IncidentCost>> {
  if (filter.incidentIds && filter.incidentIds.length === 0) return new Map()
  const { data, error } = await supabase.rpc('incident_costs', {
    p_incident_ids: filter.incidentIds,
    p_project: filter.projectId,
  })
  if (error) throw new Error(dbErrorMessage(error, 'No se pudieron leer los costos'))
  return new Map(
    (data ?? []).map((c) => [
      c.incident_id,
      { projectId: c.project_id, status: c.status, estimated: Number(c.estimated_cost), actual: c.actual_cost === null ? null : Number(c.actual_cost) },
    ])
  )
}
