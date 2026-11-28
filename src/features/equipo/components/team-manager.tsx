"use client"

import { useState, useTransition } from "react"
import { useRouter } from "next/navigation"
import { Copy, Loader2, UserPlus } from "lucide-react"
import { toast } from "sonner"
import { Button } from "@/components/ui/button"
import { Checkbox } from "@/components/ui/checkbox"
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table"
import { clientActionError } from "@/lib/network-errors"
import { createUser, openAssignedCount, setUserActive, setUserProjects, updateUserRole } from "../actions"
import type { ProjectOption, RoleOption, TeamMember } from "../queries"

// Equipo (M11 §3.1): alta con contraseña temporal (se ve una sola vez), rol, obras y desactivación.

type Confirm = { member: TeamMember; active: boolean; openAssigned: number } | null

function ProjectChecks({ projects, value, onChange }: { projects: ProjectOption[]; value: string[]; onChange: (v: string[]) => void }) {
  return (
    <ul className="grid max-h-48 gap-1 overflow-auto">
      {projects.map((p) => (
        <li key={p.id}>
          <label className="flex min-h-10 cursor-pointer items-center gap-3 rounded-md px-2 hover:bg-muted">
            <Checkbox
              checked={value.includes(p.id)}
              onCheckedChange={(c) => onChange(c ? [...value, p.id] : value.filter((x) => x !== p.id))}
              aria-label={`Obra ${p.code}`}
            />
            <span className="text-sm">
              {p.code} · {p.name}
            </span>
          </label>
        </li>
      ))}
    </ul>
  )
}

