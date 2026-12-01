"use client"

// Avisos en vivo con Supabase Realtime (docs/modulos/M12_TIEMPO_REAL_NOTIFICACIONES.md §4).
// Se suscribe con la sesión del usuario: la RLS (y los privilegios por columna) deciden qué recibe.
// Los eventos seguidos se agrupan en una sola llamada a onEvent; quien usa el hook decide qué hacer
// (la campana recarga su lista; las páginas muestran "Hay cambios nuevos · Actualizar"). No se
// refresca la página sola: en `npm start` router.refresh() no siempre aplicaba la página nueva
// (Fase 17). Si se corta la red, supabase-js reintenta solo; al volver a "online" se reconecta y
// avisa de lo que pudo cambiar mientras no había red.
import { useEffect, useRef, useState } from "react"
import type { RealtimeChannel } from "@supabase/supabase-js"
import { createClient } from "@/lib/supabase/client"
import { createBatcher } from "./debounce"

export type RealtimeSub = { table: string; event?: "*" | "INSERT" | "UPDATE" | "DELETE"; filter?: string }

export function useRealtimeRefresh(subs: RealtimeSub[], opts: { debounceMs?: number; onEvent?: () => void } = {}): { live: boolean } {
  const [live, setLive] = useState(false)
  const key = JSON.stringify(subs)
  const onEvent = useRef(opts.onEvent)
  useEffect(() => {
    onEvent.current = opts.onEvent
  }, [opts.onEvent])

  useEffect(() => {
    const supabase = createClient()
    const batcher = createBatcher(opts.debounceMs ?? 1000, () => onEvent.current?.())
    let channel: RealtimeChannel | null = null
    let disposed = false

    const subscribe = (): RealtimeChannel | null => {
      if (disposed) return null
      const ch = supabase.channel(`rt:${key}:${Math.random().toString(36).slice(2)}`)
      for (const s of JSON.parse(key) as RealtimeSub[]) {
        ch.on("postgres_changes", { event: s.event ?? "*", schema: "public", table: s.table, ...(s.filter ? { filter: s.filter } : {}) }, () => batcher.push())
      }
      ch.subscribe((status) => {
        if (disposed) return
        setLive(status === "SUBSCRIBED")
        // Cortes: supabase-js reintenta solo; si el canal quedó cerrado o con error, se vuelve a crear
        if (status === "CHANNEL_ERROR" || status === "TIMED_OUT" || status === "CLOSED") {
          setTimeout(() => {
            if (disposed || channel !== ch) return
            void supabase.removeChannel(ch)
            channel = subscribe()
          }, 3000)
        }
      })
      return ch
    }

    // Realtime necesita el token del usuario para aplicar la RLS
    void supabase.auth.getSession().then(({ data }) => {
      if (data.session) supabase.realtime.setAuth(data.session.access_token)
      channel = subscribe()
    })

    const offline = () => setLive(false)
    const online = () => {
      if (channel) void supabase.removeChannel(channel)
      channel = subscribe()
      onEvent.current?.() // lo que pudo cambiar mientras no había red
    }
    window.addEventListener("offline", offline)
    window.addEventListener("online", online)
    return () => {
      disposed = true
      batcher.cancel()
      window.removeEventListener("offline", offline)
      window.removeEventListener("online", online)
      if (channel) void supabase.removeChannel(channel)
    }
  }, [key, opts.debounceMs])

  return { live }
}
