import 'server-only'
import { cache } from 'react'
import { createClient } from '@/lib/supabase/server'
import { dbErrorMessage } from '@/lib/network-errors'
import { hasPermission, requirePermission } from '@/lib/auth/permissions'
import { fetchIncidentCosts, type IncidentCost } from '@/features/incidencias/costs-server'
import { logUsage } from '@/features/metricas/log-usage'
import { RISK_TARGET_MS, RISK_THRESHOLD } from './config'
import { deviationOf, evaluateRisk, sortRiskResults, type RiskResult } from './evaluate-risk'

// Tablero y detalle de obra (docs/modulos/M4_TABLERO_Y_RIESGO.md §3).
// Medición (docs/02_ARQUITECTURA.md §4.5): risk_rule mide solo evaluateRisk; la consulta a
// Supabase se mide aparte como network_roundtrip, sin meta.

const round2 = (n: number) => Math.round(n * 100) / 100
const OPEN = ['OPEN', 'IN_REVIEW']

export type BoardRow = RiskResult & {
  code: string
  name: string
  openIncidents: number
  criticalOpen: number
}

export type RiskBoard = {
  rows: BoardRow[]
  threshold: number
  timing: { ms: number; withinTarget: boolean; networkMs: number }
  totals: { projects: number; atRisk: number; openIncidents: number; criticalOpen: number }
}

export async function getProjectRiskBoard(): Promise<RiskBoard> {
  const ctx = await requirePermission('obras.ver')
  const supabase = await createClient()
  const org = ctx.organizationId

  // 1–2. Consultas en paralelo (red)
  const tRed0 = performance.now()
  const [projects, schedule, incidents] = await Promise.all([
    supabase.from('projects').select('id, code, name').eq('organization_id', org).eq('is_active', true).order('code'),
    supabase
      .from('project_schedule')
      .select('project_id, week, planned_progress, actual_progress')
      .eq('organization_id', org),
    supabase.from('incidents').select('project_id, priority').eq('organization_id', org).in('status', OPEN),
  ])
  const networkMs = round2(performance.now() - tRed0)
  for (const r of [projects, schedule, incidents]) {
    if (r.error) throw new Error(dbErrorMessage(r.error, 'No se pudo leer el tablero'))
  }

  const projectIds = projects.data!.map((p) => p.id)
  const rows = schedule.data!.map((s) => ({
    projectId: s.project_id,
    week: s.week,
    planned: Number(s.planned_progress),
    actual: s.actual_progress === null ? null : Number(s.actual_progress),
  }))

  // 3. Solo el cálculo de la regla
  const t0 = performance.now()
  const results = evaluateRisk(projectIds, rows, RISK_THRESHOLD)
  const ms = round2(performance.now() - t0)

  // 5. Registro sin esperar (no suma tiempo a la respuesta)
  void logUsage({
    taskType: 'risk_rule',
    model: 'regla',
    latencyMs: ms,
    success: true,
    metadata: { obras: projectIds.length, umbral: RISK_THRESHOLD },
  })
  void logUsage({
    taskType: 'network_roundtrip',
    model: 'supabase',
    latencyMs: networkMs,
    success: true,
    metadata: { operacion: 'tablero' },
  })

  const openBy = new Map<string, { open: number; critical: number }>()
  for (const i of incidents.data!) {
    const c = openBy.get(i.project_id) ?? { open: 0, critical: 0 }
    c.open++
    if (i.priority === 'CRITICAL') c.critical++
    openBy.set(i.project_id, c)
  }
  const info = new Map(projects.data!.map((p) => [p.id, p]))

  const boardRows = sortRiskResults(
    results.map((r) => ({
      ...r,
      code: info.get(r.projectId)!.code,
      name: info.get(r.projectId)!.name,
      openIncidents: openBy.get(r.projectId)?.open ?? 0,
      criticalOpen: openBy.get(r.projectId)?.critical ?? 0,
    }))
  )

  return {
    rows: boardRows,
    threshold: RISK_THRESHOLD,
    timing: { ms, withinTarget: ms < RISK_TARGET_MS, networkMs },
    totals: {
      projects: boardRows.length,
      atRisk: boardRows.filter((r) => r.status === 'riesgo').length,
      openIncidents: incidents.data!.length,
      criticalOpen: incidents.data!.filter((i) => i.priority === 'CRITICAL').length,
    },
  }
}

