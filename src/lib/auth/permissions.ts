import 'server-only'
import { cache, type ReactElement } from 'react'
import { createElement } from 'react'
import { createClient } from '@/lib/supabase/server'
import { NoPermission } from '@/components/layout/no-permission'
import { NoConnection } from '@/components/layout/no-connection'
import { isNetworkError } from '@/lib/network-errors'
import {
  DbConnectionError,
  PermissionError,
  hasPermission,
  type Capability,
  type RoleKey,
  type UserContext,
} from '@/lib/auth/capabilities'

export { DbConnectionError, PermissionError, hasPermission }
export type { Capability, UserContext }

/**
 * Usuario actual con su organización, rol y permisos.
 * Una sola consulta (users + roles + organizations) y cache() para ejecutarse una vez por petición.
 * Devuelve null si no hay sesión, si no existe en public.users o si is_active = false.
 */
export const getCurrentUserContext = cache(async (): Promise<UserContext | null> => {
  const supabase = await createClient()
  const {
    data: { user },
    error: authError,
  } = await supabase.auth.getUser()
  // Un corte de red no es "sin sesión": se distingue para mostrar el mensaje de conexión
  if (!user && isNetworkError(authError)) throw new DbConnectionError()
  if (!user) return null

  const { data, error } = await supabase
    .from('users')
    .select(
      'organization_id, full_name, email, is_active, role:roles(key, display_name, capabilities), organization:organizations(name)'
    )
    .eq('id', user.id)
    .maybeSingle()
  if (error && isNetworkError(error)) throw new DbConnectionError()

  if (!data || !data.is_active || !data.role) return null

  return {
    userId: user.id,
    organizationId: data.organization_id,
    organizationName: data.organization?.name ?? '',
    fullName: data.full_name,
    email: data.email,
    role: { key: data.role.key as RoleKey, displayName: data.role.display_name },
    capabilities: data.role.capabilities ?? [],
  }
})

/** Para Server Actions: devuelve el contexto o lanza PermissionError. */
export async function requirePermission(cap: Capability): Promise<UserContext> {
  const ctx = await getCurrentUserContext()
  if (!ctx || !hasPermission(ctx, cap)) throw new PermissionError(cap)
  return ctx
}

export type PagePermissionResult =
  | { ok: true; ctx: UserContext }
  | { ok: false; element: ReactElement }

/**
 * Para páginas: si falta el permiso devuelve <NoPermission /> para renderizarlo.
 * Uso: const r = await requirePagePermission('datos.cargar'); if (!r.ok) return r.element
 */
export async function requirePagePermission(cap: Capability): Promise<PagePermissionResult> {
  let ctx: UserContext | null
  try {
    ctx = await getCurrentUserContext()
  } catch (err) {
    if (err instanceof DbConnectionError) return { ok: false, element: createElement(NoConnection) }
    throw err
  }
  if (!ctx || !hasPermission(ctx, cap)) {
    return { ok: false, element: createElement(NoPermission) }
  }
  return { ok: true, ctx }
}
