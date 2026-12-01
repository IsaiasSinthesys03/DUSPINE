"use client"

import { useState } from "react"
import { RefreshCw } from "lucide-react"
import { Button } from "@/components/ui/button"
import { useRealtimeRefresh, type RealtimeSub } from "./use-realtime-refresh"

/**
 * Para páginas de servidor: cuando cambian estas tablas muestra "Hay cambios nuevos · Actualizar"
 * (M12 §3). El botón recarga la página; es la forma de refresco que siempre se aplica en
 * `npm start` (router.refresh() a veces se quedaba con la página de antes, Fase 17).
 * Va fijo debajo del encabezado para no mover el contenido.
 */
export function RealtimeRefresh({ subs, debounceMs }: { subs: RealtimeSub[]; debounceMs?: number }) {
  const [changed, setChanged] = useState(false)
  const [reloading, setReloading] = useState(false)
  const { live } = useRealtimeRefresh(subs, { debounceMs, onEvent: () => setChanged(true) })
  return (
    <>
      <span hidden data-testid="realtime-page" data-live={live ? "1" : "0"} />
      {changed && (
        <div
          role="status"
          data-testid="realtime-banner"
          className="fixed left-1/2 top-[4.5rem] z-40 flex -translate-x-1/2 items-center gap-3 rounded-full border border-sky-300 bg-sky-50 py-1.5 pl-4 pr-1.5 text-sm text-sky-900 shadow-md dark:border-sky-800 dark:bg-sky-950 dark:text-sky-100"
        >
          <span>Hay cambios nuevos</span>
          <Button
            size="sm"
            className="h-8 rounded-full"
            disabled={reloading}
            onClick={() => {
              setReloading(true)
              window.location.reload()
            }}
          >
            <RefreshCw className="mr-1.5 h-3.5 w-3.5" aria-hidden="true" />
            Actualizar
          </Button>
        </div>
      )}
    </>
  )
}
