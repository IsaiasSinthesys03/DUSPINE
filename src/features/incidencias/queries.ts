import 'server-only'
import { cache } from 'react'
import { createClient } from '@/lib/supabase/server'
import { dbErrorMessage } from '@/lib/network-errors'
import { fetchIncidentCosts, type IncidentCost } from './costs-server'
import { hasPermission, requirePermission, type UserContext } from '@/lib/auth/permissions'
import { effectiveMias, PAGE_SIZE, type IncidentFilters } from './filters'
import { OPEN_STATUSES, isStatus, type IncidentStatus } from './transitions'

// Incidencias (docs/modulos/M8_INCIDENCIAS.md §5). La RLS decide qué incidencias ve cada usuario:
// quien gestiona o carga datos ve todas; el cabo, solo las de obras donde es miembro (§3.4).

export const canManage = (ctx: UserContext) => hasPermission(ctx, 'incidencias.gestionar')
/** Costos (estimado, real y totales): capacidad propia desde la Fase 15 */
export const canSeeCosts = (ctx: UserContext) => hasPermission(ctx, 'incidencias.costos')

export type IncidentRow = {
  id: string
  label: string // B-21
  occurredOn: string
  projectCode: string
  title: string
  priority: string
  status: string
  assignedName: string | null
  source: string
  estimatedCost: number | null // null si el usuario no ve costos
}

const SELECT_ROW =
  'id, folio, occurred_on, title, priority, status, source, project:projects!incidents_project_id_fkey(code), assignee:users!incidents_assigned_to_fkey(full_name)'

type RawRow = {
  id: string
  folio: number | null
  occurred_on: string
  title: string
  priority: string
  status: string
  source: string
  project: { code: string } | null
  assignee: { full_name: string } | null
}

function toRow(r: RawRow, cost: number | null): IncidentRow {
  const code = r.project?.code ?? '?'
  return {
    id: r.id,
    label: `${code}-${r.folio ?? 0}`,
    occurredOn: r.occurred_on,
    projectCode: code,
    title: r.title,
    priority: r.priority,
    status: r.status,
    assignedName: r.assignee?.full_name ?? null,
    source: r.source,
    estimatedCost: cost,
  }
}

export async function listIncidents(f: IncidentFilters): Promise<{
  rows: IncidentRow[]
  total: number
  totals: { openEstimated: number; closedActual: number } | null
  mias: boolean
}> {
  const ctx = await requirePermission('obras.ver')
  const manage = canManage(ctx)
  const mias = effectiveMias(f, manage)
  const supabase = await createClient()

  let q = supabase
    .from('incidents')
    .select(SELECT_ROW, { count: 'exact' })
    .eq('organization_id', ctx.organizationId)
  if (f.obra) {
    const { data: p } = await supabase.from('projects').select('id').eq('organization_id', ctx.organizationId).eq('code', f.obra).maybeSingle()
    q = q.eq('project_id', p?.id ?? '00000000-0000-0000-0000-000000000000')
  }
  if (f.estado === 'abiertas') q = q.in('status', [...OPEN_STATUSES])
  else if (f.estado !== 'todas') q = q.eq('status', f.estado)
  if (f.prioridad) q = q.eq('priority', f.prioridad)
  if (f.categoria) q = q.eq('category', f.categoria)
  if (f.asignado === 'yo') q = q.eq('assigned_to', ctx.userId)
  if (f.asignado === 'nadie') q = q.is('assigned_to', null)
  if (mias) q = q.or(`created_by.eq.${ctx.userId},assigned_to.eq.${ctx.userId}`)
  if (f.q) q = q.ilike('title', `%${f.q.replace(/[%_,()]/g, ' ')}%`)

  const from = (f.page - 1) * PAGE_SIZE
  const { data, error, count } = await q
    .order('occurred_on', { ascending: false })
    .order('folio', { ascending: false })
    .range(from, from + PAGE_SIZE - 1)
  if (error) throw new Error(`No se pudieron leer las incidencias: ${error.message}`)

  // Costos solo con incidencias.costos, por la función incident_costs (la base no deja leer las columnas)
  let totals: { openEstimated: number; closedActual: number } | null = null
  let costById = new Map<string, IncidentCost>()
  if (canSeeCosts(ctx)) {
    costById = await fetchIncidentCosts(supabase)
    totals = { openEstimated: 0, closedActual: 0 }
    for (const c of costById.values()) {
      if ((OPEN_STATUSES as readonly string[]).includes(c.status)) totals.openEstimated += c.estimated
      if (c.status === 'CLOSED') totals.closedActual += c.actual ?? 0
    }
  }

  return {
    rows: (data as unknown as RawRow[]).map((r) => toRow(r, costById.get(r.id)?.estimated ?? null)),
    total: count ?? 0,
    totals,
    mias,
  }
}

/** Las 5 incidencias críticas abiertas más recientes (bloque del tablero, M8 §4.4). */
export async function listCriticalOpen(limit = 5): Promise<IncidentRow[]> {
  const ctx = await requirePermission('obras.ver')
  const supabase = await createClient()
  const { data, error } = await supabase
    .from('incidents')
    .select(SELECT_ROW)
    .eq('organization_id', ctx.organizationId)
    .eq('priority', 'CRITICAL')
    .in('status', [...OPEN_STATUSES])
    .order('occurred_on', { ascending: false })
    .order('folio', { ascending: false })
    .limit(limit)
  if (error) throw new Error(dbErrorMessage(error, 'No se pudieron leer las incidencias críticas'))
  return (data as unknown as RawRow[]).map((r) => toRow(r, null))
}

