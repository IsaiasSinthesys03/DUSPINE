"use client"

import { useState, useTransition } from "react"
import { useRouter } from "next/navigation"
import { Loader2, UserPlus } from "lucide-react"
import { toast } from "sonner"
import { Button } from "@/components/ui/button"
import { Checkbox } from "@/components/ui/checkbox"
import { ConfirmDialog } from "@/components/ui/confirm-dialog"
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog"
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table"
import { addProjectMembers, removeProjectMember } from "../actions"
import { removalBlocker } from "../costs"
import type { AssignableUser, MemberRow } from "../queries"

const dateFmt = new Intl.DateTimeFormat("es-MX", { timeZone: "America/Mexico_City", dateStyle: "short" })

/** Pestaña Equipo del detalle de obra (M7 §3.4). */
export function TeamTab({
  projectId,
  code,
  members,
  assignable,
  canManage,
}: {
  projectId: string
  code: string
  members: MemberRow[]
  assignable: AssignableUser[]
  canManage: boolean
}) {
  const router = useRouter()
  const [pending, startTransition] = useTransition()
  const [open, setOpen] = useState(false)
  const [selected, setSelected] = useState<string[]>([])
  const [toRemove, setToRemove] = useState<MemberRow | null>(null)

  const add = () =>
    startTransition(async () => {
      const r = await addProjectMembers(projectId, selected)
      if (!r.ok) return void toast.error(r.error)
      toast.success(`Se asignaron ${r.added} ${r.added === 1 ? "persona" : "personas"} a la obra ${code}`)
      setOpen(false)
      setSelected([])
      router.refresh()
    })

  const remove = (m: MemberRow) =>
    startTransition(async () => {
      const r = await removeProjectMember(projectId, m.userId)
      if (!r.ok) return void toast.error(r.error)
      toast.success(`${m.fullName} ya no está en la obra ${code}`)
      router.refresh()
    })

  return (
    <div className="space-y-3" data-testid="team-tab">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="text-sm text-muted-foreground">
          {members.length} {members.length === 1 ? "persona" : "personas"} en la obra {code}
        </p>
        {canManage && (
          <Button className="h-11" onClick={() => setOpen(true)} disabled={assignable.length === 0}>
            <UserPlus className="mr-2 h-4 w-4" aria-hidden="true" />
            Asignar personas
          </Button>
        )}
      </div>

      {members.length === 0 ? (
        <p className="py-6 text-center text-sm text-muted-foreground">Nadie está asignado a esta obra.</p>
      ) : (
        <div className="overflow-auto rounded-md border">
          <Table data-testid="team-table">
            <TableHeader>
              <TableRow>
                <TableHead>Nombre</TableHead>
                <TableHead className="hidden sm:table-cell">Correo</TableHead>
                <TableHead>Rol</TableHead>
                <TableHead className="hidden sm:table-cell">Asignado</TableHead>
                {canManage && <TableHead className="w-0" />}
              </TableRow>
            </TableHeader>
            <TableBody>
              {members.map((m) => {
                const blocker = removalBlocker(m.openAssigned)
                return (
                  <TableRow key={m.userId} data-testid="team-member">
                    <TableCell className="font-medium">
                      {m.fullName}
                      {!m.isActive && <span className="ml-2 text-xs text-muted-foreground">(desactivado)</span>}
                    </TableCell>
                    <TableCell className="hidden break-all sm:table-cell">{m.email}</TableCell>
                    <TableCell>{m.role}</TableCell>
                    <TableCell className="hidden whitespace-nowrap sm:table-cell">{dateFmt.format(new Date(m.assignedAt))}</TableCell>
                    {canManage && (
                      <TableCell>
                        <Button
                          variant="ghost"
                          size="sm"
                          className="h-9"
                          disabled={pending}
                          title={blocker ?? undefined}
                          onClick={() => (blocker ? toast.error(blocker) : setToRemove(m))}
                        >
                          Quitar
                        </Button>
                      </TableCell>
                    )}
                  </TableRow>
                )
              })}
            </TableBody>
          </Table>
        </div>
      )}

      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Asignar personas a la obra {code}</DialogTitle>
            <DialogDescription>Solo aparecen usuarios activos que no están en la obra.</DialogDescription>
          </DialogHeader>
          <ul className="max-h-72 space-y-1 overflow-auto">
            {assignable.map((u) => {
              const checked = selected.includes(u.userId)
              return (
                <li key={u.userId}>
                  <label className="flex min-h-11 cursor-pointer items-center gap-3 rounded-md px-2 hover:bg-muted">
                    <Checkbox
                      checked={checked}
                      onCheckedChange={(v) =>
                        setSelected((s) => (v ? [...s, u.userId] : s.filter((id) => id !== u.userId)))
                      }
                      aria-label={`Asignar a ${u.fullName}`}
                    />
                    <span className="text-sm">
                      <span className="font-medium">{u.fullName}</span>
                      <span className="text-muted-foreground"> · {u.role}</span>
                    </span>
                  </label>
                </li>
              )
            })}
          </ul>
          <DialogFooter>
            <Button variant="outline" onClick={() => setOpen(false)}>
              Cancelar
            </Button>
            <Button onClick={add} disabled={pending || selected.length === 0}>
              {pending && <Loader2 className="mr-2 h-4 w-4 animate-spin" aria-hidden="true" />}
              Asignar {selected.length || ""}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <ConfirmDialog
        open={!!toRemove}
        onOpenChange={(o) => !o && setToRemove(null)}
        title={`¿Quitar a ${toRemove?.fullName ?? ""} de la obra ${code}?`}
        description="Si es cabo, dejará de ver y registrar incidencias de esta obra. Sus datos y su historial se conservan."
        confirmLabel="Quitar"
        variant="destructive"
        onConfirm={() => toRemove && remove(toRemove)}
      />
    </div>
  )
}
