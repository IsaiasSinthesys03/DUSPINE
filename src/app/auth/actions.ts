"use server"

import { revalidatePath } from "next/cache"
import { redirect } from "next/navigation"
import { createClient } from "@/lib/supabase/server"

// La validación con zod y el parámetro "redirect" se completan en M1 (fase 3)
export async function login(formData: FormData) {
  const supabase = await createClient()

  const email = String(formData.get("email") ?? "")
  const password = String(formData.get("password") ?? "")

  const { error } = await supabase.auth.signInWithPassword({ email, password })

  if (error) {
    redirect("/login?error=Correo o contraseña incorrectos")
  }

  revalidatePath("/", "layout")
  redirect("/dashboard")
}

export async function signout() {
  const supabase = await createClient()
  await supabase.auth.signOut()
  revalidatePath("/", "layout")
  redirect("/login")
}
