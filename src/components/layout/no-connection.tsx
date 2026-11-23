"use client"

import { useTransition } from "react"
import { useRouter } from "next/navigation"
import { Loader2, WifiOff } from "lucide-react"
import { Button } from "@/components/ui/button"
import { NO_DB_CONNECTION } from "@/lib/network-errors"

/** Pantalla para cortes de red con Supabase: en lugar de mandar al login o decir "sin permiso". */
export function NoConnection() {
  const router = useRouter()
  const [pending, start] = useTransition()
  return (
    <div className="flex h-full min-h-[60vh] flex-col items-center justify-center gap-4 text-center" data-testid="no-connection">
      <div className="flex h-14 w-14 items-center justify-center rounded-2xl bg-muted">
        <WifiOff className="h-7 w-7 text-muted-foreground" aria-hidden="true" />
      </div>
      <p className="text-base font-medium" role="alert">
        {NO_DB_CONNECTION}
      </p>
      <p className="max-w-sm text-sm text-muted-foreground">La base de datos está en Supabase (nube). Revisa el internet y vuelve a intentar.</p>
      <Button variant="outline" disabled={pending} onClick={() => start(() => router.refresh())}>
        {pending && <Loader2 className="mr-2 h-4 w-4 animate-spin" aria-hidden="true" />}
        Reintentar
      </Button>
    </div>
  )
}
