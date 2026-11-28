'use server'

import { revalidatePath } from 'next/cache'
import { createClient as createSupabase } from '@supabase/supabase-js'
import { createClient } from '@/lib/supabase/server'
import { getCurrentUserContext, PermissionError, requirePermission } from '@/lib/auth/permissions'
import { dbErrorMessage } from '@/lib/network-errors'
import { fieldErrors, orgSchema, passwordChangeSchema, profileSchema } from '@/features/equipo/schemas'

// Organización, perfil y contraseña (docs/modulos/M11_USUARIOS_ROLES_CONFIG.md §2).

export type Result = { ok: true } | { ok: false; error: string; fieldErrors?: Record<string, string> }

export async function updateOrganization(input: unknown): Promise<Result> {
  let ctx
  try {
    ctx = await requirePermission('config.editar')
  } catch (err) {
    if (err instanceof PermissionError) return { ok: false, error: err.message }
    throw err
  }
  const parsed = orgSchema.safeParse(input)
  if (!parsed.success) return { ok: false, error: 'Revisa los campos marcados', fieldErrors: fieldErrors(parsed.error) }
  const supabase = await createClient()
  const { data, error } = await supabase.from('organizations').update({ name: parsed.data.name, updated_at: new Date().toISOString() }).eq('id', ctx.organizationId).select('id')
  if (error) return { ok: false, error: dbErrorMessage(error, 'No se pudo guardar') }
  if (!data.length) return { ok: false, error: 'No se pudo guardar la organización' }
  revalidatePath('/', 'layout')
  return { ok: true }
}

/** Perfil propio: lo puede usar cualquier usuario (también con contraseña temporal pendiente). */
export async function updateProfile(input: unknown): Promise<Result> {
  const ctx = await getCurrentUserContext()
  if (!ctx) return { ok: false, error: 'Tu sesión terminó. Vuelve a iniciar sesión.' }
  const parsed = profileSchema.safeParse(input)
  if (!parsed.success) return { ok: false, error: 'Revisa los campos marcados', fieldErrors: fieldErrors(parsed.error) }
  const supabase = await createClient()
  const { data, error } = await supabase
    .from('users')
    .update({ full_name: parsed.data.fullName, phone: parsed.data.phone ?? null })
    .eq('id', ctx.userId)
    .select('id')
  if (error) return { ok: false, error: dbErrorMessage(error, 'No se pudo guardar el perfil') }
  if (!data.length) return { ok: false, error: 'No se pudo guardar el perfil' }
  revalidatePath('/', 'layout')
  return { ok: true }
}

/**
 * Cambio de contraseña con la actual (también la temporal). La actual se comprueba con un cliente
 * aparte, sin cookies, para no tocar la sesión del navegador. Al terminar se quita la marca de
 * contraseña temporal.
 */
export async function changePassword(input: unknown): Promise<Result> {
  const ctx = await getCurrentUserContext()
  if (!ctx) return { ok: false, error: 'Tu sesión terminó. Vuelve a iniciar sesión.' }
  const parsed = passwordChangeSchema.safeParse(input)
  if (!parsed.success) return { ok: false, error: 'Revisa los campos marcados', fieldErrors: fieldErrors(parsed.error) }

  const probe = createSupabase(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!, {
    auth: { persistSession: false, autoRefreshToken: false },
  })
  const check = await probe.auth.signInWithPassword({ email: ctx.email, password: parsed.data.current })
  if (check.error) return { ok: false, error: 'La contraseña actual no es correcta', fieldErrors: { current: 'La contraseña actual no es correcta' } }
  await probe.auth.signOut({ scope: 'local' })

  const supabase = await createClient()
  const { error } = await supabase.auth.updateUser({ password: parsed.data.next })
  if (error) return { ok: false, error: `No se pudo cambiar la contraseña: ${error.message}` }
  const { error: flagError } = await supabase.from('users').update({ must_change_password: false }).eq('id', ctx.userId)
  if (flagError) return { ok: false, error: dbErrorMessage(flagError, 'Se cambió la contraseña pero no se quitó el aviso') }
  revalidatePath('/', 'layout')
  return { ok: true }
}
