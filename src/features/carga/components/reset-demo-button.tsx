"use client"

import { clientActionError } from "@/lib/network-errors"
import { useState, useTransition } from "react"
import { Loader2, RotateCcw } from "lucide-react"
import { toast } from "sonner"
import { Button } from "@/components/ui/button"
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { resetDemoData } from "../actions"

export function ResetDemoButton() {
  const [open, setOpen] = useState(false)
  const [text, setText] = useState("")
  const [pending, startTransition] = useTransition()

  function handleConfirm() {
    startTransition(async () => {
      let r: Awaited<ReturnType<typeof resetDemoData>>
      try {
        r = await resetDemoData(text)
      } catch (err) {
        r = { ok: false, error: clientActionError(err) }
      }
      if (!r.ok) {
        toast.error(r.error ?? "No se pudieron reiniciar los datos")
        return
      }
      toast.success("Se borraron programa, incidencias, documentos, historial y métricas")
      setOpen(false)
      setText("")
    })
  }

  return (
    <Dialog
      open={open}
      onOpenChange={(v) => {
        setOpen(v)
        if (!v) setText("")
      }}
    >
      <DialogTrigger asChild>
        <Button variant="outline" className="border-destructive/40 text-destructive hover:bg-destructive/10 hover:text-destructive">
          <RotateCcw className="mr-2 h-4 w-4" aria-hidden="true" />
          Reiniciar datos de demostración
        </Button>
      </DialogTrigger>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Reiniciar datos de demostración</DialogTitle>
          <DialogDescription>
            Se borran el programa de obra, las incidencias, los documentos y sus archivos, el historial de cargas y
            las métricas. No se borran obras, usuarios ni roles.
          </DialogDescription>
        </DialogHeader>
        <div className="grid gap-2">
          <Label htmlFor="reset-confirm">Escribe REINICIAR para confirmar</Label>
          <Input id="reset-confirm" value={text} onChange={(e) => setText(e.target.value)} autoComplete="off" />
        </div>
        <DialogFooter>
          <Button variant="outline" onClick={() => setOpen(false)}>
            Cancelar
          </Button>
          <Button variant="destructive" onClick={handleConfirm} disabled={pending || text !== "REINICIAR"}>
            {pending && <Loader2 className="mr-2 h-4 w-4 animate-spin" aria-hidden="true" />}
            Reiniciar
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
