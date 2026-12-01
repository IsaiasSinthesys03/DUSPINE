"use client"

import { createContext, useCallback, useContext, useEffect, useMemo, useState } from "react"
import { User } from "@supabase/supabase-js"
import { createClient } from "@/lib/supabase/client"
import { Database } from "@/types/supabase"

// Perfil de users con su rol (nombre y permisos)
type UserProfile = Pick<Database["public"]["Tables"]["users"]["Row"], "id" | "organization_id" | "full_name"> & {
  role: { display_name: string; capabilities: unknown } | null
}

type AuthContextType = {
  user: User | null
  profile: UserProfile | null
  loading: boolean
  signOut: () => Promise<void>
  /** Vuelve a leer el perfil (por ejemplo, después de guardar "Mi perfil"). */
  refreshProfile: () => Promise<void>
}

const AuthContext = createContext<AuthContextType>({
  user: null,
  profile: null,
  loading: true,
  signOut: async () => {},
  refreshProfile: async () => {},
})

// El contexto se lee una vez al cargar y después solo cuando cambia la sesión (onAuthStateChange)
// o cuando se llama refreshProfile(). Antes el efecto dependía del perfil que él mismo
// actualizaba y consultaba `users` sin parar (~480 consultas por minuto por pestaña).
export const AuthProvider = ({ children }: { children: React.ReactNode }) => {
  const [user, setUser] = useState<User | null>(null)
  const [profile, setProfile] = useState<UserProfile | null>(null)
  const [loading, setLoading] = useState(true)
  const supabase = useMemo(() => createClient(), [])

  const loadProfile = useCallback(
    async (userId: string | null) => {
      if (!userId) return setProfile(null)
      const { data } = await supabase
        .from("users")
        .select("id, organization_id, full_name, role:roles(display_name, capabilities)")
        .eq("id", userId)
        .single()
      setProfile(data as UserProfile | null)
    },
    [supabase]
  )

  useEffect(() => {
    let active = true
    void supabase.auth.getSession().then(async ({ data: { session } }) => {
      if (!active) return
      setUser(session?.user ?? null)
      await loadProfile(session?.user?.id ?? null)
      if (active) setLoading(false)
    })

    const {
      data: { subscription },
    } = supabase.auth.onAuthStateChange((event, session) => {
      setUser(session?.user ?? null)
      // TOKEN_REFRESHED e INITIAL_SESSION no cambian el perfil; solo se relee al entrar, al salir
      // o cuando cambian los datos del usuario
      if (event === "SIGNED_IN" || event === "SIGNED_OUT" || event === "USER_UPDATED") {
        void loadProfile(session?.user?.id ?? null)
      }
    })

    return () => {
      active = false
      subscription.unsubscribe()
    }
  }, [supabase, loadProfile])

  const signOut = useCallback(async () => {
    await supabase.auth.signOut()
    setUser(null)
    setProfile(null)
  }, [supabase])

  const refreshProfile = useCallback(() => loadProfile(user?.id ?? null), [loadProfile, user])

  return (
    <AuthContext.Provider value={{ user, profile, loading, signOut, refreshProfile }}>
      {children}
    </AuthContext.Provider>
  )
}

export const useUser = () => {
  return useContext(AuthContext)
}
