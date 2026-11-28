import 'server-only'
import { createClient } from '@/lib/supabase/server'
import { requirePermission } from '@/lib/auth/permissions'
import { dbErrorMessage } from '@/lib/network-errors'
import { EVIDENCE_BUCKET, SIGNED_URL_SECONDS } from '@/features/evidencias/paths'
import { groupByWeek, type WeekGroup } from './gallery'
import type { WeekRow } from './preview'

// Consultas de avance semanal (docs/modulos/M10_AVANCE_SEMANAL.md §5).

export type CaptureProject = { id: string; code: string; name: string; schedule: WeekRow[] }
export type RecentCapture = {
  id: string
  projectCode: string
  week: number
  actual: number
  previous: number | null
  capturedBy: string
  capturedAt: string
  photos: number
}

/** Obras activas con programa cargado y su programa (para la captura y la vista previa). */
export async function getCaptureContext(): Promise<{ projects: CaptureProject[]; recent: RecentCapture[] }> {
  const ctx = await requirePermission('avance.capturar')
  const supabase = await createClient()
  const org = ctx.organizationId
  const [projects, schedule, recent, users] = await Promise.all([
    supabase.from('projects').select('id, code, name').eq('organization_id', org).eq('is_active', true).order('code'),
    supabase.from('project_schedule').select('project_id, week, week_start, planned_progress, actual_progress').eq('organization_id', org).order('week'),
    supabase
      .from('progress_captures')
      .select('id, project_id, week, actual_progress, previous_progress, captured_by, captured_at, photos:progress_photos(count)')
      .eq('organization_id', org)
      .order('captured_at', { ascending: false })
      .limit(10),
    supabase.from('users').select('id, full_name').eq('organization_id', org),
  ])
  for (const r of [projects, schedule, recent, users]) {
    if (r.error) throw new Error(dbErrorMessage(r.error, 'No se pudo leer el programa'))
  }
  const name = new Map(users.data!.map((u) => [u.id, u.full_name]))
  const code = new Map(projects.data!.map((p) => [p.id, p.code]))
  const byProject = new Map<string, WeekRow[]>()
  for (const s of schedule.data!) {
    byProject.set(s.project_id, [
      ...(byProject.get(s.project_id) ?? []),
      {
        week: s.week,
        weekStart: s.week_start,
        planned: Number(s.planned_progress),
        actual: s.actual_progress === null ? null : Number(s.actual_progress),
      },
    ])
  }
  return {
    projects: projects
      .data!.filter((p) => byProject.has(p.id))
      .map((p) => ({ ...p, schedule: byProject.get(p.id)! })),
    recent: recent.data!.map((c) => ({
      id: c.id,
      projectCode: code.get(c.project_id) ?? '?',
      week: c.week,
      actual: Number(c.actual_progress),
      previous: c.previous_progress === null ? null : Number(c.previous_progress),
      capturedBy: name.get(c.captured_by) ?? 'Usuario',
      capturedAt: c.captured_at,
      photos: (c.photos as unknown as { count: number }[])?.[0]?.count ?? 0,
    })),
  }
}

/** Galería de avance de una obra, por semana, con URLs firmadas de 10 min. */
export async function getProgressGallery(projectId: string): Promise<WeekGroup[]> {
  const ctx = await requirePermission('obras.ver')
  const supabase = await createClient()
  const org = ctx.organizationId
  const [schedule, captures, photos, users] = await Promise.all([
    supabase.from('project_schedule').select('week, week_start, actual_progress, actual_source').eq('project_id', projectId),
    supabase.from('progress_captures').select('id, week, actual_progress, previous_progress, note, captured_by, captured_at').eq('project_id', projectId),
    supabase.from('progress_photos').select('id, capture_id, storage_path, caption, created_at').eq('project_id', projectId).order('created_at'),
    supabase.from('users').select('id, full_name').eq('organization_id', org),
  ])
  for (const r of [schedule, captures, photos, users]) {
    if (r.error) throw new Error(dbErrorMessage(r.error, 'No se pudo leer el avance'))
  }
  const name = new Map(users.data!.map((u) => [u.id, u.full_name]))
  let urls = new Map<string, string | null>()
  if (photos.data!.length) {
    const { data: signed } = await supabase.storage
      .from(EVIDENCE_BUCKET)
      .createSignedUrls(photos.data!.map((p) => p.storage_path), SIGNED_URL_SECONDS)
    urls = new Map((signed ?? []).map((s) => [s.path ?? '', s.error ? null : s.signedUrl]))
  }
  return groupByWeek(
    captures.data!.map((c) => ({
      id: c.id,
      week: c.week,
      actual: Number(c.actual_progress),
      previous: c.previous_progress === null ? null : Number(c.previous_progress),
      note: c.note,
      capturedBy: name.get(c.captured_by) ?? 'Usuario',
      capturedAt: c.captured_at,
    })),
    photos.data!.map((p) => ({ id: p.id, captureId: p.capture_id, url: urls.get(p.storage_path) ?? null, caption: p.caption })),
    schedule.data!.map((s) => ({
      week: s.week,
      weekStart: s.week_start,
      actual: s.actual_progress === null ? null : Number(s.actual_progress),
      actualSource: s.actual_source,
    }))
  )
}
