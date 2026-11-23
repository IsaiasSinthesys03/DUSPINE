'use server'

import { revalidatePath } from 'next/cache'
import { createClient } from '@/lib/supabase/server'
import { PermissionError, requirePermission, type UserContext } from '@/lib/auth/permissions'
import { type Capability } from '@/lib/auth/capabilities'
import { removalBlocker } from './costs'
import { fieldErrors, memberIdsSchema, obraSchema, obraUpdateSchema } from './schemas'

// Acciones de obras y equipo por obra (docs/modulos/M7_OBRAS_Y_EQUIPO.md §4).
// Cada acción valida permiso y datos con zod antes de tocar la base; la RLS vuelve a validar.

export type ActionResult<T = object> =
  | ({ ok: true } & T)
  | { ok: false; error: string; fieldErrors?: Record<string, string> }

const OPEN = ['OPEN', 'IN_REVIEW']

async function guard(cap: Capability): Promise<UserContext | { ok: false; error: string }> {
  try {
    return await requirePermission(cap)
  } catch (err) {
    if (err instanceof PermissionError) return { ok: false, error: err.message }
    throw err
  }
}
const denied = (c: UserContext | { ok: false; error: string }): c is { ok: false; error: string } => 'ok' in c

function revalidateProjects(id?: string) {
  revalidatePath('/dashboard')
  revalidatePath('/dashboard/obras')
  if (id) revalidatePath(`/dashboard/obras/${id}`)
  revalidatePath('/dashboard/carga')
  revalidatePath('/dashboard/asistente')
}

const isGuid = (s: string) => /^[0-9a-f-]{36}$/i.test(s)

export async function createProject(input: unknown): Promise<ActionResult<{ id: string; code: string }>> {
  const ctx = await guard('obras.editar')
  if (denied(ctx)) return ctx
  const parsed = obraSchema.safeParse(input)
  if (!parsed.success) return { ok: false, error: 'Revisa los campos marcados', fieldErrors: fieldErrors(parsed.error) }
  const d = parsed.data

  const supabase = await createClient()
  const { data, error } = await supabase
    .from('projects')
    .insert({
      organization_id: ctx.organizationId,
      code: d.code,
      name: d.name,
      location: d.location ?? null,
      start_date: d.startDate ?? null,
      end_date: d.endDate ?? null,
      phase: d.phase ?? null,
      contingency_budget: d.contingencyBudget,
      created_by: ctx.userId,
    })
    .select('id, code')
    .single()
  if (error) {
    if (error.code === '23505') {
      const msg = `Ya existe una obra con la clave ${d.code}`
      return { ok: false, error: msg, fieldErrors: { code: msg } }
    }
    return { ok: false, error: `No se pudo crear la obra: ${error.message}` }
  }
  revalidateProjects(data.id)
  return { ok: true, id: data.id, code: data.code }
}

export async function updateProject(id: string, input: unknown): Promise<ActionResult> {
  const ctx = await guard('obras.editar')
  if (denied(ctx)) return ctx
  if (!isGuid(id)) return { ok: false, error: 'Obra no válida' }
  const parsed = obraUpdateSchema.safeParse(input)
  if (!parsed.success) return { ok: false, error: 'Revisa los campos marcados', fieldErrors: fieldErrors(parsed.error) }
  const d = parsed.data

  const supabase = await createClient()
  const { data, error } = await supabase
    .from('projects')
    .update({
      name: d.name,
      location: d.location ?? null,
      start_date: d.startDate ?? null,
      end_date: d.endDate ?? null,
      phase: d.phase ?? null,
      contingency_budget: d.contingencyBudget,
      updated_at: new Date().toISOString(),
    })
    .eq('organization_id', ctx.organizationId)
    .eq('id', id)
    .select('id')
  if (error) return { ok: false, error: `No se pudo guardar la obra: ${error.message}` }
  if (data.length === 0) return { ok: false, error: 'No se encontró la obra' }
  revalidateProjects(id)
  return { ok: true }
}

export async function setProjectActive(id: string, active: boolean): Promise<ActionResult> {
  const ctx = await guard('obras.editar')
  if (denied(ctx)) return ctx
  if (!isGuid(id) || typeof active !== 'boolean') return { ok: false, error: 'Datos no válidos' }
  const supabase = await createClient()
  const { data, error } = await supabase
    .from('projects')
    .update({ is_active: active, updated_at: new Date().toISOString() })
    .eq('organization_id', ctx.organizationId)
    .eq('id', id)
    .select('id')
  if (error) return { ok: false, error: `No se pudo ${active ? 'reactivar' : 'desactivar'} la obra: ${error.message}` }
  if (data.length === 0) return { ok: false, error: 'No se encontró la obra' }
  revalidateProjects(id)
  return { ok: true }
}

export async function addProjectMembers(projectId: string, userIds: unknown): Promise<ActionResult<{ added: number }>> {
  const ctx = await guard('equipo.gestionar')
  if (denied(ctx)) return ctx
  if (!isGuid(projectId)) return { ok: false, error: 'Obra no válida' }
  const parsed = memberIdsSchema.safeParse(userIds)
  if (!parsed.success) return { ok: false, error: parsed.error.issues[0].message }

  const supabase = await createClient()
  // Solo usuarios activos de la organización
  const { data: valid, error: uErr } = await supabase
    .from('users')
    .select('id')
    .eq('organization_id', ctx.organizationId)
    .eq('is_active', true)
    .in('id', parsed.data)
  if (uErr) return { ok: false, error: `No se pudo validar el equipo: ${uErr.message}` }
  if (valid.length !== new Set(parsed.data).size) return { ok: false, error: 'Alguna persona no existe o está desactivada' }

  const { data, error } = await supabase
    .from('project_members')
    .upsert(
      valid.map((u) => ({ organization_id: ctx.organizationId, project_id: projectId, user_id: u.id, assigned_by: ctx.userId })),
      { onConflict: 'project_id,user_id', ignoreDuplicates: true }
    )
    .select('id')
  if (error) return { ok: false, error: `No se pudo asignar: ${error.message}` }
  revalidateProjects(projectId)
  return { ok: true, added: data.length }
}

export async function removeProjectMember(projectId: string, userId: string): Promise<ActionResult> {
  const ctx = await guard('equipo.gestionar')
  if (denied(ctx)) return ctx
  if (!isGuid(projectId) || !isGuid(userId)) return { ok: false, error: 'Datos no válidos' }

  const supabase = await createClient()
  const { count, error: cErr } = await supabase
    .from('incidents')
    .select('id', { count: 'exact', head: true })
    .eq('project_id', projectId)
    .eq('assigned_to', userId)
    .in('status', OPEN)
  if (cErr) return { ok: false, error: `No se pudo revisar las incidencias: ${cErr.message}` }
  const blocker = removalBlocker(count ?? 0)
  if (blocker) return { ok: false, error: blocker }

  const { data, error } = await supabase
    .from('project_members')
    .delete()
    .eq('organization_id', ctx.organizationId)
    .eq('project_id', projectId)
    .eq('user_id', userId)
    .select('id')
  if (error) return { ok: false, error: `No se pudo quitar: ${error.message}` }
  if (data.length === 0) return { ok: false, error: 'Esa persona no está en la obra' }
  revalidateProjects(projectId)
  return { ok: true }
}
