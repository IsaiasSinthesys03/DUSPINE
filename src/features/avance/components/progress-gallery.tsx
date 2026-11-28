"use client"

import { useState } from "react"
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog"
import type { WeekGroup } from "../gallery"

// Galería de avance por semana en el detalle de obra (M10 §4.2).

const dateFmt = (iso: string) => {
  const [y, m, d] = iso.slice(0, 10).split("-")
  return `${d}/${m}/${y}`
}
const dateTime = new Intl.DateTimeFormat("es-MX", { timeZone: "America/Mexico_City", dateStyle: "short", timeStyle: "short" })
const pct = (n: number | null) => (n === null ? "—" : `${Number.isInteger(n) ? n : n.toFixed(2).replace(/\.?0+$/, "")}%`)

export function ProgressGallery({ groups }: { groups: WeekGroup[] }) {
  const [open, setOpen] = useState<{ url: string; caption: string | null; by: string; at: string } | null>(null)
  if (groups.length === 0) {
    return (
      <p className="py-6 text-center text-sm text-muted-foreground" data-testid="progress-gallery-empty">
        Aún no hay avance real para esta obra.
      </p>
    )
  }
  return (
    <div className="grid gap-4" data-testid="progress-gallery">
      {groups.map((g) => (
        <section key={g.week} className="grid gap-2 border-b pb-4 last:border-0" data-testid={`week-${g.week}`}>
          <h3 className="text-sm font-semibold">
            Semana {g.week} · {dateFmt(g.weekStart)} · {pct(g.actual)}
            {g.source === "csv" ? (
              <span className="font-normal text-muted-foreground"> (CSV, sin fotos)</span>
            ) : (
              <span className="font-normal text-muted-foreground">
                {" "}
                · {g.captures.length} {g.captures.length === 1 ? "captura" : "capturas"}
              </span>
            )}
          </h3>
          {g.captures.map((c) => (
            <div key={c.id} className="grid gap-1.5 text-sm" data-testid="capture">
              <p className="text-muted-foreground">
                {pct(c.actual)} (antes {pct(c.previous)}) · {c.capturedBy} · {dateTime.format(new Date(c.capturedAt))}
              </p>
              {c.note && <p>Nota: {c.note}</p>}
              <ul className="flex flex-wrap gap-2">
                {c.photos.map((p, i) => (
                  <li key={p.id}>
                    <button
                      type="button"
                      className="block h-24 w-24 overflow-hidden rounded-md border bg-muted"
                      onClick={() => p.url && setOpen({ url: p.url, caption: p.caption, by: c.capturedBy, at: c.capturedAt })}
                      aria-label={`Ver foto ${i + 1} de la semana ${g.week}`}
                    >
                      {p.url ? (
                        // eslint-disable-next-line @next/next/no-img-element -- URL firmada de Storage
                        <img src={p.url} alt={p.caption ?? `Foto ${i + 1} de avance`} className="h-full w-full object-cover" data-testid="progress-thumb" />
                      ) : (
                        <span className="text-xs text-muted-foreground">Sin acceso</span>
                      )}
                    </button>
                  </li>
                ))}
              </ul>
            </div>
          ))}
        </section>
      ))}

      <Dialog open={!!open} onOpenChange={(o) => !o && setOpen(null)}>
        <DialogContent className="max-w-3xl">
          {open && (
            <>
              <DialogHeader>
                <DialogTitle>{open.caption ?? "Foto de avance"}</DialogTitle>
                <DialogDescription>
                  Subió: {open.by} · {dateTime.format(new Date(open.at))}
                </DialogDescription>
              </DialogHeader>
              {/* eslint-disable-next-line @next/next/no-img-element -- URL firmada de Storage */}
              <img src={open.url} alt={open.caption ?? "Foto de avance"} className="max-h-[70vh] w-full rounded-md object-contain" />
            </>
          )}
        </DialogContent>
      </Dialog>
    </div>
  )
}