export type ProjectDetail = {
  project: {
    id: string
    code: string
    name: string
    location: string | null
    startDate: string | null
    endDate: string | null
    phase: string | null
    contingencyBudget: number
    isActive: boolean
  }
  schedule: { week: number; weekStart: string; planned: number; actual: number | null; deviation: number | null }[]
  risk: RiskResult
  threshold: number
  incidents: {
    id: string
    folio: number
    occurredOn: string
    category: string
    priority: string
    status: string
    title: string
    /** null si el usuario no tiene incidencias.costos */
    estimatedCost: number | null
    actualCost: number | null
  }[]
}

/**
 * Detalle de una obra; null si no existe o no es de la organización (RLS).
 * cache(): generateMetadata y la página comparten una sola consulta por petición.
 */
export const getProjectDetail = cache(async (projectId: string): Promise<ProjectDetail | null> => {
  const ctx = await requirePermission('obras.ver')
  if (!/^[0-9a-f-]{36}$/i.test(projectId)) return null
  const supabase = await createClient()
  const org = ctx.organizationId

  const [project, schedule, incidents] = await Promise.all([
    supabase
      .from('projects')
      .select('id, code, name, location, start_date, end_date, phase, contingency_budget, is_active')
      .eq('organization_id', org)
      .eq('id', projectId)
      .maybeSingle(),
    supabase
      .from('project_schedule')
      .select('week, week_start, planned_progress, actual_progress')
      .eq('organization_id', org)
      .eq('project_id', projectId)
      .order('week'),
    supabase
      .from('incidents')
      .select('id, folio, occurred_on, category, priority, status, title')
      .eq('organization_id', org)
      .eq('project_id', projectId)
      .order('occurred_on', { ascending: false })
      .order('folio', { ascending: false }),
  ])
  if (project.error || schedule.error || incidents.error) {
    throw new Error(dbErrorMessage((project.error ?? schedule.error ?? incidents.error)!, 'No se pudo leer la obra'))
  }
  if (!project.data) return null
  // Costos solo con incidencias.costos, por la función incident_costs (columnas protegidas en la base)
  const costs = hasPermission(ctx, 'incidencias.costos') ? await fetchIncidentCosts(supabase, { projectId }) : new Map<string, IncidentCost>()

  const rows = schedule.data.map((s) => {
    const planned = Number(s.planned_progress)
    const actual = s.actual_progress === null ? null : Number(s.actual_progress)
    return {
      week: s.week,
      weekStart: s.week_start,
      planned,
      actual,
      deviation: actual === null ? null : deviationOf(planned, actual),
    }
  })
  const [risk] = evaluateRisk(
    [projectId],
    rows.map((r) => ({ projectId, week: r.week, planned: r.planned, actual: r.actual })),
    RISK_THRESHOLD
  )

  return {
    project: {
      id: project.data.id,
      code: project.data.code,
      name: project.data.name,
      location: project.data.location,
      startDate: project.data.start_date,
      endDate: project.data.end_date,
      phase: project.data.phase,
      contingencyBudget: Number(project.data.contingency_budget),
      isActive: project.data.is_active,
    },
    schedule: rows,
    risk,
    threshold: RISK_THRESHOLD,
    incidents: incidents.data.map((i) => ({
      id: i.id,
      folio: i.folio ?? 0, // la base siempre lo asigna (trigger + check); el tipo generado lo marca opcional
      occurredOn: i.occurred_on,
      category: i.category,
      priority: i.priority,
      status: i.status,
      title: i.title,
      estimatedCost: costs.get(i.id)?.estimated ?? null,
      actualCost: costs.get(i.id)?.actual ?? null,
    })),
  }
})
