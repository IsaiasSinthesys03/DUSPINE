"use client"

import { useTransition } from "react"
import { useRouter } from "next/navigation"
import Link from "next/link"
import { useForm, useWatch } from "react-hook-form"
import { zodResolver } from "@hookform/resolvers/zod"
import { AlertTriangle, Camera, Loader2 } from "lucide-react"
import { toast } from "sonner"
import type { z } from "zod"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { Textarea } from "@/components/ui/textarea"
import { INCIDENT_PRIORITY_LABELS, INCIDENT_TYPE_LABELS } from "@/lib/enum-labels"
import { createIncident, editIncident } from "../actions"
import { CATEGORIES, incidentCreateSchema, incidentEditSchema, PRIORITIES, todayMx } from "../schemas"
import type { ProjectOption } from "../queries"

// Registro y edición de incidencias (M8 §4.2). Diseñado para 375 px: controles de 44 px o más,
// una columna y botón fijo abajo en celular.

type Values = {
  projectId: string
  category: string
  priority: string
  title: string
  description: string
  occurredOn: string
  locationNote: string
  estimatedCost: string
}

function FieldError({ message, id }: { message?: string; id: string }) {
  if (!message) return null
  return (
    <p id={id} role="alert" className="text-sm text-destructive">
      {message}
    </p>
  )
}

