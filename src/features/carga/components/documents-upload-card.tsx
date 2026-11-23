"use client"

import { clientActionError } from "@/lib/network-errors"
import { useState, useTransition } from "react"
import Link from "next/link"
import { FileText, Loader2, Upload } from "lucide-react"
import { toast } from "sonner"
import { Button } from "@/components/ui/button"
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card"
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table"
import { uploadDocuments } from "../actions"
import { MAX_DOC_BYTES, MAX_DOC_NAME_LENGTH, MAX_DOCS_PER_UPLOAD } from "../config"
import { detectProjectCode, normalizeFileName, validateDocumentFile } from "../storage-path"

type Item = { file: File; name: string; code: string; motivo: string | null }

// Límite por envío (por debajo del bodySizeLimit de 50 MB de next.config.ts)
const MAX_BATCH_BYTES = 40 * 1024 * 1024

function formatSize(bytes: number) {
  return bytes < 1024 * 1024 ? `${(bytes / 1024).toFixed(1)} KB` : `${(bytes / 1024 / 1024).toFixed(1)} MB`
}

export function DocumentsUploadCard({ codes }: { codes: string[] }) {
  const [items, setItems] = useState<Item[]>([])
  const [summary, setSummary] = useState<string | null>(null)
  const [rejected, setRejected] = useState<{ archivo: string; motivo: string }[]>([])
  const [pending, startTransition] = useTransition()

  function handleFiles(list: FileList | null) {
    setSummary(null)
    setRejected([])
    if (!list) return
    const files = [...list]
    if (files.length > MAX_DOCS_PER_UPLOAD) {
      toast.error(`Máximo ${MAX_DOCS_PER_UPLOAD} archivos por vez`)
      return
    }
    setItems(
      files.map((file) => {
        const name = normalizeFileName(file.name)
        const check = validateDocumentFile(name, file.type, file.size, {
          maxBytes: MAX_DOC_BYTES,
          maxNameLength: MAX_DOC_NAME_LENGTH,
        })
        return { file, name, code: detectProjectCode(name, codes) ?? "", motivo: check.ok ? null : check.motivo }
      })
    )
  }

  const valid = items.filter((i) => !i.motivo)
  const missingProject = valid.filter((i) => !i.code).length

  function handleUpload() {
    startTransition(async () => {
      // Lotes por tamaño para no rebasar el límite de la Server Action
      const batches: Item[][] = [[]]
      let size = 0
      for (const item of valid) {
        if (size + item.file.size > MAX_BATCH_BYTES && batches.at(-1)!.length) {
          batches.push([])
          size = 0
        }
        batches.at(-1)!.push(item)
        size += item.file.size
      }

      let subidos = 0
      const rechazados: { archivo: string; motivo: string }[] = items
        .filter((i) => i.motivo)
        .map((i) => ({ archivo: i.name, motivo: i.motivo! }))
      for (const batch of batches) {
        const fd = new FormData()
        batch.forEach((item, idx) => {
          fd.append("archivos", item.file, item.name)
          if (item.code) fd.append(`obra_${idx}`, item.code)
        })
        let r: Awaited<ReturnType<typeof uploadDocuments>>
        try {
          r = await uploadDocuments(fd)
        } catch (err) {
          r = { ok: false, error: clientActionError(err) }
        }
        if (!r.ok) {
          toast.error(r.error)
          return
        }
        subidos += r.subidos
        rechazados.push(...r.rechazados)
      }
      const message = `Se subieron ${subidos} de ${valid.length} documentos. Ve a Documentos para procesarlos.`
      setSummary(message)
      setRejected(rechazados)
      toast.success(`Se subieron ${subidos} de ${valid.length} documentos`)
      setItems([])
    })
  }

  return (
    <Card data-testid="documents-card">
      <CardHeader>
        <CardTitle className="text-base">3. Documentos</CardTitle>
      </CardHeader>
      <CardContent className="space-y-4">
        <label
          htmlFor="docs-input"
          className="flex cursor-pointer flex-col items-center justify-center gap-1 rounded-md border border-dashed p-6 text-center text-sm text-muted-foreground hover:bg-muted/50"
        >
          <FileText className="h-6 w-6" aria-hidden="true" />
          Elige varios .pdf o .txt (máx. 10 MB por archivo, {MAX_DOCS_PER_UPLOAD} por vez)
          <input
            id="docs-input"
            type="file"
            multiple
            className="sr-only"
            onChange={(e) => {
              handleFiles(e.target.files)
              e.target.value = ""
            }}
          />
        </label>

        {items.length > 0 && (
          <>
            <div className="max-h-72 overflow-auto rounded-md border">
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>Archivo</TableHead>
                    <TableHead className="w-24">Tamaño</TableHead>
                    <TableHead className="w-28">Obra</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {items.map((item, idx) => (
                    <TableRow key={`${item.name}-${idx}`} className={item.motivo ? "text-destructive" : undefined}>
                      <TableCell className="break-all">
                        {item.name}
                        {item.motivo && <span className="block text-xs">{item.motivo}</span>}
                      </TableCell>
                      <TableCell>{formatSize(item.file.size)}</TableCell>
                      <TableCell>
                        {!item.motivo && (
                          <select
                            aria-label={`Obra de ${item.name}`}
                            className="h-8 rounded-md border bg-background px-2 text-sm"
                            value={item.code}
                            onChange={(e) =>
                              setItems((prev) => prev.map((p, i) => (i === idx ? { ...p, code: e.target.value } : p)))
                            }
                          >
                            <option value="">Elegir</option>
                            {codes.map((c) => (
                              <option key={c} value={c}>
                                Obra {c}
                              </option>
                            ))}
                          </select>
                        )}
                      </TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </div>
            {missingProject > 0 && (
              <p className="text-sm text-muted-foreground">
                {missingProject} documentos sin obra: elige la obra o se rechazarán con «Elige la obra del documento».
              </p>
            )}
            <Button type="button" onClick={handleUpload} disabled={pending || valid.length === 0}>
              {pending ? (
                <Loader2 className="mr-2 h-4 w-4 animate-spin" aria-hidden="true" />
              ) : (
                <Upload className="mr-2 h-4 w-4" aria-hidden="true" />
              )}
              Subir {valid.length} documentos
            </Button>
          </>
        )}

        {summary && (
          <p role="status" className="text-sm font-medium" data-testid="result-documentos">
            {summary.replace(" Ve a Documentos para procesarlos.", " ")}
            <Link href="/dashboard/documentos" className="underline underline-offset-4">
              Ve a Documentos para procesarlos.
            </Link>
          </p>
        )}
        {rejected.length > 0 && (
          <ul className="space-y-1 text-sm text-destructive" data-testid="rejected-documentos">
            {rejected.map((r) => (
              <li key={r.archivo}>
                {r.archivo}: {r.motivo}
              </li>
            ))}
          </ul>
        )}
      </CardContent>
    </Card>
  )
}
