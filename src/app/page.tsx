import { redirect } from "next/navigation"
import { createClient } from "@/lib/supabase/server"

// Con sesión → tablero; sin sesión → login
export default async function HomePage() {
  const supabase = await createClient()
  const {
    data: { user },
  } = await supabase.auth.getUser()
  redirect(user ? "/dashboard" : "/login")
}
