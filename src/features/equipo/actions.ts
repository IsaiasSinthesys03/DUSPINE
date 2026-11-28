'use server'

import 'server-only'
import { revalidatePath } from 'next/cache'
import { createClient } from '@/lib/supabase/server'
import { createAdminClient } from '@/lib/supabase/admin'
import { PermissionError, requirePermission, type UserContext } from '@/lib/auth/permissions'
import { dbErrorMessage } from '@/lib/network-errors'
import { generateTempPassword } from './password'
import { fieldErrors, newUserSchema } from './schemas'

// Equipo (docs/modulos/M11_USUARIOS_ROLES_CONFIG.md §4). El cliente admin solo se usa aquí y
// siempre después de requirePermission('equipo.gestionar'): crear la cuenta de Auth, insertar su
// perfil y bloquear/desbloquear el inicio de sesión. Lo demás pasa por la RLS con el cliente del usuario.

export type Result<T = object> = ({ ok: true } & T) | { ok: false; error: string; fieldErrors?: Record<string, string> }

const OPEN = ['OPEN', 'IN_REVIEW']
const BAN_FOREVER = '876000h' // ~100 años: bloquea el inicio de sesión en Supabase Auth
const isGuid = (s: unknown): s is string => typeof s === 'string' && /^[0-9a-f-]{36}$/i.test(s)

async function guard(): Promise<UserContext | { ok: false; error: string }> {
  try {
    return await requirePermission('equipo.gestionar')
  } catch (err) {
    if (err instanceof PermissionError) return { ok: false, error: err.message }
    throw err
  }
}
const denied = (c: UserContext | { ok: false; error: string }): c is { ok: false; error: string } => 'ok' in c

function revalidate() {
  revalidatePath('/dashboard/equipo')
  revalidatePath('/dashboard/obras', 'layout')
}

/** Alta con contraseña temporal; se devuelve una sola vez para entregarla en persona. */
export async function createUser(input: unknown): Promise<Result<{ id: string; tempPassword: string }>> {
  const ctx = await guard()
  if (denied(ctx)) return ctx
  const parsed = newUserSchema.safeParse(input)
  if (!parsed.success) return { ok: false, error: 'Revisa los campos marcados', fieldErrors: fieldErrors(parsed.error) }
  const d = parsed.data

  const supabase = await createClient()
  const { data: role } = await supabase.from('roles').select('id').eq('organization_id', ctx.organizationId).eq('id', d.roleId).maybeSingle()
  if (!role) return { ok: false, error: 'Elige un rol de la organización', fieldErrors: { roleId: 'Elige un rol de la organización' } }

  const admin = createAdminClient()
  const tempPassword = generateTempPassword()
  const created = await admin.auth.admin.createUser({ email: d.email, password: tempPassword, email_confirm: true, user_metadata: { full_name: d.fullName } })
  if (created.error) {
    const dup = /already|registered|exists/i.test(created.error.message)
    const msg = dup ? 'Ya existe un usuario con ese correo' : `No se pudo crear la cuenta: ${created.error.message}`
    return { ok: false, error: msg, fieldErrors: dup ? { email: msg } : undefined }
  }
  const id = created.data.user.id

  const { error: profileError } = await admin.from('users').insert({
    id,
    organization_id: ctx.organizationId,
    role_id: d.roleId,
    full_name: d.fullName,
    email: d.email,
    must_change_password: true,
  })
  if (profileError) {
    await admin.auth.admin.deleteUser(id) // sin cuentas a medias
    return { ok: false, error: dbErrorMessage(profileError, 'No se pudo crear el perfil') }
  }

  if (d.projectIds.length) {
    const { error } = await supabase
      .from('project_members')
      .insert(d.projectIds.map((p) => ({ organization_id: ctx.organizationId, project_id: p, user_id: id, assigned_by: ctx.userId })))
    if (error) return { ok: false, error: dbErrorMessage(error, 'Se creó la cuenta pero no se asignaron las obras') }
  }
  revalidate()
  return { ok: true, id, tempPassword }
}