export type ProjectOption = { id: string; code: string; name: string }

/** Obras donde el usuario puede registrar: todas las activas si gestiona; si no, las activas donde es miembro. */
export async function registrableProjects(): Promise<ProjectOption[]> {
  const ctx = await requirePermission('incidencias.registrar')
  const supabase = await createClient()
  const { data: projects, error } = await supabase
    .from('projects')
    .select('id, code, name')
    .eq('organization_id', ctx.organizationId)
    .eq('is_active', true)
    .order('code')
  if (error) throw new Error(`No se pudieron leer las obras: ${error.message}`)
  if (canManage(ctx)) return projects
  const { data: mine } = await supabase.from('project_members').select('project_id').eq('user_id', ctx.userId)
  const ids = new Set((mine ?? []).map((m) => m.project_id))
  return projects.filter((p) => ids.has(p.id))
}

export type IncidentDetail = {
  id: string
  label: string
  projectId: string
  projectCode: string
  projectName: string
  category: string
  priority: string
  status: IncidentStatus
  statusReason: string | null
  title: string
  description: string
  occurredOn: string
  locationNote: string | null
  source: string
  createdBy: { id: string; name: string; role: string } | null
  assignedTo: { id: string; name: string } | null
  costs: { estimated: number; actual: number | null } | null
  photos: { problema: number; solucion: number }
  comments: { id: string; author: string; role: string; body: string; createdAt: string }[]
  events: { id: string; eventType: string; fromValue: unknown; toValue: unknown; note: string | null; actor: string; createdAt: string }[]
  assignable: { id: string; name: string; role: string }[]
  userNames: Record<string, string>
}

/** Detalle; null si no existe o el usuario no tiene acceso (no se distingue a propósito, M8 §3.4). */
export const getIncident = cache(async (id: string): Promise<IncidentDetail | null> => {
  const ctx = await requirePermission('obras.ver')
  if (!/^[0-9a-f-]{36}$/i.test(id)) return null
  const supabase = await createClient()

  const { data: i, error } = await supabase
    .from('incidents')
    .select(
      'id, folio, project_id, category, priority, status, status_reason, title, description, occurred_on, location_note, source, created_by, assigned_to, project:projects!incidents_project_id_fkey(code, name)'
    )
    .eq('organization_id', ctx.organizationId)
    .eq('id', id)
    .maybeSingle()
  if (error) throw new Error(`No se pudo leer la incidencia: ${error.message}`)
  if (!i || !isStatus(i.status)) return null

  const cost = canSeeCosts(ctx) ? (await fetchIncidentCosts(supabase, { incidentIds: [i.id] })).get(i.id) ?? null : null
  const [users, comments, events, photos, members] = await Promise.all([
    supabase.from('users').select('id, full_name, role:roles(display_name)').eq('organization_id', ctx.organizationId),
    supabase.from('incident_comments').select('id, author_id, body, created_at').eq('incident_id', id).order('created_at'),
    supabase.from('incident_events').select('id, event_type, from_value, to_value, note, actor_id, created_at').eq('incident_id', id).order('created_at'),
    supabase.from('incident_photos').select('kind').eq('incident_id', id),
    supabase.from('project_members').select('user_id').eq('project_id', i.project_id),
  ])
  for (const r of [users, comments, events, photos, members]) {
    if (r.error) throw new Error(`No se pudo leer la incidencia: ${r.error.message}`)
  }
  const byId = new Map(users.data!.map((u) => [u.id, { name: u.full_name, role: u.role?.display_name ?? '' }]))
  const name = (uid: string | null) => (uid ? (byId.get(uid)?.name ?? 'Usuario') : 'Sistema')
  const project = i.project as unknown as { code: string; name: string } | null
  const code = project?.code ?? '?'

  return {
    id: i.id,
    label: `${code}-${i.folio ?? 0}`,
    projectId: i.project_id,
    projectCode: code,
    projectName: project?.name ?? '',
    category: i.category,
    priority: i.priority,
    status: i.status,
    statusReason: i.status_reason,
    title: i.title,
    description: i.description,
    occurredOn: i.occurred_on,
    locationNote: i.location_note,
    source: i.source,
    createdBy: i.created_by ? { id: i.created_by, name: name(i.created_by), role: byId.get(i.created_by)?.role ?? '' } : null,
    assignedTo: i.assigned_to ? { id: i.assigned_to, name: name(i.assigned_to) } : null,
    costs: cost ? { estimated: cost.estimated, actual: cost.actual } : null,
    photos: {
      problema: photos.data!.filter((p) => p.kind === 'problema').length,
      solucion: photos.data!.filter((p) => p.kind === 'solucion').length,
    },
    comments: comments.data!.map((c) => ({
      id: c.id,
      author: name(c.author_id),
      role: byId.get(c.author_id)?.role ?? '',
      body: c.body,
      createdAt: c.created_at,
    })),
    events: events.data!.map((e) => ({
      id: e.id,
      eventType: e.event_type,
      fromValue: e.from_value,
      toValue: e.to_value,
      note: e.note,
      actor: name(e.actor_id),
      createdAt: e.created_at,
    })),
    assignable: members
      .data!.map((m) => ({ id: m.user_id, name: name(m.user_id), role: byId.get(m.user_id)?.role ?? '' }))
      .sort((a, b) => a.name.localeCompare(b.name, 'es')),
    userNames: Object.fromEntries([...byId].map(([k, v]) => [k, v.name])),
  }
})
