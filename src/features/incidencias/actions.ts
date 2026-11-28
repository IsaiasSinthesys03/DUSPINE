'use server'

import { revalidatePath } from 'next/cache'
import { createClient } from '@/lib/supabase/server'
import { PermissionError, requirePermission, type UserContext } from '@/lib/auth/permissions'
import { PERMISSION_DENIED_MESSAGE, hasPermission, type Capability } from '@/lib/auth/capabilities'
import { commentSchema, costSchema, fieldErrors, incidentCreateSchema, incidentEditSchema, statusChangeSchema } from './schemas'
import { findTransition, isStatus, NEEDS_SOLUTION_PHOTO } from './transitions'

// Acciones de incidencias (docs/modulos/M8_INCIDENCIAS.md §5). Validan permiso y datos con zod;
// la base vuelve a validar con RLS y triggers (transiciones, motivo, foto de solución, columnas).

export type ActionResult<T = object> =
  | ({ ok: true } & T)
  | { ok: false; error: string; fieldErrors?: Record<string, string> }

type Denied = { ok: false; error: string }

async function guard(cap: Capability): Promise<UserContext | Denied> {
  try {
    return await requirePermission(cap)
  } catch (err) {
    if (err instanceof PermissionError) return { ok: false, error: err.message }
    throw err
  }
}
const denied = (c: UserContext | Denied): c is Denied => 'ok' in c
const isGuid = (s: unknown): s is string => typeof s === 'string' && /^[0-9a-f-]{36}$/i.test(s)

/** Traduce errores de la base a mensajes en español sin exponer SQL. */
function dbError(err: { code?: string; message: string }, fallback: string): string {
  if (err.code === 'P0001') return err.message // mensajes de los triggers, ya en español
  if (err.code === '23505') return 'Ya existe una incidencia con ese título en esa fecha'
  if (err.code === '42501') {
    // Los triggers lanzan 42501 con mensaje en español; la RLS, con mensaje en inglés
    return /^No /.test(err.message) ? err.message : PERMISSION_DENIED_MESSAGE
  }
  return `${fallback}: ${err.message}`
}

function revalidateIncident(id?: string, projectId?: string) {
  revalidatePath('/dashboard')
  revalidatePath('/dashboard/incidencias')
  if (id) revalidatePath(`/dashboard/incidencias/${id}`)
  if (projectId) revalidatePath(`/dashboard/obras/${projectId}`)
  revalidatePath('/dashboard/carga')
}

export async function createIncident(input: unknown): Promise<ActionResult<{ id: string; label: string }>> {
  const ctx = await guard('incidencias.registrar')
  if (denied(ctx)) return ctx
  const parsed = incidentCreateSchema.safeParse(input)
  if (!parsed.success) return { ok: false, error: 'Revisa los campos marcados', fieldErrors: fieldErrors(parsed.error) }
  const d = parsed.data
  const manage = hasPermission(ctx, 'incidencias.gestionar')

  const supabase = await createClient()
  const { data: project } = await supabase
    .from('projects')
    .select('id, code, is_active')
    .eq('organization_id', ctx.organizationId)
    .eq('id', d.projectId)
    .maybeSingle()
  if (!project || !project.is_active) return { ok: false, error: 'Elige una obra activa', fieldErrors: { projectId: 'Elige una obra activa' } }
  if (!manage) {
    const { data: member } = await supabase
      .from('project_members')
      .select('id')
      .eq('project_id', d.projectId)
      .eq('user_id', ctx.userId)
      .maybeSingle()
    if (!member) {
      const msg = `No eres parte del equipo de la obra ${project.code}`
      return { ok: false, error: msg, fieldErrors: { projectId: msg } }
    }
  }

  const { data, error } = await supabase
    .from('incidents')
    .insert({
      organization_id: ctx.organizationId,
      project_id: d.projectId,
      category: d.category,
      priority: d.priority,
      status: 'OPEN',
      title: d.title,
      description: d.description,
      occurred_on: d.occurredOn,
      location_note: d.locationNote ?? null,
      estimated_cost: hasPermission(ctx, 'incidencias.costos') ? (d.estimatedCost ?? 0) : 0,
      source: 'panel',
      created_by: ctx.userId,
    })
    .select('id, folio')
    .single()
  if (error) {
    const msg = dbError(error, 'No se pudo registrar la incidencia')
    return { ok: false, error: msg, fieldErrors: error.code === '23505' ? { title: msg } : undefined }
  }
  revalidateIncident(data.id, d.projectId)
  return { ok: true, id: data.id, label: `${project.code}-${data.folio}` }
}

export async function editIncident(id: string, input: unknown): Promise<ActionResult> {
  const ctx = await guard('obras.ver')
  if (denied(ctx)) return ctx
  if (!isGuid(id)) return { ok: false, error: 'Incidencia no válida' }
  const parsed = incidentEditSchema.safeParse(input)
  if (!parsed.success) return { ok: false, error: 'Revisa los campos marcados', fieldErrors: fieldErrors(parsed.error) }
  const d = parsed.data

  const supabase = await createClient()
  // La RLS solo deja editar a quien gestiona, al creador mientras esté abierta o al asignado;
  // aquí se exige además que el asignado no edite datos (solo envía a revisión)
  const { data: current } = await supabase.from('incidents').select('created_by, status, project_id').eq('id', id).maybeSingle()
  if (!current) return { ok: false, error: 'No encontramos esa incidencia o no tienes acceso a ella' }
  const manage = hasPermission(ctx, 'incidencias.gestionar')
  if (!manage && !(current.created_by === ctx.userId && current.status === 'OPEN')) {
    return { ok: false, error: 'Solo quien la registró puede editarla mientras esté abierta' }
  }
  const { data, error } = await supabase
    .from('incidents')
    .update({
      category: d.category,
      priority: d.priority,
      title: d.title,
      description: d.description,
      occurred_on: d.occurredOn,
      location_note: d.locationNote ?? null,
    })
    .eq('id', id)
    .select('id')
  if (error) return { ok: false, error: dbError(error, 'No se pudo guardar la incidencia') }
  if (data.length === 0) return { ok: false, error: PERMISSION_DENIED_MESSAGE }
  revalidateIncident(id, current.project_id)
  return { ok: true }
}

