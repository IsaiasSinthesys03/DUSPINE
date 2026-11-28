'use server'

import { revalidatePath } from 'next/cache'
import { createClient } from '@/lib/supabase/server'
import { PermissionError, requirePermission, type UserContext } from '@/lib/auth/permissions'
import { dbErrorMessage } from '@/lib/network-errors'
import { fieldErrors, roleSchema, roleUpdateSchema } from '@/features/equipo/schemas'

// Roles con capacidades configurables (docs/modulos/M11_USUARIOS_ROLES_CONFIG.md §2). La base valida:
// los roles del sistema no se borran ni cambian de clave, el Gerente conserva roles.gestionar y
// equipo.gestionar (guard_role_update), y un rol en uso no se borra (RLS de roles_delete).

export type Result<T = object> = ({ ok: true } & T) | { ok: false; error: string; fieldErrors?: Record<string, string> }
const isGuid = (s: unknown): s is string => typeof s === 'string' && /^[0-9a-f-]{36}$/i.test(s)

async function guard(): Promise<UserContext | { ok: false; error: string }> {
  try {
    return await requirePermission('roles.gestionar')
  } catch (err) {
    if (err instanceof PermissionError) return { ok: false, error: err.message }
    throw err
  }
}
const denied = (c: UserContext | { ok: false; error: string }): c is { ok: false; error: string } => 'ok' in c
const revalidate = () => {
  revalidatePath('/dashboard/configuracion')
  revalidatePath('/dashboard/equipo')
  revalidatePath('/', 'layout') // el menú depende de las capacidades
}

export async function createRole(input: unknown): Promise<Result<{ id: string }>> {
  const ctx = await guard()
  if (denied(ctx)) return ctx
  const parsed = roleSchema.safeParse(input)
  if (!parsed.success) return { ok: false, error: 'Revisa los campos marcados', fieldErrors: fieldErrors(parsed.error) }
  const supabase = await createClient()
  const { data, error } = await supabase
    .from('roles')
    .insert({ organization_id: ctx.organizationId, key: parsed.data.key, display_name: parsed.data.displayName, capabilities: parsed.data.capabilities, is_system: false })
    .select('id')
    .single()
  if (error) {
    if (error.code === '23505') {
      const msg = `Ya existe un rol con la clave ${parsed.data.key}`
      return { ok: false, error: msg, fieldErrors: { key: msg } }
    }
    return { ok: false, error: dbErrorMessage(error, 'No se pudo crear el rol') }
  }
  revalidate()
  return { ok: true, id: data.id }
}

export async function updateRole(id: string, input: unknown): Promise<Result> {
  const ctx = await guard()
  if (denied(ctx)) return ctx
  if (!isGuid(id)) return { ok: false, error: 'Rol no válido' }
  const parsed = roleUpdateSchema.safeParse(input)
  if (!parsed.success) return { ok: false, error: 'Revisa los campos marcados', fieldErrors: fieldErrors(parsed.error) }
  const supabase = await createClient()
  const { data, error } = await supabase
    .from('roles')
    .update({ display_name: parsed.data.displayName, capabilities: parsed.data.capabilities })
    .eq('organization_id', ctx.organizationId)
    .eq('id', id)
    .select('id')
  if (error) return { ok: false, error: error.code === 'P0001' ? error.message : dbErrorMessage(error, 'No se pudo guardar el rol') }
  if (!data.length) return { ok: false, error: 'No se encontró el rol' }
  revalidate()
  return { ok: true }
}

export async function deleteRole(id: string): Promise<Result> {
  const ctx = await guard()
  if (denied(ctx)) return ctx
  if (!isGuid(id)) return { ok: false, error: 'Rol no válido' }
  const supabase = await createClient()
  const { data: role } = await supabase.from('roles').select('is_system, display_name').eq('organization_id', ctx.organizationId).eq('id', id).maybeSingle()
  if (!role) return { ok: false, error: 'No se encontró el rol' }
  if (role.is_system) return { ok: false, error: 'Los roles del sistema no se borran' }
  const { count } = await supabase.from('users').select('id', { count: 'exact', head: true }).eq('role_id', id)
  if (count) return { ok: false, error: `No se puede borrar: ${count} ${count === 1 ? 'persona tiene' : 'personas tienen'} el rol ${role.display_name}` }
  const { data, error } = await supabase.from('roles').delete().eq('organization_id', ctx.organizationId).eq('id', id).select('id')
  if (error) return { ok: false, error: dbErrorMessage(error, 'No se pudo borrar el rol') }
  if (!data.length) return { ok: false, error: 'No se pudo borrar el rol' }
  revalidate()
  return { ok: true }
}
