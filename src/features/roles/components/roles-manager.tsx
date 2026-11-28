"use client"

import { useState, useTransition } from "react"
import { useRouter } from "next/navigation"
import { Loader2, Plus } from "lucide-react"
import { toast } from "sonner"
import { Button } from "@/components/ui/button"
import { Checkbox } from "@/components/ui/checkbox"
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { CAPABILITY_CATALOG, menuFor } from "@/lib/auth/capabilities"
import { createRole, deleteRole, updateRole } from "../actions"
import type { RoleOption } from "@/features/equipo/queries"

// Roles (M11 §3.2): asistente de 3 pasos — Identidad → Permisos → Vista previa del menú.

type Draft = { id: string | null; isSystem: boolean; displayName: string; key: string; capabilities: string[] }
const GROUPS = [...new Set(CAPABILITY_CATALOG.map((c) => c.group))]
const STEPS = ["Identidad", "Permisos", "Vista previa"] as const

export function RolesManager({ roles }: { roles: RoleOption[] }) {
  const router = useRouter()
  const [pending, start] = useTransition()
  const [draft, setDraft] = useState<Draft | null>(null)
  const [step, setStep] = useState(0)
  const [errors, setErrors] = useState<Record<string, string>>({})

  const open = (r: RoleOption | null) => {
    setDraft(r ? { id: r.id, isSystem: r.isSystem, displayName: r.displayName, key: r.key, capabilities: r.capabilities } : { id: null, isSystem: false, displayName: "", key: "", capabilities: ["obras.ver"] })
    setStep(0)
    setErrors({})
  }

  const save = () =>
    start(async () => {
      if (!draft) return
      const r = draft.id
        ? await updateRole(draft.id, { displayName: draft.displayName, capabilities: draft.capabilities })
        : await createRole({ displayName: draft.displayName, key: draft.key, capabilities: draft.capabilities })
      if (!r.ok) {
        setErrors(r.fieldErrors ?? { form: r.error })
        if (r.fieldErrors?.displayName || r.fieldErrors?.key) setStep(0)
        return void toast.error(r.error)
      }
      toast.success(`Rol ${draft.displayName} guardado`)
      setDraft(null)
      router.refresh()
    })

  const remove = (r: RoleOption) =>
    start(async () => {
      const res = await deleteRole(r.id)
      if (!res.ok) return void toast.error(res.error)
      toast.success(`Rol ${r.displayName} borrado`)
      router.refresh()
    })

  const err = (k: string) =>
    errors[k] ? (
      <p role="alert" className="text-sm text-destructive">
        {errors[k]}
      </p>
    ) : null

  return (
    <div className="grid gap-3">
      <div className="flex justify-end">
        <Button className="h-11" onClick={() => open(null)}>
          <Plus className="mr-2 h-4 w-4" aria-hidden="true" />
          Nuevo rol
        </Button>
      </div>
      <ul className="grid gap-2" data-testid="roles-list">
        {roles.map((r) => (
          <li key={r.id} className="flex flex-wrap items-center justify-between gap-2 rounded-md border p-3" data-testid={`role-${r.key}`}>
            <div>
              <p className="font-medium">
                {r.displayName} {r.isSystem && <span className="text-xs text-muted-foreground">(sistema)</span>}
              </p>
              <p className="text-sm text-muted-foreground">
                {r.users} {r.users === 1 ? "usuario" : "usuarios"} · {r.capabilities.length} permisos
              </p>
            </div>
            <div className="flex gap-2">
              <Button variant="outline" size="sm" onClick={() => open(r)}>
                Editar
              </Button>
              {!r.isSystem && (
                <Button variant="outline" size="sm" className="text-destructive" disabled={pending} onClick={() => remove(r)}>
                  Borrar
                </Button>
              )}
            </div>
          </li>
        ))}
      </ul>

      <Dialog open={!!draft} onOpenChange={(o) => !o && setDraft(null)}>
        <DialogContent className="max-w-2xl">
          <DialogHeader>
            <DialogTitle>{draft?.id ? `Editar rol ${draft.displayName}` : "Nuevo rol"}</DialogTitle>
            <DialogDescription>
              Paso {step + 1} de 3: {STEPS[step]}
            </DialogDescription>
          </DialogHeader>
          {draft && step === 0 && (
            <div className="grid gap-3">
              <div className="grid gap-1.5">
                <Label htmlFor="r-name">Nombre visible*</Label>
                <Input id="r-name" value={draft.displayName} onChange={(e) => setDraft({ ...draft, displayName: e.target.value })} className="h-11" />
                {err("displayName")}
              </div>
              <div className="grid gap-1.5">
                <Label htmlFor="r-key">Clave*</Label>
                <Input
                  id="r-key"
                  value={draft.key}
                  disabled={!!draft.id}
                  onChange={(e) => setDraft({ ...draft, key: e.target.value })}
                  className="h-11"
                  placeholder="supervisor_calidad"
                />
                <p className="text-xs text-muted-foreground">Letras minúsculas, números y guion bajo. No se cambia después.</p>
                {err("key")}
              </div>
            </div>
          )}
          {draft && step === 1 && (
            <div className="grid max-h-[55vh] gap-4 overflow-auto" data-testid="role-capabilities">
              {GROUPS.map((g) => (
                <fieldset key={g} className="grid gap-1">
                  <legend className="mb-1 text-sm font-semibold">{g}</legend>
                  {CAPABILITY_CATALOG.filter((c) => c.group === g).map((c) => (
                    <label key={c.key} className="flex cursor-pointer items-start gap-3 rounded-md px-2 py-1.5 hover:bg-muted">
                      <Checkbox
                        className="mt-0.5"
                        checked={draft.capabilities.includes(c.key)}
                        onCheckedChange={(v) =>
                          setDraft({ ...draft, capabilities: v ? [...draft.capabilities, c.key] : draft.capabilities.filter((x) => x !== c.key) })
                        }
                        aria-label={c.label}
                      />
                      <span className="text-sm">
                        <span className="font-medium">{c.label}</span>
                        <span className="block text-muted-foreground">{c.description}</span>
                      </span>
                    </label>
                  ))}
                </fieldset>
              ))}
              {err("capabilities")}
            </div>
          )}
          {draft && step === 2 && (
            <div className="grid gap-2" data-testid="role-preview">
              <p className="text-sm">Con este rol, el menú muestra:</p>
              <ul className="flex flex-wrap gap-2">
                {menuFor(draft.capabilities).map((i) => (
                  <li key={i.url} className="rounded-md border px-2 py-1 text-sm">
                    {i.title}
                  </li>
                ))}
              </ul>
              <p className="text-sm text-muted-foreground">{draft.capabilities.length} permisos elegidos.</p>
              {err("form")}
            </div>
          )}
          <DialogFooter className="gap-2">
            <Button variant="outline" disabled={step === 0} onClick={() => setStep(step - 1)}>
              Atrás
            </Button>
            {step < 2 ? (
              <Button onClick={() => setStep(step + 1)}>Siguiente</Button>
            ) : (
              <Button disabled={pending} onClick={save}>
                {pending && <Loader2 className="mr-2 h-4 w-4 animate-spin" aria-hidden="true" />}
                Guardar rol
              </Button>
            )}
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  )
}