export async function updateUserRole(userId: string, roleId: string): Promise<Result> {
  const ctx = await guard()
  if (denied(ctx)) return ctx
  if (!isGuid(userId) || !isGuid(roleId)) return { ok: false, error: 'Datos no válidos' }
  const supabase = await createClient()
  const { data: role } = await supabase.from('roles').select('capabilities').eq('organization_id', ctx.organizationId).eq('id', roleId).maybeSingle()
  if (!role) return { ok: false, error: 'Elige un rol de la organización' }
  if (userId === ctx.userId && !role.capabilities.includes('equipo.gestionar')) {
    return { ok: false, error: 'No puedes quitarte la gestión del equipo a ti mismo' }
  }
  const { data, error } = await supabase.from('users').update({ role_id: roleId }).eq('organization_id', ctx.organizationId).eq('id', userId).select('id')
  if (error) return { ok: false, error: dbErrorMessage(error, 'No se pudo cambiar el rol') }
  if (!data.length) return { ok: false, error: 'No se encontró el usuario' }
  revalidate()
  return { ok: true }
}

/** Incidencias asignadas abiertas (para avisar antes de desactivar). */
export async function openAssignedCount(userId: string): Promise<number> {
  const ctx = await guard()
  if (denied(ctx) || !isGuid(userId)) return 0
  const supabase = await createClient()
  const { count } = await supabase.from('incidents').select('id', { count: 'exact', head: true }).eq('assigned_to', userId).in('status', OPEN)
  return count ?? 0
}

/** Desactivar: no puede iniciar sesión (bloqueo en Auth), deja sin asignar sus incidencias abiertas. */
export async function setUserActive(userId: string, active: boolean): Promise<Result<{ unassigned: number }>> {
  const ctx = await guard()
  if (denied(ctx)) return ctx
  if (!isGuid(userId) || typeof active !== 'boolean') return { ok: false, error: 'Datos no válidos' }
  if (userId === ctx.userId && !active) return { ok: false, error: 'No puedes desactivar tu propia cuenta' }

  const supabase = await createClient()
  let unassigned = 0
  if (!active) {
    const { data, error } = await supabase
      .from('incidents')
      .update({ assigned_to: null })
      .eq('organization_id', ctx.organizationId)
      .eq('assigned_to', userId)
      .in('status', OPEN)
      .select('id')
    if (error) return { ok: false, error: dbErrorMessage(error, 'No se pudieron liberar sus incidencias') }
    unassigned = data.length
  }
  const { data, error } = await supabase.from('users').update({ is_active: active }).eq('organization_id', ctx.organizationId).eq('id', userId).select('id')
  if (error) return { ok: false, error: error.code === 'P0001' || error.code === '42501' ? error.message : dbErrorMessage(error, 'No se pudo actualizar') }
  if (!data.length) return { ok: false, error: 'No se encontró el usuario' }

  const ban = await createAdminClient().auth.admin.updateUserById(userId, { ban_duration: active ? 'none' : BAN_FOREVER })
  if (ban.error) return { ok: false, error: `Se actualizó el usuario pero no el bloqueo de inicio de sesión: ${ban.error.message}` }
  revalidate()
  return { ok: true, unassigned }
}

/** Reemplaza las obras del usuario; no quita de una obra a quien tiene incidencias asignadas abiertas en ella. */
export async function setUserProjects(userId: string, projectIds: unknown): Promise<Result<{ kept: string[] }>> {
  const ctx = await guard()
  if (denied(ctx)) return ctx
  if (!isGuid(userId) || !Array.isArray(projectIds) || !projectIds.every(isGuid) || projectIds.length > 50) {
    return { ok: false, error: 'Datos no válidos' }
  }
  const supabase = await createClient()
  const { data: current, error } = await supabase.from('project_members').select('project_id').eq('organization_id', ctx.organizationId).eq('user_id', userId)
  if (error) return { ok: false, error: dbErrorMessage(error, 'No se pudo leer sus obras') }
  const have = new Set(current.map((m) => m.project_id))
  const want = new Set(projectIds)
  const toAdd = [...want].filter((p) => !have.has(p))
  const toRemove = [...have].filter((p) => !want.has(p))

  const kept: string[] = []
  for (const p of toRemove) {
    const { count } = await supabase.from('incidents').select('id', { count: 'exact', head: true }).eq('project_id', p).eq('assigned_to', userId).in('status', OPEN)
    if (count) {
      kept.push(p)
      continue
    }
    await supabase.from('project_members').delete().eq('project_id', p).eq('user_id', userId)
  }
  if (toAdd.length) {
    const { error: addError } = await supabase
      .from('project_members')
      .insert(toAdd.map((p) => ({ organization_id: ctx.organizationId, project_id: p, user_id: userId, assigned_by: ctx.userId })))
    if (addError) return { ok: false, error: dbErrorMessage(addError, 'No se pudieron asignar las obras') }
  }
  revalidate()
  return { ok: true, kept }
}
