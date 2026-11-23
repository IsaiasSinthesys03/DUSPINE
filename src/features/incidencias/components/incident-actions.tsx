"use client"

import { useState, useTransition } from "react"
import { useRouter } from "next/navigation"
import { Loader2, Send } from "lucide-react"
import { toast } from "sonner"
import { Button } from "@/components/ui/button"
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { Textarea } from "@/components/ui/textarea"
import { getLabelForStatus } from "@/lib/enum-labels"
import { addComment, assignIncident, changeIncidentStatus, updateIncidentCosts } from "../actions"
import type { Transition } from "../transitions"
import { withRole } from "../format"

const money = new Intl.NumberFormat("es-MX", { style: "currency", currency: "MXN", minimumFractionDigits: 2 })

/** Botones de cambio de estado; los que piden motivo o costo real abren un diálogo (M8 §4.3). */
export function StatusActions({ incidentId, transitions }: { incidentId: string; transitions: Transition[] }) {
  const router = useRouter()
  const [pending, startTransition] = useTransition()
  const [active, setActive] = useState<Transition | null>(null)
  const [reason, setReason] = useState("")
  const [cost, setCost] = useState("")
  const [error, setError] = useState<string | null>(null)

  const run = (t: Transition, extra: { reason?: string; actualCost?: string } = {}) =>
    startTransition(async () => {
      const r = await changeIncidentStatus(incidentId, { to: t.to, ...extra })
      if (!r.ok) {
        setError(r.fieldErrors?.reason ?? r.error)
        toast.error(r.error)
        return
      }
      toast.success(`Estado: ${getLabelForStatus(t.to)}`)
      setActive(null)
      setReason("")
      setCost("")
      setError(null)
      router.refresh()
    })

  if (transitions.length === 0) return null
  return (
    <div className="flex flex-wrap items-center gap-2" data-testid="status-actions">
      {transitions.map((t) => (
        <div key={t.action} className="flex flex-col">
          <Button
            variant={t.action === "rechazar" ? "outline" : "default"}
            className="h-11"
            disabled={pending || !!t.disabledReason}
            onClick={() => (t.needsReason || t.allowsActualCost ? setActive(t) : run(t))}
          >
            {t.label}
          </Button>
          {t.disabledReason && <span className="mt-1 text-xs text-muted-foreground">{t.disabledReason}</span>}
        </div>
      ))}

      <Dialog open={!!active} onOpenChange={(o) => !o && (setActive(null), setError(null))}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>{active?.label}</DialogTitle>
            <DialogDescription>
              {active?.needsReason ? "El motivo queda en el historial de la incidencia." : "El costo real es opcional."}
            </DialogDescription>
          </DialogHeader>
          {active?.needsReason && (
            <div className="grid gap-1.5">
              <Label htmlFor="reason">Motivo*</Label>
              <Textarea id="reason" value={reason} onChange={(e) => setReason(e.target.value)} rows={3} maxLength={500} />
              <p className="text-xs text-muted-foreground">De 5 a 500 caracteres.</p>
            </div>
          )}
          {active?.allowsActualCost && (
            <div className="grid gap-1.5">
              <Label htmlFor="actualCost">Costo real (MXN)</Label>
              <Input id="actualCost" value={cost} onChange={(e) => setCost(e.target.value)} inputMode="decimal" className="h-11" />
            </div>
          )}
          {error && (
            <p role="alert" className="text-sm text-destructive">
              {error}
            </p>
          )}
          <DialogFooter>
            <Button variant="outline" onClick={() => setActive(null)}>
              Cancelar
            </Button>
            <Button disabled={pending} onClick={() => active && run(active, { reason, actualCost: cost })}>
              {pending && <Loader2 className="mr-2 h-4 w-4 animate-spin" aria-hidden="true" />}
              Confirmar
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  )
}

