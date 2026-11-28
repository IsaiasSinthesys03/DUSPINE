"use client"

import { useState, useTransition } from "react"
import Link from "next/link"
import { useRouter } from "next/navigation"
import { Loader2 } from "lucide-react"
import { toast } from "sonner"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { Textarea } from "@/components/ui/textarea"
import { clientActionError } from "@/lib/network-errors"
import { formatDeviation, RiskBadge } from "@/features/riesgo/components/risk-badge"
import { PhotoPicker, type PickerItem } from "@/features/evidencias/components/photo-picker"
import { removeUploaded, uploadProgressPhoto } from "@/features/evidencias/upload"
import { captureProgress } from "../actions"
import { defaultWeek, previewRisk } from "../preview"
import type { CaptureProject } from "../queries"

// Captura de avance semanal con fotos (M10 §4.1). Diseñada para 375 px.

const dateFmt = (iso: string) => {
  const [y, m, d] = iso.slice(0, 10).split("-")
  return `${d}/${m}/${y}`
}
const pct = (n: number | null) => (n === null ? "—" : `${Number.isInteger(n) ? n : n.toFixed(2).replace(/\.?0+$/, "")}%`)

export function CaptureForm({ projects, orgId, threshold }: { projects: CaptureProject[]; orgId: string; threshold: number }) {
  const router = useRouter()
  const [pending, startTransition] = useTransition()
  const [projectId, setProjectId] = useState(projects.length === 1 ? projects[0].id : "")
  const project = projects.find((p) => p.id === projectId) ?? null
  const [week, setWeek] = useState<number | null>(project ? defaultWeek(project.schedule) : null)
  const [actual, setActual] = useState("")
  const [note, setNote] = useState("")
  const [photos, setPhotos] = useState<{ file: File; item: PickerItem }[]>([])
  const [errors, setErrors] = useState<Record<string, string>>({})
  const [result, setResult] = useState<{ text: string; projectId: string } | null>(null)

  const row = project?.schedule.find((s) => s.week === week) ?? null
  const lastActual = project?.schedule.filter((s) => s.actual !== null).sort((a, b) => b.week - a.week)[0] ?? null
  const actualNum = actual.trim() === "" ? NaN : Number(actual)
  const preview =
    project && week !== null && Number.isFinite(actualNum) && actualNum >= 0 && actualNum <= 100
      ? previewRisk(project.schedule, project.id, week, actualNum, threshold)
      : null

  function chooseProject(id: string) {
    setProjectId(id)
    const p = projects.find((x) => x.id === id)
    setWeek(p ? defaultWeek(p.schedule) : null)
    setErrors({})
  }

  function validate(): Record<string, string> {
    const e: Record<string, string> = {}
    if (!project) e.projectId = "Elige la obra"
    if (week === null) e.week = "Elige la semana"
    if (!Number.isFinite(actualNum)) e.actualProgress = "Escribe el avance real"
    else if (actualNum < 0 || actualNum > 100) e.actualProgress = "El avance va de 0 a 100"
    else if (Math.round(actualNum * 100) !== actualNum * 100) e.actualProgress = "Máximo 2 decimales"
    if (note.length > 500) e.note = "Máximo 500 caracteres"
    if (photos.length === 0) e.photos = "Agrega al menos 1 foto de avance"
    if (photos.length > 5) e.photos = "Máximo 5 fotos"
    return e
  }

  const setItem = (key: string, patch: Partial<PickerItem>) =>
    setPhotos((s) => s.map((p) => (p.item.key === key ? { ...p, item: { ...p.item, ...patch } } : p)))

  function save() {
    const e = validate()
    setErrors(e)
    // Los errores de validación se muestran junto a cada campo (sin aviso flotante: en 375 px tapaba el botón)
    if (Object.keys(e).length) return
    startTransition(async () => {
      const captureId = crypto.randomUUID()
      const metas: { path: string; size: number; width: number; height: number }[] = []
      for (const p of photos) {
        const up = await uploadProgressPhoto(p.file, { orgId, projectId: project!.id, week: week!, captureId }, (stage) => setItem(p.item.key, { status: stage }))
        if (!up.ok) {
          setItem(p.item.key, { error: up.error })
          await removeUploaded(metas.map((m) => m.path)) // sin huérfanos
          setErrors({ photos: up.error })
          return void toast.error(up.error)
        }
        setItem(p.item.key, { status: "listo" })
        metas.push(up)
      }
      let r: Awaited<ReturnType<typeof captureProgress>>
      try {
        r = await captureProgress({ captureId, projectId: project!.id, week: week!, actualProgress: actualNum, note, photos: metas })
      } catch (err) {
        await removeUploaded(metas.map((m) => m.path))
        r = { ok: false, error: clientActionError(err) }
      }
      if (!r.ok) {
        setErrors(r.fieldErrors ?? { form: r.error })
        return void toast.error(r.error)
      }
      const text = `Avance de ${project!.code} semana ${week} guardado: ${pct(actualNum)} · ${metas.length} ${metas.length === 1 ? "foto" : "fotos"}`
      toast.success(text)
      setResult({ text, projectId: project!.id })
      setActual("")
      setNote("")
      setPhotos([])
      router.refresh()
    })
  }

  const selectClass = "h-11 w-full rounded-md border bg-background px-3 text-base sm:text-sm"
  const err = (k: string) =>
    errors[k] ? (
      <p role="alert" className="text-sm text-destructive">
        {errors[k]}
      </p>
    ) : null

  return (
    <div className="grid max-w-2xl gap-4 pb-24 sm:pb-0" data-testid="capture-form">
      {result && (
        <p className="rounded-md border border-emerald-300 bg-emerald-50 p-3 text-sm text-emerald-800 dark:border-emerald-800 dark:bg-emerald-950 dark:text-emerald-200" data-testid="capture-result">
          {result.text} ·{" "}
          <Link href={`/dashboard/obras/${result.projectId}?pestana=avance`} className="underline">
            Ver en la obra
          </Link>
        </p>
      )}

      <div className="grid gap-1.5">
        <Label htmlFor="obra">Obra*</Label>
        <select id="obra" className={selectClass} value={projectId} onChange={(e) => chooseProject(e.target.value)}>
          <option value="">Elige la obra</option>
          {projects.map((p) => (
            <option key={p.id} value={p.id}>
              {p.code} · {p.name}
            </option>
          ))}
        </select>
        {err("projectId")}
      </div>

      <div className="grid gap-1.5">
        <Label htmlFor="semana">Semana*</Label>
        <select
          id="semana"
          className={selectClass}
          value={week ?? ""}
          disabled={!project}
          onChange={(e) => setWeek(e.target.value ? Number(e.target.value) : null)}
        >
          <option value="">Elige la semana</option>
          {project?.schedule.map((s) => (
            <option key={s.week} value={s.week}>
              {s.week} ({dateFmt(s.weekStart)})
            </option>
          ))}
        </select>
        {row && (
          <p className="text-sm text-muted-foreground" data-testid="week-info">
            Planeado: {pct(row.planned)} · Real actual: {pct(row.actual)}
            {lastActual && ` · Último real: ${pct(lastActual.actual)} (sem ${lastActual.week})`}
          </p>
        )}
        {err("week")}
      </div>

      <div className="grid gap-1.5">
        <Label htmlFor="actual">Avance real (%)*</Label>
        <Input id="actual" inputMode="decimal" value={actual} onChange={(e) => setActual(e.target.value)} className="h-11 max-w-40 text-base sm:text-sm" />
        {err("actualProgress")}
      </div>

      <div className="grid gap-1.5">
        <Label htmlFor="nota">Nota</Label>
        <Textarea id="nota" value={note} onChange={(e) => setNote(e.target.value)} rows={3} maxLength={500} className="text-base sm:text-sm" />
        {err("note")}
      </div>

      <div className="grid gap-1">
        <PhotoPicker
          label="Fotos de avance (mínimo 1)"
          count={photos.length}
          busy={pending}
          items={photos.map((p) => p.item)}
          onFiles={(files) =>
            setPhotos((s) => [
              ...s,
              ...files.map((file, k) => ({
                file,
                item: { key: `${Date.now()}-${k}`, name: file.name, status: "se sube al guardar", previewUrl: URL.createObjectURL(file) },
              })),
            ])
          }
          testId="picker-avance"
        />
        {err("photos")}
      </div>

      {preview && (
        <div className="grid gap-1 rounded-md border p-3 text-sm" data-testid="risk-preview" data-status={preview.status}>
          <p className="flex flex-wrap items-center gap-2">
            Vista previa: semana de corte {preview.cutoffWeek} · desviación <strong>{formatDeviation(preview.deviation)}</strong>
            <RiskBadge status={preview.status} />
          </p>
          {preview.warnings.map((w) => (
            <p key={w} className="text-amber-700 dark:text-amber-300">
              ⚠ {w}
            </p>
          ))}
        </div>
      )}
      {err("form")}

      <div className="fixed inset-x-0 bottom-0 z-10 border-t bg-background p-3 sm:static sm:border-0 sm:bg-transparent sm:p-0">
        <Button className="h-12 w-full sm:h-11 sm:w-auto" disabled={pending} onClick={save}>
          {pending && <Loader2 className="mr-2 h-4 w-4 animate-spin" aria-hidden="true" />}
          Guardar avance
        </Button>
      </div>
    </div>
  )
}
