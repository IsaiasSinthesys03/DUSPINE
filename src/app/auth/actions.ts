"use server"

import { revalidatePath } from "next/cache"
import { redirect } from "next/navigation"
import { createClient } from "@/lib/supabase/server"
import { loginSchema, safeRedirect } from "@/lib/auth/login-schema"

// email se devuelve para conservarlo: React 19 reinicia el formulario al terminar la acción
export type LoginState = { error: string | null; email?: string }

const INVALID_CREDENTIALS = "Correo o contraseña incorrectos"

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
  const { error } = await supabase.auth.signInWithPassword(parsed.data)
  if (error) return { error: INVALID_CREDENTIALS, email }

  revalidatePath("/", "layout")
  redirect(safeRedirect(formData.get("redirect")))
}

export async function signout() {
  const supabase = await createClient()
  await supabase.auth.signOut()
  revalidatePath("/", "layout")
  redirect("/login")
}