/** Asignación a un miembro del equipo de la obra (solo gestión). */
export function AssignControl({
  incidentId,
  current,
  options,
}: {
  incidentId: string
  current: string | null
  options: { id: string; name: string; role: string }[]
}) {
  const router = useRouter()
  const [pending, startTransition] = useTransition()
  return (
    <div className="flex items-center gap-2">
      <label htmlFor="assign" className="text-sm text-muted-foreground">
        Asignado:
      </label>
      <select
        id="assign"
        className="h-11 min-w-0 flex-1 rounded-md border bg-background px-3 text-sm sm:flex-none"
        defaultValue={current ?? ""}
        disabled={pending}
        onChange={(e) =>
          startTransition(async () => {
            const value = e.target.value || null
            const r = await assignIncident(incidentId, value)
            if (!r.ok) return void toast.error(r.error)
            toast.success(value ? `Asignada a ${options.find((o) => o.id === value)?.name}` : "Sin asignar")
            router.refresh()
          })
        }
      >
        <option value="">Sin asignar</option>
        {options.map((o) => (
          <option key={o.id} value={o.id}>
            {withRole(o.name, o.role)}
          </option>
        ))}
      </select>
      {pending && <Loader2 className="h-4 w-4 animate-spin" aria-label="Guardando" />}
    </div>
  )
}

/** Costos estimado y real (solo gestión, RF-M8-12). */
export function CostsControl({ incidentId, estimated, actual }: { incidentId: string; estimated: number; actual: number | null }) {
  const router = useRouter()
  const [pending, startTransition] = useTransition()
  const [open, setOpen] = useState(false)
  const [est, setEst] = useState(String(estimated))
  const [act, setAct] = useState(actual === null ? "" : String(actual))
  const [error, setError] = useState<string | null>(null)

  return (
    <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-sm" data-testid="incident-costs">
      <span>
        Costo estimado <strong className="tabular-nums">{money.format(estimated)}</strong>
      </span>
      <span>
        Costo real <strong className="tabular-nums">{actual === null ? "—" : money.format(actual)}</strong>
      </span>
      <Button variant="link" className="h-auto p-0" onClick={() => setOpen(true)}>
        Editar costos
      </Button>
      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Costos de la incidencia</DialogTitle>
            <DialogDescription>Cada cambio queda en el historial.</DialogDescription>
          </DialogHeader>
          <div className="grid gap-1.5">
            <Label htmlFor="est">Costo estimado (MXN)</Label>
            <Input id="est" value={est} onChange={(e) => setEst(e.target.value)} inputMode="decimal" className="h-11" />
          </div>
          <div className="grid gap-1.5">
            <Label htmlFor="act">Costo real (MXN)</Label>
            <Input id="act" value={act} onChange={(e) => setAct(e.target.value)} inputMode="decimal" className="h-11" />
          </div>
          {error && (
            <p role="alert" className="text-sm text-destructive">
              {error}
            </p>
          )}
          <DialogFooter>
            <Button variant="outline" onClick={() => setOpen(false)}>
              Cancelar
            </Button>
            <Button
              disabled={pending}
              onClick={() =>
                startTransition(async () => {
                  const r = await updateIncidentCosts(incidentId, { estimatedCost: est, actualCost: act })
                  if (!r.ok) return setError(Object.values(r.fieldErrors ?? {})[0] ?? r.error)
                  toast.success("Costos guardados")
                  setOpen(false)
                  setError(null)
                  router.refresh()
                })
              }
            >
              Guardar
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  )
}

/** Formulario de comentario (los comentarios no se editan ni se borran). */
export function CommentForm({ incidentId }: { incidentId: string }) {
  const router = useRouter()
  const [pending, startTransition] = useTransition()
  const [body, setBody] = useState("")
  const [error, setError] = useState<string | null>(null)

  return (
    <form
      className="grid gap-2"
      onSubmit={(e) => {
        e.preventDefault()
        startTransition(async () => {
          const r = await addComment(incidentId, body)
          if (!r.ok) return setError(r.error)
          setBody("")
          setError(null)
          router.refresh()
        })
      }}
    >
      <Label htmlFor="comment" className="sr-only">
        Comentario
      </Label>
      <Textarea
        id="comment"
        value={body}
        onChange={(e) => setBody(e.target.value)}
        placeholder="Escribe un comentario"
        rows={2}
        maxLength={1000}
        className="text-base sm:text-sm"
      />
      {error && (
        <p role="alert" className="text-sm text-destructive">
          {error}
        </p>
      )}
      <Button type="submit" className="h-11 justify-self-end" disabled={pending || !body.trim()}>
        <Send className="mr-2 h-4 w-4" aria-hidden="true" />
        Comentar
      </Button>
    </form>
  )
}
