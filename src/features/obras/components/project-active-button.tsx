"use client"

import { useState, useTransition } from "react"
import { useRouter } from "next/navigation"
import { toast } from "sonner"
import { Button } from "@/components/ui/button"
import { ConfirmDialog } from "@/components/ui/confirm-dialog"
import { setProjectActive } from "../actions"

/** Desactivar / reactivar obra (M7 §2: las obras no se borran). */
export function ProjectActiveButton({ projectId, code, isActive }: { projectId: string; code: string; isActive: boolean }) {
  const router = useRouter()
  const [open, setOpen] = useState(false)
  const [pending, startTransition] = useTransition()

  const run = () =>
    startTransition(async () => {
      const r = await setProjectActive(projectId, !isActive)
      if (!r.ok) return void toast.error(r.error)
      toast.success(isActive ? `Obra ${code} desactivada` : `Obra ${code} reactivada`)
      router.refresh()
    })

  if (!isActive) {
    return (
      <Button variant="outline" className="h-11" disabled={pending} onClick={run}>
        Reactivar obra
      </Button>
    )
  }
  return (
    <>
      <Button variant="outline" className="h-11 text-destructive" disabled={pending} onClick={() => setOpen(true)}>
        Desactivar obra
      </Button>
      <ConfirmDialog
        open={open}
        onOpenChange={setOpen}
        title={`¿Desactivar la obra ${code}?`}
        description="La obra dejará de verse en el tablero. Sus datos se conservan."
        confirmLabel="Desactivar"
        variant="destructive"
        onConfirm={run}
      />
    </>
  )
}