export async function assignIncident(id: string, userId: string | null): Promise<ActionResult> {
  const ctx = await guard('incidencias.gestionar')
  if (denied(ctx)) return ctx
  if (!isGuid(id) || (userId !== null && !isGuid(userId))) return { ok: false, error: 'Datos no válidos' }
  const supabase = await createClient()
  const { data: inc } = await supabase.from('incidents').select('project_id, status').eq('id', id).maybeSingle()
  if (!inc) return { ok: false, error: 'No encontramos esa incidencia o no tienes acceso a ella' }
  if (userId) {
    const { data: member } = await supabase
      .from('project_members')
      .select('id, user:users!project_members_user_id_fkey(is_active)')
      .eq('project_id', inc.project_id)
      .eq('user_id', userId)
      .maybeSingle()
    if (!member || !(member.user as unknown as { is_active: boolean } | null)?.is_active) {
      return { ok: false, error: 'Solo se puede asignar a personas activas del equipo de la obra' }
    }
  }
  const { error } = await supabase.from('incidents').update({ assigned_to: userId }).eq('id', id)
  if (error) return { ok: false, error: dbError(error, 'No se pudo asignar') }
  revalidateIncident(id, inc.project_id)
  return { ok: true }
}

export async function changeIncidentStatus(id: string, input: unknown): Promise<ActionResult> {
  const ctx = await guard('obras.ver')
  if (denied(ctx)) return ctx
  if (!isGuid(id)) return { ok: false, error: 'Incidencia no válida' }
  const parsed = statusChangeSchema.safeParse(input)
  if (!parsed.success) return { ok: false, error: 'Revisa los campos marcados', fieldErrors: fieldErrors(parsed.error) }
  const d = parsed.data

  const supabase = await createClient()
  const { data: inc } = await supabase.from('incidents').select('status, assigned_to, project_id').eq('id', id).maybeSingle()
  if (!inc || !isStatus(inc.status)) return { ok: false, error: 'No encontramos esa incidencia o no tienes acceso a ella' }
  const t = findTransition(inc.status, d.to)
  if (!t) return { ok: false, error: 'Ese cambio de estado no está permitido' }
  const manage = hasPermission(ctx, 'incidencias.gestionar')
  if (!manage && !(t.action === 'enviar_revision' && inc.assigned_to === ctx.userId)) {
    return { ok: false, error: PERMISSION_DENIED_MESSAGE }
  }
  if (t.needsReason && !d.reason) return { ok: false, error: 'Escribe el motivo', fieldErrors: { reason: 'Escribe el motivo (5 a 500 caracteres)' } }
  if (t.needsSolutionPhoto) {
    const { count } = await supabase.from('incident_photos').select('id', { count: 'exact', head: true }).eq('incident_id', id).eq('kind', 'solucion')
    if (!count) return { ok: false, error: NEEDS_SOLUTION_PHOTO }
  }

  const patch: { status: string; status_reason?: string; actual_cost?: number } = { status: d.to }
  if (t.needsReason) patch.status_reason = d.reason
  if (t.allowsActualCost && d.actualCost !== undefined && hasPermission(ctx, 'incidencias.costos')) patch.actual_cost = d.actualCost
  const { error } = await supabase.from('incidents').update(patch).eq('id', id)
  if (error) return { ok: false, error: dbError(error, 'No se pudo cambiar el estado') }
  revalidateIncident(id, inc.project_id)
  return { ok: true }
}

export async function updateIncidentCosts(id: string, input: unknown): Promise<ActionResult> {
  const ctx = await guard('incidencias.costos')
  if (denied(ctx)) return ctx
  if (!isGuid(id)) return { ok: false, error: 'Incidencia no válida' }
  const parsed = costSchema.safeParse(input)
  if (!parsed.success) return { ok: false, error: 'Revisa los campos marcados', fieldErrors: fieldErrors(parsed.error) }
  const supabase = await createClient()
  const { data, error } = await supabase
    .from('incidents')
    .update({ estimated_cost: parsed.data.estimatedCost, actual_cost: parsed.data.actualCost ?? null })
    .eq('id', id)
    .select('project_id')
  if (error) return { ok: false, error: dbError(error, 'No se pudieron guardar los costos') }
  if (data.length === 0) return { ok: false, error: 'No encontramos esa incidencia o no tienes acceso a ella' }
  revalidateIncident(id, data[0].project_id)
  return { ok: true }
}

export async function addComment(id: string, body: unknown): Promise<ActionResult> {
  const ctx = await guard('incidencias.comentar')
  if (denied(ctx)) return ctx
  if (!isGuid(id)) return { ok: false, error: 'Incidencia no válida' }
  const parsed = commentSchema.safeParse(body)
  if (!parsed.success) return { ok: false, error: parsed.error.issues[0].message, fieldErrors: { body: parsed.error.issues[0].message } }
  const supabase = await createClient()
  const { error } = await supabase
    .from('incident_comments')
    .insert({ organization_id: ctx.organizationId, incident_id: id, author_id: ctx.userId, body: parsed.data })
  if (error) return { ok: false, error: dbError(error, 'No se pudo comentar') }
  revalidateIncident(id)
  return { ok: true }
}
