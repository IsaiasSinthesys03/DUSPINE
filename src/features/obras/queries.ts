import 'server-only'
import { createClient } from '@/lib/supabase/server'
import { requirePermission } from '@/lib/auth/permissions'
import { RISK_THRESHOLD } from '@/features/riesgo/config'
import { evaluateRisk, type RiskResult } from '@/features/riesgo/evaluate-risk'
import { PHASES, type Phase } from './schemas'

// Obras y equipo por obra (docs/modulos/M7_OBRAS_Y_EQUIPO.md §4). La RLS filtra por organización.
// El semáforo usa la misma regla (evaluateRisk) que el tablero, pero NO registra risk_rule en
// ai_usage_logs: así las métricas del Hito 2 siguen contando solo las visitas al tablero.

const OPEN = ['OPEN', 'IN_REVIEW']

export type ProjectFilters = { q: string; estado: 'activas' | 'inactivas' | 'todas'; fase: Phase | '' }

export function parseProjectFilters(sp: Record<string, string | string[] | undefined>): ProjectFilters {
  const one = (k: string) => (Array.isArray(sp[k]) ? sp[k]![0] : sp[k]) ?? ''
  const estado = one('estado')
  const fase = one('fase')
  return {
    q: one('q').trim().slice(0, 60),
    estado: estado === 'inactivas' || estado === 'todas' ? estado : 'activas',
    fase: (PHASES as readonly string[]).includes(fase) ? (fase as Phase) : '',
  }
}

export type ProjectListRow = {
  id: string
  code: string
  name: string
  phase: string | null
  isActive: boolean
  status: RiskResult['status']
  openIncidents: number
  criticalOpen: number
  members: number
}

export async function listProjectsOverview(f: ProjectFilters): Promise<ProjectListRow[]> {
  const ctx = await requirePermission('obras.ver')
  const supabase = await createClient()
  const org = ctx.organizationId

  let q = supabase.from('projects').select('id, code, name, phase, is_active').eq('organization_id', org).order('code')
  if (f.estado !== 'todas') q = q.eq('is_active', f.estado === 'activas')
  if (f.fase) q = q.eq('phase', f.fase)
  const { data: projects, error } = await q
  if (error) throw new Error(`No se pudieron leer las obras: ${error.message}`)

  const needle = f.q.toLowerCase()
  const visible = projects.filter(
    (p) => !needle || p.code.toLowerCase().includes(needle) || p.name.toLowerCase().includes(needle)
  )
  if (visible.length === 0) return []
  const ids = visible.map((p) => p.id)

  const [schedule, incidents, members] = await Promise.all([
    supabase.from('project_schedule').select('project_id, week, planned_progress, actual_progress').in('project_id', ids),
    supabase.from('incidents').select('project_id, priority').in('project_id', ids).in('status', OPEN),
    supabase.from('project_members').select('project_id').in('project_id', ids),
  ])
  for (const r of [schedule, incidents, members]) {
    if (r.error) throw new Error(`No se pudieron leer las obras: ${r.error.message}`)
  }

  const risk = new Map(
    evaluateRisk(
      ids,
      schedule.data!.map((s) => ({
        projectId: s.project_id,
        week: s.week,
        planned: Number(s.planned_progress),
        actual: s.actual_progress === null ? null : Number(s.actual_progress),
      })),
      RISK_THRESHOLD
    ).map((r) => [r.projectId, r])
  )
  const countBy = <T extends { project_id: string }>(rows: T[], pred: (r: T) => boolean = () => true) => {
    const m = new Map<string, number>()
    for (const r of rows) if (pred(r)) m.set(r.project_id, (m.get(r.project_id) ?? 0) + 1)
    return m
  }
  const open = countBy(incidents.data!)
  const critical = countBy(incidents.data!, (i) => i.priority === 'CRITICAL')
  const team = countBy(members.data!)

  return visible.map((p) => ({
    id: p.id,
    code: p.code,
    name: p.name,
    phase: p.phase,
    isActive: p.is_active,
    status: risk.get(p.id)!.status,
    openIncidents: open.get(p.id) ?? 0,
    criticalOpen: critical.get(p.id) ?? 0,
    members: team.get(p.id) ?? 0,
  }))
}

export type EditableProject = {
  id: string
  code: string
  name: string
  location: string
  startDate: string
  endDate: string
  phase: string
  contingencyBudget: number
  isActive: boolean
}

export async function getEditableProject(id: string): Promise<EditableProject | null> {
  const ctx = await requirePermission('obras.editar')
  if (!/^[0-9a-f-]{36}$/i.test(id)) return null
  const supabase = await createClient()
  const { data, error } = await supabase
    .from('projects')
    .select('id, code, name, location, start_date, end_date, phase, contingency_budget, is_active')
    .eq('organization_id', ctx.organizationId)
    .eq('id', id)
    .maybeSingle()
  if (error) throw new Error(`No se pudo leer la obra: ${error.message}`)
  if (!data) return null
  return {
    id: data.id,
    code: data.code,
    name: data.name,
    location: data.location ?? '',
    startDate: data.start_date ?? '',
    endDate: data.end_date ?? '',
    phase: data.phase ?? '',
    contingencyBudget: Number(data.contingency_budget),
    isActive: data.is_active,
  }
}

export type MemberRow = {
  userId: string
  fullName: string
  email: string
  role: string
  isActive: boolean
  assignedAt: string
  openAssigned: number
}

export type AssignableUser = { userId: string; fullName: string; email: string; role: string }

/** Equipo de la obra y usuarios activos que todavía no están en ella. */
export async function getProjectTeam(projectId: string): Promise<{ members: MemberRow[]; assignable: AssignableUser[] }> {
  const ctx = await requirePermission('obras.ver')
  const supabase = await createClient()
  const org = ctx.organizationId

  const [members, users, assigned] = await Promise.all([
    supabase.from('project_members').select('user_id, assigned_at').eq('organization_id', org).eq('project_id', projectId),
    supabase.from('users').select('id, full_name, email, is_active, role:roles(display_name)').eq('organization_id', org).order('full_name'),
    supabase.from('incidents').select('assigned_to').eq('project_id', projectId).in('status', OPEN).not('assigned_to', 'is', null),
  ])
  for (const r of [members, users, assigned]) {
    if (r.error) throw new Error(`No se pudo leer el equipo: ${r.error.message}`)
  }

  const byId = new Map(users.data!.map((u) => [u.id, u]))
  const openAssigned = new Map<string, number>()
  for (const a of assigned.data!) openAssigned.set(a.assigned_to!, (openAssigned.get(a.assigned_to!) ?? 0) + 1)
  const memberIds = new Set(members.data!.map((m) => m.user_id))

  return {
    members: members
      .data!.map((m) => {
        const u = byId.get(m.user_id)
        return {
          userId: m.user_id,
          fullName: u?.full_name ?? '—',
          email: u?.email ?? '—',
          role: u?.role?.display_name ?? '—',
          isActive: u?.is_active ?? false,
          assignedAt: m.assigned_at,
          openAssigned: openAssigned.get(m.user_id) ?? 0,
        }
      })
      .sort((a, b) => a.fullName.localeCompare(b.fullName, 'es')),
    assignable: users
      .data!.filter((u) => u.is_active && !memberIds.has(u.id))
      .map((u) => ({ userId: u.id, fullName: u.full_name, email: u.email, role: u.role?.display_name ?? '—' })),
  }
}