export function IncidentForm({
  mode,
  incidentId,
  projects,
  defaults,
  showCost,
}: {
  mode: "crear" | "editar"
  incidentId?: string
  projects: ProjectOption[]
  defaults?: Partial<Values>
  showCost: boolean
}) {
  const router = useRouter()
  const [pending, startTransition] = useTransition()
  const schema = (mode === "crear" ? incidentCreateSchema : incidentEditSchema) as unknown as z.ZodType<Values, Values>
  const {
    register,
    handleSubmit,
    setError,
    control,
    formState: { errors },
  } = useForm<Values>({
    resolver: zodResolver(schema),
    mode: "onTouched",
    defaultValues: {
      projectId: projects.length === 1 ? projects[0].id : "",
      category: "",
      priority: "NORMAL",
      title: "",
      description: "",
      occurredOn: todayMx(),
      locationNote: "",
      estimatedCost: "",
      ...defaults,
    },
  })
  const description = useWatch({ control, name: "description" }) ?? ""

  const onSubmit = handleSubmit((values) =>
    startTransition(async () => {
      const fail = (r: { error: string; fieldErrors?: Record<string, string> }) => {
        for (const [f, message] of Object.entries(r.fieldErrors ?? {})) setError(f as keyof Values, { message })
        toast.error(r.error)
      }
      if (mode === "crear") {
        const r = await createIncident(values)
        if (!r.ok) return fail(r)
        toast.success(`Incidencia ${r.label} registrada`)
        router.push(`/dashboard/incidencias/${r.id}`)
      } else {
        const r = await editIncident(incidentId!, values)
        if (!r.ok) return fail(r)
        toast.success("Incidencia guardada")
        router.push(`/dashboard/incidencias/${incidentId}`)
      }
      router.refresh()
    })
  )

  const field = (name: keyof Values) => ({
    id: name,
    "aria-invalid": errors[name] ? true : undefined,
    "aria-describedby": errors[name] ? `${name}-error` : undefined,
    ...register(name),
  })
  const selectClass = "h-11 w-full rounded-md border bg-background px-3 text-base sm:text-sm"

  return (
    <form onSubmit={onSubmit} noValidate className="grid max-w-2xl gap-4 pb-24 sm:pb-0" data-testid="incident-form">
      {mode === "crear" && (
        <div className="grid gap-1.5">
          <Label htmlFor="projectId">Obra*</Label>
          <select {...field("projectId")} className={selectClass}>
            <option value="">Elige la obra</option>
            {projects.map((p) => (
              <option key={p.id} value={p.id}>
                {p.code} · {p.name}
              </option>
            ))}
          </select>
          {projects.length === 0 && (
            <p className="text-sm text-muted-foreground">No eres parte del equipo de ninguna obra activa.</p>
          )}
          <FieldError id="projectId-error" message={errors.projectId?.message} />
        </div>
      )}

      <div className="grid gap-1.5">
        <Label htmlFor="category">Categoría*</Label>
        <select {...field("category")} className={selectClass}>
          <option value="">Elige la categoría</option>
          {CATEGORIES.map((c) => (
            <option key={c} value={c}>
              {INCIDENT_TYPE_LABELS[c]}
            </option>
          ))}
        </select>
        <FieldError id="category-error" message={errors.category?.message} />
      </div>

      <fieldset className="grid gap-1.5">
        <legend className="mb-1.5 text-sm font-medium">Prioridad*</legend>
        <div className="flex gap-2">
          {PRIORITIES.map((p) => (
            <label
              key={p}
              className="flex h-11 flex-1 cursor-pointer items-center justify-center gap-2 rounded-md border text-sm has-[:checked]:border-primary has-[:checked]:bg-primary/10"
            >
              <input type="radio" value={p} {...register("priority")} className="h-4 w-4" />
              {INCIDENT_PRIORITY_LABELS[p]}
            </label>
          ))}
        </div>
        <FieldError id="priority-error" message={errors.priority?.message} />
      </fieldset>

      <div className="grid gap-1.5">
        <Label htmlFor="title">Título*</Label>
        <Input {...field("title")} className="h-11 text-base sm:text-sm" maxLength={120} />
        <FieldError id="title-error" message={errors.title?.message} />
      </div>

      <div className="grid gap-1.5">
        <Label htmlFor="description">Descripción*</Label>
        <Textarea {...field("description")} rows={4} maxLength={1000} className="text-base sm:text-sm" />
        <p className="text-right text-xs text-muted-foreground">{description.length}/1000</p>
        <FieldError id="description-error" message={errors.description?.message} />
      </div>

      <div className="grid gap-4 sm:grid-cols-2">
        <div className="grid gap-1.5">
          <Label htmlFor="occurredOn">Fecha*</Label>
          <Input type="date" max={todayMx()} {...field("occurredOn")} className="h-11 text-base sm:text-sm" />
          <FieldError id="occurredOn-error" message={errors.occurredOn?.message} />
        </div>
        <div className="grid gap-1.5">
          <Label htmlFor="locationNote">Ubicación en obra</Label>
          <Input {...field("locationNote")} placeholder="Eje 4, nivel 2" className="h-11 text-base sm:text-sm" maxLength={120} />
          <FieldError id="locationNote-error" message={errors.locationNote?.message} />
        </div>
      </div>

      {showCost && mode === "crear" && (
        <div className="grid gap-1.5">
          <Label htmlFor="estimatedCost">Costo estimado (MXN)</Label>
          <Input {...field("estimatedCost")} inputMode="decimal" className="h-11 max-w-60 text-base sm:text-sm" />
          <FieldError id="estimatedCost-error" message={errors.estimatedCost?.message} />
        </div>
      )}

      {mode === "crear" && (
        // Espacio del PhotoPicker (M9, Fase 13): el aviso de privacidad ya es visible
        <div className="grid gap-2 rounded-md border border-dashed p-3" data-testid="photo-slot">
          <p className="text-sm font-medium">Fotos del problema</p>
          <p className="flex items-center gap-2 text-sm text-amber-800 dark:text-amber-200">
            <AlertTriangle className="h-4 w-4 shrink-0" aria-hidden="true" />
            No fotografíes rostros ni personas.
          </p>
          <p className="flex items-center gap-2 text-sm text-muted-foreground">
            <Camera className="h-4 w-4 shrink-0" aria-hidden="true" />
            La carga de fotos se habilita en la siguiente versión del panel.
          </p>
        </div>
      )}

      <div className="fixed inset-x-0 bottom-0 z-10 flex gap-2 border-t bg-background p-3 sm:static sm:justify-end sm:border-0 sm:bg-transparent sm:p-0">
        <Button asChild variant="outline" className="h-12 flex-1 sm:h-11 sm:flex-none">
          <Link href={incidentId ? `/dashboard/incidencias/${incidentId}` : "/dashboard/incidencias"}>Cancelar</Link>
        </Button>
        <Button type="submit" className="h-12 flex-[2] sm:h-11 sm:flex-none" disabled={pending}>
          {pending && <Loader2 className="mr-2 h-4 w-4 animate-spin" aria-hidden="true" />}
          {mode === "crear" ? "Registrar incidencia" : "Guardar cambios"}
        </Button>
      </div>
    </form>
  )
}
