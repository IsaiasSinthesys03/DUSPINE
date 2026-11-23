import Link from "next/link"
import { Lock } from "lucide-react"
import { Button } from "@/components/ui/button"

export function NoPermission() {
  return (
    <div className="flex h-full min-h-[60vh] flex-col items-center justify-center gap-4 text-center">
      <div className="flex h-14 w-14 items-center justify-center rounded-2xl bg-muted">
        <Lock className="h-7 w-7 text-muted-foreground" aria-hidden="true" />
      </div>
      <p className="text-base font-medium">No tienes permiso para ver esta sección</p>
      <Button asChild variant="outline">
        <Link href="/dashboard">Volver al tablero</Link>
      </Button>
    </div>
  )
}
