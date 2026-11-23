"use client"

import { useTransition } from "react"
import { useRouter } from "next/navigation"
import Link from "next/link"
import { useForm } from "react-hook-form"
import { zodResolver } from "@hookform/resolvers/zod"
import { Loader2 } from "lucide-react"
import { toast } from "sonner"
import type { z } from "zod"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { createProject, updateProject } from "../actions"
import { obraSchema, obraUpdateSchema, PHASE_LABELS, PHASES } from "../schemas"

// Formulario de obra (M7 §3.2). Valida con zod en el navegador y otra vez en el servidor.

type Values = {
  code: string
  name: string
  location: string
  startDate: string
  endDate: string
  phase: string
  contingencyBudget: string
}

const empty: Values = { code: "", name: "", location: "", startDate: "", endDate: "", phase: "", contingencyBudget: "0" }

function FieldError({ message, id }: { message?: string; id: string }) {
  if (!message) return null
  return (
    <p id={id} role="alert" className="text-sm text-destructive">
      {message}
    </p>
  )
}

export function ProjectForm({
  mode,
  projectId,
  defaults,
}: {
  mode: "crear" | "editar"
  projectId?: string
  defaults?: Partial<Values>
}) {
  const router = useRouter()
  const [pending, startTransition] = useTransition()
  const schema = (mode === "crear" ? obraSchema : obraUpdateSchema) as unknown as z.ZodType<Values, Values>
  const {
    register,
    handleSubmit,
    setError,
    formState: { errors },
  } = useForm<Values>({ resolver: zodResolver(schema), defaultValues: { ...empty, ...defaults }, mode: "onTouched" })

  const onSubmit = handleSubmit((values) => {
    startTransition(async () => {
      const fail = (r: { error: string; fieldErrors?: Record<string, string> }) => {
        for (const [field, message] of Object.entries(r.fieldErrors ?? {})) {
          setError(field as keyof Values, { message })
        }
        toast.error(r.error)
      }
      if (mode === "crear") {
        const r = await createProject(values)
        if (!r.ok) return fail(r)
        toast.success(`Obra ${r.code} creada`)
        router.push(`/dashboard/obras/${r.id}`)
      } else {
        const r = await updateProject(projectId!, values)
        if (!r.ok) return fail(r)
        toast.success("Obra guardada")
        router.push(`/dashboard/obras/${projectId}`)
      }
      router.refresh()
    })
  })

  const field = (name: keyof Values) => ({
    id: name,
    "aria-invalid": errors[name] ? true : undefined,
    "aria-describedby": errors[name] ? `${name}-error` : undefined,
    ...register(name),
  })

  return (
    <form onSubmit={onSubmit} className="grid max-w-2xl gap-4" noValidate data-testid="project-form">
      {mode === "crear" ? (
        <div className="grid gap-1.5">
          <Label htmlFor="code">Clave*</Label>
          <Input {...field("code")} className="h-11 max-w-40 uppercase" maxLength={8} autoComplete="off" />
          <p className="text-xs text-muted-foreground">De 1 a 8 letras o números. No se puede cambiar después.</p>
          <FieldError id="code-error" message={errors.code?.message} />
        </div>
      ) : (
        <div className="grid gap-1.5">
          <Label>Clave</Label>
          <p className="text-sm font-medium" data-testid="project-code">
            {defaults?.code}
          </p>
          <p className="text-xs text-muted-foreground">La clave no se puede cambiar.</p>
        </div>
      )}

      <div className="grid gap-1.5">
        <Label htmlFor="name">Nombre*</Label>
        <Input {...field("name")} className="h-11" maxLength={120} />
        <FieldError id="name-error" message={errors.name?.message} />
      </div>

      <div className="grid gap-1.5">
        <Label htmlFor="location">Ubicación</Label>
        <Input {...field("location")} className="h-11" maxLength={160} />
        <FieldError id="location-error" message={errors.location?.message} />
      </div>

      <div className="grid gap-4 sm:grid-cols-2">
        <div className="grid gap-1.5">
          <Label htmlFor="startDate">Inicio</Label>
          <Input type="date" {...field("startDate")} className="h-11" />
          <FieldError id="startDate-error" message={errors.startDate?.message} />
        </div>
        <div className="grid gap-1.5">
          <Label htmlFor="endDate">Fin</Label>
          <Input type="date" {...field("endDate")} className="h-11" />
          <FieldError id="endDate-error" message={errors.endDate?.message} />
        </div>
      </div>

      <div className="grid gap-4 sm:grid-cols-2">
        <div className="grid gap-1.5">
          <Label htmlFor="phase">Fase</Label>
          <select {...field("phase")} className="h-11 rounded-md border bg-background px-3 text-sm">
            <option value="">Sin fase</option>
            {PHASES.map((p) => (
              <option key={p} value={p}>
                {PHASE_LABELS[p]}
              </option>
            ))}
          </select>
          <FieldError id="phase-error" message={errors.phase?.message} />
        </div>
        <div className="grid gap-1.5">
          <Label htmlFor="contingencyBudget">Contingencia (MXN)</Label>
          <Input {...field("contingencyBudget")} inputMode="decimal" className="h-11" />
          <FieldError id="contingencyBudget-error" message={errors.contingencyBudget?.message} />
        </div>
      </div>

      <div className="flex flex-wrap justify-end gap-2 pt-2">
        <Button asChild variant="outline" className="h-11">
          <Link href={projectId ? `/dashboard/obras/${projectId}` : "/dashboard/obras"}>Cancelar</Link>
        </Button>
        <Button type="submit" className="h-11" disabled={pending}>
          {pending && <Loader2 className="mr-2 h-4 w-4 animate-spin" aria-hidden="true" />}
          Guardar obra
        </Button>
      </div>
    </form>
  )
}
