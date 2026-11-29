"use client"

import { useRealtimeRefresh, type RealtimeSub } from "./use-realtime-refresh"

/** Componente para páginas de servidor: refresca la página cuando cambian estas tablas. */
export function RealtimeRefresh({ subs, debounceMs }: { subs: RealtimeSub[]; debounceMs?: number }) {
  const { live } = useRealtimeRefresh(subs, { debounceMs })
  return <span hidden data-testid="realtime-page" data-live={live ? "1" : "0"} />
}