export function TeamManager({
  members,
  roles,
  projects,
  currentUserId,
}: {
  members: TeamMember[]
  roles: RoleOption[]
  projects: ProjectOption[]
  currentUserId: string
}) {
  const router = useRouter()
  const [pending, start] = useTransition()
  const [adding, setAdding] = useState(false)
  const [form, setForm] = useState({ fullName: "", email: "", roleId: "", projectIds: [] as string[] })
  const [errors, setErrors] = useState<Record<string, string>>({})
  const [created, setCreated] = useState<{ name: string; email: string; password: string } | null>(null)
  const [editingProjects, setEditingProjects] = useState<{ member: TeamMember; value: string[] } | null>(null)
  const [confirm, setConfirm] = useState<Confirm>(null)
  const [query, setQuery] = useState("")
  const [showInactive, setShowInactive] = useState(false)

  const visible = members.filter(
    (m) => (showInactive || m.isActive) && (`${m.fullName} ${m.email}`.toLowerCase().includes(query.toLowerCase()))
  )

  const submitNew = () =>
    start(async () => {
      let r: Awaited<ReturnType<typeof createUser>>
      try {
        r = await createUser(form)
      } catch (err) {
        r = { ok: false, error: clientActionError(err) }
      }
      if (!r.ok) {
        setErrors(r.fieldErrors ?? {})
        return void toast.error(r.error)
      }
      setAdding(false)
      setCreated({ name: form.fullName, email: form.email.trim().toLowerCase(), password: r.tempPassword })
      setForm({ fullName: "", email: "", roleId: "", projectIds: [] })
      setErrors({})
      router.refresh()
    })

  const changeRole = (m: TeamMember, roleId: string) =>
    start(async () => {
      const r = await updateUserRole(m.id, roleId)
      if (!r.ok) {
        toast.error(r.error)
        return router.refresh()
      }
      toast.success(`${m.fullName}: rol ${roles.find((x) => x.id === roleId)?.displayName}`)
      router.refresh()
    })

  const askActive = (m: TeamMember, active: boolean) =>
    start(async () => setConfirm({ member: m, active, openAssigned: active ? 0 : await openAssignedCount(m.id) }))

  const doActive = () =>
    start(async () => {
      if (!confirm) return
      const r = await setUserActive(confirm.member.id, confirm.active)
      setConfirm(null)
      if (!r.ok) return void toast.error(r.error)
      toast.success(
        confirm.active
          ? `${confirm.member.fullName} reactivado`
          : `${confirm.member.fullName} desactivado${r.unassigned ? ` · ${r.unassigned} incidencias quedaron sin asignar` : ""}`
      )
      router.refresh()
    })

  const saveProjects = () =>
    start(async () => {
      if (!editingProjects) return
      const r = await setUserProjects(editingProjects.member.id, editingProjects.value)
      if (!r.ok) return void toast.error(r.error)
      if (r.kept.length) toast.error(`Se conservaron ${r.kept.length} obras donde tiene incidencias asignadas abiertas`)
      else toast.success("Obras guardadas")
      setEditingProjects(null)
      router.refresh()
    })

  const err = (k: string) =>
    errors[k] ? (
      <p role="alert" className="text-sm text-destructive">
        {errors[k]}
      </p>
    ) : null

  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-wrap items-end justify-between gap-2">
        <div className="flex flex-wrap items-center gap-2">
          <Input placeholder="Buscar por nombre o correo" value={query} onChange={(e) => setQuery(e.target.value)} className="h-11 w-64" aria-label="Buscar" />
          <label className="flex items-center gap-2 text-sm">
            <Checkbox checked={showInactive} onCheckedChange={(c) => setShowInactive(!!c)} />
            Mostrar desactivados
          </label>
        </div>
        <Button className="h-11" onClick={() => setAdding(true)}>
          <UserPlus className="mr-2 h-4 w-4" aria-hidden="true" />
          Agregar persona
        </Button>
      </div>

      <div className="overflow-auto rounded-md border">
        <Table data-testid="team-members">
          <TableHeader>
            <TableRow>
              <TableHead>Nombre</TableHead>
              <TableHead className="hidden md:table-cell">Correo</TableHead>
              <TableHead>Rol</TableHead>
              <TableHead>Obras</TableHead>
              <TableHead>Estado</TableHead>
              <TableHead className="w-0" />
            </TableRow>
          </TableHeader>
          <TableBody>
            {visible.map((m) => {
              const self = m.id === currentUserId
              return (
                <TableRow key={m.id} data-testid={`member-${m.email}`} className={m.isActive ? "" : "text-muted-foreground"}>
                  <TableCell className="font-medium">
                    {m.fullName}
                    {self && <span className="ml-1 text-xs text-muted-foreground">(tú)</span>}
                  </TableCell>
                  <TableCell className="hidden break-all md:table-cell">{m.email}</TableCell>
                  <TableCell>
                    <select
                      aria-label={`Rol de ${m.fullName}`}
                      className="h-9 rounded-md border bg-background px-2 text-sm"
                      value={m.roleId}
                      disabled={pending || !m.isActive}
                      onChange={(e) => changeRole(m, e.target.value)}
                    >
                      {roles.map((r) => (
                        <option key={r.id} value={r.id}>
                          {r.displayName}
                        </option>
                      ))}
                    </select>
                  </TableCell>
                  <TableCell>
                    <Button variant="link" className="h-auto p-0" onClick={() => setEditingProjects({ member: m, value: m.projectIds })} aria-label={`Obras de ${m.fullName}`}>
                      {m.projectCodes.length ? m.projectCodes.join(" ") : "Ninguna"}
                    </Button>
                  </TableCell>
                  <TableCell data-testid="member-status">
                    {m.isActive ? (m.mustChangePassword ? "Activo · contraseña temporal" : "Activo") : "Desactivado"}
                  </TableCell>
                  <TableCell>
                    {!self &&
                      (m.isActive ? (
                        <Button variant="ghost" size="sm" className="text-destructive" disabled={pending} onClick={() => askActive(m, false)}>
                          Desactivar
                        </Button>
                      ) : (
                        <Button variant="ghost" size="sm" disabled={pending} onClick={() => askActive(m, true)}>
                          Reactivar
                        </Button>
                      ))}
                  </TableCell>
                </TableRow>
              )
            })}
          </TableBody>
        </Table>
      </div>

      {/* Alta */}
      <Dialog open={adding} onOpenChange={setAdding}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Agregar persona</DialogTitle>
            <DialogDescription>Se crea con una contraseña temporal que debe cambiar al entrar por primera vez.</DialogDescription>
          </DialogHeader>
          <div className="grid gap-3">
            <div className="grid gap-1.5">
              <Label htmlFor="nu-name">Nombre completo*</Label>
              <Input id="nu-name" value={form.fullName} onChange={(e) => setForm({ ...form, fullName: e.target.value })} className="h-11" />
              {err("fullName")}
            </div>
            <div className="grid gap-1.5">
              <Label htmlFor="nu-email">Correo*</Label>
              <Input id="nu-email" type="email" value={form.email} onChange={(e) => setForm({ ...form, email: e.target.value })} className="h-11" />
              {err("email")}
            </div>
            <div className="grid gap-1.5">
              <Label htmlFor="nu-role">Rol*</Label>
              <select id="nu-role" className="h-11 rounded-md border bg-background px-3 text-sm" value={form.roleId} onChange={(e) => setForm({ ...form, roleId: e.target.value })}>
                <option value="">Elige el rol</option>
                {roles.map((r) => (
                  <option key={r.id} value={r.id}>
                    {r.displayName}
                  </option>
                ))}
              </select>
              {err("roleId")}
            </div>
            <div className="grid gap-1.5">
              <p className="text-sm font-medium">Obras</p>
              <ProjectChecks projects={projects} value={form.projectIds} onChange={(projectIds) => setForm({ ...form, projectIds })} />
            </div>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setAdding(false)}>
              Cancelar
            </Button>
            <Button disabled={pending} onClick={submitNew}>
              {pending && <Loader2 className="mr-2 h-4 w-4 animate-spin" aria-hidden="true" />}
              Crear cuenta
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Contraseña temporal: se muestra una sola vez */}
      <Dialog open={!!created} onOpenChange={(o) => !o && setCreated(null)}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Se creó la cuenta de {created?.name}</DialogTitle>
            <DialogDescription>Entrégala en persona. No se volverá a mostrar.</DialogDescription>
          </DialogHeader>
          <p className="text-sm">
            Correo: <strong>{created?.email}</strong>
          </p>
          <div className="flex items-center gap-2">
            <code className="rounded-md border bg-muted px-3 py-2 text-lg tracking-wider" data-testid="temp-password">
              {created?.password}
            </code>
            <Button
              variant="outline"
              onClick={() => {
                void navigator.clipboard?.writeText(created?.password ?? "")
                toast.success("Contraseña copiada")
              }}
            >
              <Copy className="mr-2 h-4 w-4" aria-hidden="true" />
              Copiar
            </Button>
          </div>
          <DialogFooter>
            <Button onClick={() => setCreated(null)}>Listo</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Obras de una persona */}
      <Dialog open={!!editingProjects} onOpenChange={(o) => !o && setEditingProjects(null)}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Obras de {editingProjects?.member.fullName}</DialogTitle>
            <DialogDescription>No se quita de una obra a quien tiene incidencias asignadas abiertas en ella.</DialogDescription>
          </DialogHeader>
          {editingProjects && (
            <ProjectChecks projects={projects} value={editingProjects.value} onChange={(value) => setEditingProjects({ ...editingProjects, value })} />
          )}
          <DialogFooter>
            <Button variant="outline" onClick={() => setEditingProjects(null)}>
              Cancelar
            </Button>
            <Button disabled={pending} onClick={saveProjects}>
              Guardar obras
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Desactivar / reactivar */}
      <Dialog open={!!confirm} onOpenChange={(o) => !o && setConfirm(null)}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>
              {confirm?.active ? "Reactivar" : "Desactivar"} a {confirm?.member.fullName}
            </DialogTitle>
            <DialogDescription>
              {confirm?.active
                ? "Podrá volver a iniciar sesión."
                : `No podrá iniciar sesión y dejará de recibir notificaciones. Sus datos se conservan.${
                    confirm?.openAssigned ? ` Tiene ${confirm.openAssigned} incidencias asignadas abiertas: quedarán sin asignar.` : ""
                  }`}
            </DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <Button variant="outline" onClick={() => setConfirm(null)}>
              Cancelar
            </Button>
            <Button variant={confirm?.active ? "default" : "destructive"} disabled={pending} onClick={doActive}>
              {confirm?.active ? "Reactivar" : "Desactivar"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  )
}
