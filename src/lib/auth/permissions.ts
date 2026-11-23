import 'server-only'
import { createClient } from '@/lib/supabase/server'

export type UserContext = {
  userId: string
  organizationId: string
  fullName: string
  role: string
  capabilities: string[]
}

/**
 * Usuario actual con su organización, rol y permisos (roles.capabilities como text[]).
 * Devuelve null si no hay sesión o el usuario no tiene perfil.
 * M1 (fase 3) agrega hasPermission, requirePagePermission y PermissionError.
 */
export async function getCurrentUserContext(): Promise<UserContext | null> {
  const supabase = await createClient()
  const {
    data: { user },
  } = await supabase.auth.getUser()
  if (!user) return null

  const { data } = await supabase
    .from('users')
    .select('organization_id, full_name, role:roles(display_name, capabilities)')
    .eq('id', user.id)
    .single()

  if (!data?.organization_id) return null

  const rawRole: unknown = Array.isArray(data.role) ? data.role[0] : data.role
  const role = rawRole as { display_name?: string; capabilities?: unknown } | null
  const capabilities = Array.isArray(role?.capabilities)
    ? role.capabilities.filter((c): c is string => typeof c === 'string')
    : []

  return {
    userId: user.id,
    organizationId: data.organization_id,
    fullName: data.full_name || user.email || 'Usuario',
    role: role?.display_name ?? '',
    capabilities,
  }
}

/** Indica si el usuario actual tiene el permiso indicado (p. ej. 'datos.cargar'). */
export async function checkPermission(permission: string): Promise<boolean> {
  const ctx = await getCurrentUserContext()
  return ctx?.capabilities.includes(permission) ?? false
}

/** Para Server Actions: lanza un error si falta el permiso. */
export async function requirePermission(permission: string) {
  if (!(await checkPermission(permission))) {
    throw new Error(`Falta el permiso '${permission}'`)
  }
}
