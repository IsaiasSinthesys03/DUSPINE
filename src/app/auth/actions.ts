"use server"

import { revalidatePath } from "next/cache"
import { redirect } from "next/navigation"
import { createClient } from "@/lib/supabase/server"
import { loginSchema, safeRedirect } from "@/lib/auth/login-schema"

// email se devuelve para conservarlo: React 19 reinicia el formulario al terminar la acción
export type LoginState = { error: string | null; email?: string }

const INVALID_CREDENTIALS = "Correo o contraseña incorrectos"
const INACTIVE_ACCOUNT = "Tu cuenta no está activa"

/**
 * Inicio de sesión con validación zod. Los errores se devuelven como estado
 * (useActionState) para mostrarlos sin recargar la página ni perder lo escrito.
 */
export async function login(_prev: LoginState, formData: FormData): Promise<LoginState> {
  const parsed = loginSchema.safeParse({
    email: formData.get("email"),
    password: formData.get("password"),
  })
  const email = String(formData.get("email") ?? "").slice(0, 200)
  if (!parsed.success) return { error: INVALID_CREDENTIALS, email }

  const supabase = await createClient()
  const { data, error } = await supabase.auth.signInWithPassword(parsed.data)
  // Cuenta desactivada por el gerente: Supabase Auth la bloquea (ban) y además se revisa is_active
  if (error) return { error: /banned/i.test(error.message) ? INACTIVE_ACCOUNT : INVALID_CREDENTIALS, email }
  const { data: profile } = await supabase.from("users").select("is_active").eq("id", data.user.id).maybeSingle()
  if (!profile?.is_active) {
    await supabase.auth.signOut()
    return { error: INACTIVE_ACCOUNT, email }
  }

  revalidatePath("/", "layout")
  redirect(safeRedirect(formData.get("redirect")))
}

export async function signout() {
  const supabase = await createClient()
  await supabase.auth.signOut()
  revalidatePath("/", "layout")
  redirect("/login")
}
