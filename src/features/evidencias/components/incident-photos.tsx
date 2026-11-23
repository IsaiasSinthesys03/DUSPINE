"use client"

import { useState } from "react"
import { useRouter } from "next/navigation"
import { ChevronLeft, ChevronRight, Trash2 } from "lucide-react"
import { toast } from "sonner"
import { Button } from "@/components/ui/button"
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog"
import { deleteIncidentPhoto } from "../actions"
import { uploadIncidentPhoto } from "../upload"
import { PhotoPicker, type PickerItem } from "./photo-picker"
import type { PhotoView } from "../queries"

const dateTime = new Intl.DateTimeFormat("es-MX", { timeZone: "America/Mexico_City", dateStyle: "short", timeStyle: "short" })
const KIND_LABEL = { problema: "Fotos del problema", solucion: "Fotos de la solución" } as const

/** Galería y carga de fotos de una incidencia, por tipo (M9 §3). */
export function IncidentPhotos({
  photos,
  target,
  canUpload,
  deletableIds,
}: {
  photos: PhotoView[]
  target: { orgId: string; projectId: string; incidentId: string }
  canUpload: { problema: boolean; solucion: boolean }
  /** Ids de fotos que el usuario puede borrar (se calcula en el servidor) */
  deletableIds: string[]
}) {
  const router = useRouter()
  const [items, setItems] = useState<Record<string, PickerItem[]>>({ problema: [], solucion: [] })
  const [busy, setBusy] = useState(false)
  const [viewer, setViewer] = useState<{ list: PhotoView[]; index: number } | null>(null)

  async function upload(kind: "problema" | "solucion", files: File[]) {
    setBusy(true)
    const batch = files.map((f, i) => ({ key: `${Date.now()}-${i}`, name: f.name, status: "en cola", previewUrl: URL.createObjectURL(f) }))
    setItems((s) => ({ ...s, [kind]: [...s[kind], ...batch] }))
    const set = (key: string, patch: Partial<PickerItem>) =>
      setItems((s) => ({ ...s, [kind]: s[kind].map((it) => (it.key === key ? { ...it, ...patch } : it)) }))
    let ok = 0
    for (let i = 0; i < files.length; i++) {
      const r = await uploadIncidentPhoto(files[i], { ...target, kind }, (stage) => set(batch[i].key, { status: stage }))
      if (r.ok) {
        ok++
        set(batch[i].key, { status: "listo" })
      } else {
        set(batch[i].key, { error: r.error })
        toast.error(r.error)
      }
    }
    setBusy(false)
    if (ok) {
      toast.success(`Se subieron ${ok} de ${files.length} fotos`)
      // Las subidas exitosas ya aparecen en la galería; en el selector quedan solo las fallidas
      setItems((s) => ({ ...s, [kind]: s[kind].filter((it) => it.error) }))
      router.refresh()
    }
  }

  async function remove(p: PhotoView) {
    const r = await deleteIncidentPhoto(p.id)
    if (!r.ok) return void toast.error(r.error)
    toast.success("Foto borrada")
    setViewer(null)
    router.refresh()
  }

  return (
    <div className="grid gap-4 sm:grid-cols-2">
      {(["problema", "solucion"] as const).map((kind) => {
        const list = photos.filter((p) => p.kind === kind)
        return (
          <div key={kind} className="grid content-start gap-2" data-testid={`photos-${kind}`}>
            <p className="text-sm font-medium">
              {KIND_LABEL[kind]} ({list.length})
            </p>
            {list.length > 0 ? (
              <ul className="flex flex-wrap gap-2">
                {list.map((p, i) => (
                  <li key={p.id}>
                    <button
                      type="button"
                      onClick={() => setViewer({ list, index: i })}
                      className="block h-24 w-24 overflow-hidden rounded-md border bg-muted"
                      aria-label={`Ver foto ${i + 1} ${kind === "problema" ? "del problema" : "de la solución"}`}
                    >
                      {p.url ? (
                        // eslint-disable-next-line @next/next/no-img-element -- URL firmada de Storage
                        <img src={p.url} alt={`Foto ${i + 1} ${kind === "problema" ? "del problema" : "de la solución"}`} className="h-full w-full object-cover" data-testid="photo-thumb" />
                      ) : (
                        <span className="text-xs text-muted-foreground">Sin acceso</span>
                      )}
                    </button>
                  </li>
                ))}
              </ul>
            ) : (
              <p className="text-sm text-muted-foreground">Sin fotos.</p>
            )}
            {canUpload[kind] && (
              <PhotoPicker
                label={KIND_LABEL[kind]}
                count={list.length}
                busy={busy}
                items={items[kind]}
                onFiles={(files) => upload(kind, files)}
                testId={`picker-${kind}`}
              />
            )}
          </div>
        )
      })}

      <Dialog open={!!viewer} onOpenChange={(o) => !o && setViewer(null)}>
        <DialogContent className="max-w-3xl">
          {viewer && (
            <>
              <DialogHeader>
                <DialogTitle>
                  Foto {viewer.index + 1} de {viewer.list.length}
                </DialogTitle>
                <DialogDescription>
                  Subió: {viewer.list[viewer.index].uploadedBy} · {dateTime.format(new Date(viewer.list[viewer.index].createdAt))}
                </DialogDescription>
              </DialogHeader>
              {viewer.list[viewer.index].url && (
                // eslint-disable-next-line @next/next/no-img-element -- URL firmada de Storage
                <img src={viewer.list[viewer.index].url!} alt="Foto de evidencia" className="max-h-[70vh] w-full rounded-md object-contain" />
              )}
              <div className="flex items-center justify-between">
                <Button
                  variant="outline"
                  disabled={viewer.index === 0}
                  onClick={() => setViewer({ ...viewer, index: viewer.index - 1 })}
                  aria-label="Foto anterior"
                >
                  <ChevronLeft className="h-4 w-4" />
                </Button>
                {deletableIds.includes(viewer.list[viewer.index].id) && (
                  <Button variant="outline" className="text-destructive" onClick={() => remove(viewer.list[viewer.index])}>
                    <Trash2 className="mr-2 h-4 w-4" aria-hidden="true" />
                    Borrar foto
                  </Button>
                )}
                <Button
                  variant="outline"
                  disabled={viewer.index === viewer.list.length - 1}
                  onClick={() => setViewer({ ...viewer, index: viewer.index + 1 })}
                  aria-label="Foto siguiente"
                >
                  <ChevronRight className="h-4 w-4" />
                </Button>
              </div>
            </>
          )}
        </DialogContent>
      </Dialog>
    </div>
  )
}
