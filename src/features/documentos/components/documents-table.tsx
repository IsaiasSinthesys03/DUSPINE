"use client"

import { useEffect, useMemo, useState, useTransition } from "react"
import { useRouter } from "next/navigation"
import { Loader2, Play, RotateCw } from "lucide-react"
import { toast } from "sonner"
import { Button } from "@/components/ui/button"
import { Progress } from "@/components/ui/progress"
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle } from "@/components/ui/sheet"
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table"
import { cn } from "@/lib/utils"
import {
  getDocumentChunks,
  processNextPendingDocument,
  retryDocument,
  type ChunkPreview,
  type DocumentRow,
} from "../actions"

const STATUS: Record<DocumentRow["status"], { label: string; dot: string }> = {
  pendiente: { label: "Pendiente", dot: "border border-muted-foreground bg-transparent" },
  procesando: { label: "Procesando", dot: "bg-amber-500 animate-pulse" },
  listo: { label: "Listo", dot: "bg-emerald-500" },
  error: { label: "Error", dot: "bg-red-500" },
}

const nf = new Intl.NumberFormat("es-MX", { maximumFractionDigits: 0 })

export function DocumentsTable({
  documents,
  ollamaReady,
  ollamaMessage,
}: {
  documents: DocumentRow[]
  ollamaReady: boolean
  ollamaMessage: string
}) {
  const router = useRouter()
  const [projectFilter, setProjectFilter] = useState("")
  const [statusFilter, setStatusFilter] = useState("")
  const [running, setRunning] = useState<{ done: number; total: number } | null>(null)
  const [retrying, startRetry] = useTransition()
  const [selected, setSelected] = useState<DocumentRow | null>(null)
  const [chunks, setChunks] = useState<ChunkPreview[] | null>(null)

  const pending = documents.filter((d) => d.status === "pendiente").length
  const someProcessing = documents.some((d) => d.status === "procesando")
  const projects = [...new Set(documents.map((d) => d.projectCode).filter(Boolean))].sort() as string[]

  // Si otro proceso está trabajando (p. ej. otra pestaña), refrescar cada 1.5 s
  useEffect(() => {
    if (running || !someProcessing) return
    const id = setInterval(() => router.refresh(), 1500)
    return () => clearInterval(id)
  }, [running, someProcessing, router])

  const visible = useMemo(
    () =>
      documents.filter(
        (d) => (!projectFilter || d.projectCode === projectFilter) && (!statusFilter || d.status === statusFilter)
      ),
    [documents, projectFilter, statusFilter]
  )

  const totals = {
    total: documents.length,
    listos: documents.filter((d) => d.status === "listo").length,
    error: documents.filter((d) => d.status === "error").length,
    fragmentos: documents.reduce((n, d) => n + d.chunkCount, 0),
  }

  async function processAll() {
    const total = pending
    setRunning({ done: 0, total })
    let listos = 0
    let errores = 0
    const t0 = performance.now()
    for (let i = 0; i < total + 5; i++) {
      const r = await processNextPendingDocument()
      if (!r.ok) {
        toast.error(r.error)
        break
      }
      if (r.done) break
      if (r.status === "listo") listos++
      else errores++
      setRunning({ done: listos + errores, total })
      router.refresh()
    }
    setRunning(null)
    router.refresh()
    const seconds = ((performance.now() - t0) / 1000).toLocaleString("es-MX", { maximumFractionDigits: 1 })
    toast.success(`Se procesaron ${listos + errores} documentos · ${listos} listos · ${errores} con error`, {
      description: `Tiempo total: ${seconds} s`,
    })
  }

  function retry(doc: DocumentRow) {
    startRetry(async () => {
      const r = await retryDocument(doc.id)
      if (r.ok) toast.success(`${doc.fileName}: listo`)
      else toast.error(`${doc.fileName}: ${r.error}`)
      router.refresh()
    })
  }

  async function openChunks(doc: DocumentRow) {
    if (doc.status !== "listo") return
    setSelected(doc)
    setChunks(null)
    setChunks(await getDocumentChunks(doc.id))
  }

  const disabledReason = !ollamaReady ? ollamaMessage : pending === 0 ? "No hay documentos pendientes" : null

  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap gap-2">
          <select
            aria-label="Filtrar por obra"
            className="h-9 rounded-md border bg-background px-2 text-sm"
            value={projectFilter}
            onChange={(e) => setProjectFilter(e.target.value)}
          >
            <option value="">Todas las obras</option>
            {projects.map((c) => (
              <option key={c} value={c}>
                Obra {c}
              </option>
            ))}
          </select>
          <select
            aria-label="Filtrar por estado"
            className="h-9 rounded-md border bg-background px-2 text-sm"
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value)}
          >
            <option value="">Todos los estados</option>
            {Object.entries(STATUS).map(([k, v]) => (
              <option key={k} value={k}>
                {v.label}
              </option>
            ))}
          </select>
        </div>
        <div className="flex flex-col items-end gap-1">
          <Button onClick={processAll} disabled={!!running || !!disabledReason} title={disabledReason ?? undefined}>
            {running ? (
              <Loader2 className="mr-2 h-4 w-4 animate-spin" aria-hidden="true" />
            ) : (
              <Play className="mr-2 h-4 w-4" aria-hidden="true" />
            )}
            Procesar documentos pendientes ({pending})
          </Button>
          {!ollamaReady && <span className="text-xs text-destructive">{ollamaMessage}</span>}
        </div>
      </div>

      {running && (
        <div className="space-y-1" role="status">
          <p className="text-sm">
            Procesando {Math.min(running.done + 1, running.total)} de {running.total}…
          </p>
          <Progress value={(running.done / Math.max(running.total, 1)) * 100} />
        </div>
      )}

      <div className="overflow-auto rounded-md border">
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>Archivo</TableHead>
              <TableHead className="w-16">Obra</TableHead>
              <TableHead className="w-20 text-right">Páginas</TableHead>
              <TableHead className="w-24 text-right">Fragmentos</TableHead>
              <TableHead className="w-40">Estado</TableHead>
              <TableHead className="w-24 text-right">Tiempo</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {visible.length === 0 && (
              <TableRow>
                <TableCell colSpan={6} className="text-center text-sm text-muted-foreground">
                  0 documentos
                </TableCell>
              </TableRow>
            )}
            {visible.map((d) => (
              <TableRow
                key={d.id}
                data-testid={`doc-${d.fileName}`}
                className={cn(d.status === "listo" && "cursor-pointer")}
                onClick={() => openChunks(d)}
              >
                <TableCell className="break-all">
                  {d.fileName}
                  {d.status === "error" && d.errorMessage && (
                    <span className="block text-xs text-destructive">{d.errorMessage}</span>
                  )}
                </TableCell>
                <TableCell>{d.projectCode ?? "—"}</TableCell>
                <TableCell className="text-right">{d.pages ?? "—"}</TableCell>
                <TableCell className="text-right">{d.status === "listo" ? d.chunkCount : "—"}</TableCell>
                <TableCell>
                  <span className="inline-flex items-center gap-2 text-sm">
                    <span className={cn("h-2.5 w-2.5 rounded-full", STATUS[d.status].dot)} aria-hidden="true" />
                    {STATUS[d.status].label}
                    {d.status === "error" && (
                      <Button
                        size="sm"
                        variant="outline"
                        className="h-7"
                        disabled={retrying || !!running || !ollamaReady}
                        onClick={(e) => {
                          e.stopPropagation()
                          retry(d)
                        }}
                      >
                        <RotateCw className="mr-1 h-3 w-3" aria-hidden="true" />
                        Reintentar
                      </Button>
                    )}
                  </span>
                </TableCell>
                <TableCell className="text-right tabular-nums">
                  {d.status === "listo" && d.processingMs !== null ? `${nf.format(d.processingMs)} ms` : "—"}
                </TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </div>

      <p className="text-sm" data-testid="documents-totals">
        Totales: {totals.total} documentos · {totals.listos} listos · {totals.error} con error · {totals.fragmentos}{" "}
        fragmentos
      </p>

      <Sheet open={!!selected} onOpenChange={(open) => !open && setSelected(null)}>
        <SheetContent className="w-full overflow-y-auto sm:max-w-lg">
          <SheetHeader>
            <SheetTitle className="break-all">{selected?.fileName}</SheetTitle>
            <SheetDescription>
              {selected?.chunkCount} fragmentos · {selected?.pages} páginas
            </SheetDescription>
          </SheetHeader>
          <ol className="space-y-3 px-4 pb-6">
            {chunks === null && (
              <li className="flex items-center gap-2 text-sm text-muted-foreground">
                <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" /> Cargando fragmentos
              </li>
            )}
            {chunks?.map((c) => (
              <li key={c.chunkIndex} className="rounded-md border p-3 text-sm">
                <p className="mb-1 text-xs font-medium text-muted-foreground">
                  Fragmento {c.chunkIndex + 1} · Página {c.pageNumber}
                </p>
                <p>{c.preview}</p>
              </li>
            ))}
          </ol>
        </SheetContent>
      </Sheet>
    </div>
  )
}
