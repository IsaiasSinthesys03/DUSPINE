"use client"

import { useRef, useState } from "react"
import { AlertTriangle, Camera, ImagePlus, Loader2 } from "lucide-react"
import { Button } from "@/components/ui/button"
import { MAX_PHOTOS, PRIVACY_NOTICE } from "../paths"

// Selector de fotos (M9 §3.1): cámara del celular (capture="environment") o galería.
// Sin video, sin cámara en vivo. El aviso de privacidad siempre está visible.

export type PickerItem = { key: string; name: string; status: string; error?: string; previewUrl: string }

export function PhotoPicker({
  label,
  count,
  max = MAX_PHOTOS,
  busy,
  items,
  onFiles,
  testId,
}: {
  label: string
  count: number
  max?: number
  busy: boolean
  items: PickerItem[]
  onFiles: (files: File[]) => void
  testId: string
}) {
  const cameraRef = useRef<HTMLInputElement>(null)
  const galleryRef = useRef<HTMLInputElement>(null)
  const [limitError, setLimitError] = useState<string | null>(null)
  const remaining = Math.max(0, max - count)

  function take(list: FileList | null) {
    const files = Array.from(list ?? [])
    if (files.length === 0) return
    if (files.length > remaining) {
      setLimitError(`Máximo ${max} fotos`)
      files.splice(remaining)
    } else setLimitError(null)
    if (files.length) onFiles(files)
    if (cameraRef.current) cameraRef.current.value = ""
    if (galleryRef.current) galleryRef.current.value = ""
  }

  return (
    <div className="grid gap-2 rounded-md border border-dashed p-3" data-testid={testId}>
      <p className="text-sm font-medium">
        {label} ({count} de {max})
      </p>
      <p className="flex items-center gap-2 text-sm text-amber-800 dark:text-amber-200" data-testid="privacy-notice">
        <AlertTriangle className="h-4 w-4 shrink-0" aria-hidden="true" />
        {PRIVACY_NOTICE}
      </p>
      <div className="flex flex-wrap gap-2">
        <input
          ref={cameraRef}
          type="file"
          accept="image/jpeg,image/png,image/webp"
          capture="environment"
          className="sr-only"
          aria-label={`Tomar foto: ${label}`}
          data-testid={`${testId}-camera`}
          onChange={(e) => take(e.target.files)}
        />
        <input
          ref={galleryRef}
          type="file"
          accept="image/jpeg,image/png,image/webp"
          multiple
          className="sr-only"
          aria-label={`Elegir de la galería: ${label}`}
          data-testid={`${testId}-gallery`}
          onChange={(e) => take(e.target.files)}
        />
        <Button type="button" variant="outline" className="h-11 flex-1 sm:flex-none" disabled={busy || remaining === 0} onClick={() => cameraRef.current?.click()}>
          <Camera className="mr-2 h-4 w-4" aria-hidden="true" />
          Tomar foto
        </Button>
        <Button type="button" variant="outline" className="h-11 flex-1 sm:flex-none" disabled={busy || remaining === 0} onClick={() => galleryRef.current?.click()}>
          <ImagePlus className="mr-2 h-4 w-4" aria-hidden="true" />
          Elegir de la galería
        </Button>
      </div>
      {limitError && (
        <p role="alert" className="text-sm text-destructive">
          {limitError}
        </p>
      )}
      {items.length > 0 && (
        <ul className="flex flex-wrap gap-2">
          {items.map((it) => (
            <li key={it.key} className="w-24 text-xs" data-testid="picker-item">
              {/* eslint-disable-next-line @next/next/no-img-element -- vista previa local (blob:) */}
              <img src={it.previewUrl} alt={it.name} className="h-24 w-24 rounded-md border object-cover" />
              <span className={it.error ? "text-destructive" : "text-muted-foreground"}>
                {it.status === "listo" ? "Lista" : it.error ?? (
                  <span className="inline-flex items-center gap-1">
                    <Loader2 className="h-3 w-3 animate-spin" aria-hidden="true" />
                    {it.status}
                  </span>
                )}
              </span>
            </li>
          ))}
        </ul>
      )}
    </div>
  )
}
